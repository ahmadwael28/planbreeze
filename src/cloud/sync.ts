/**
 * Cloud sign-in and autosave.
 *
 * The app stays local-first: every change is saved on the device right away (see App). When
 * signed in, the open project is also saved to the cloud shortly after each change. Each
 * project carries a version number; a save only succeeds if the cloud is still at the version
 * this device last saw, so edits made on another device are detected instead of overwritten.
 *
 * Plans can be shared: with people by email (to view or edit), and with anyone who has the view
 * link. Someone else's plan opened this way carries `access`; editors save over the owner's plan
 * (with the same version check), viewers never save.
 */
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { t } from '@/i18n'
import { uid } from '@/model/project'
import { sampleProject } from '@/model/sample'
import type { Project, ProjectAccess } from '@/model/types'
import { useEditor } from '@/store/editor'
import { clearPlans, deleteProject, isGone, listProjects, loadProject, saveProject, storeProject } from '@/store/storage'
import { authMessage, authProblem } from './auth-errors'
import { AlreadyExistsError, memoryBackend, memorySharing, sharingBackend, supabaseBackend } from './backend'
import type { CloudBackend, CloudMeta, CloudRow, SharedPlan, SharingBackend } from './backend'
import { cloudConfig, useCloud } from './store'
import type { CloudUser } from './store'

export type OAuthProvider = 'google' | 'github'

let supabase: SupabaseClient | null = null
/** Supabase's sign-in for what's emailed: see linkAuth. */
let links: SupabaseClient | null = null
let backend: CloudBackend | null = null
let sharing: SharingBackend | null = null
const me = () => useCloud.getState().user?.id

/** Where a plan was last in step with the account: the account's version, and when the copy it matched was changed. */
interface Mark {
  version: number
  updatedAt: number
}
type Marks = Record<string, Mark | undefined>
const marksKey = (uid: string) => `fp.cloud.${uid}`
const JUST_SIGNED_IN = 'fp.justSignedIn'
const SAVE_DELAY = 1500

/** Marks this browser had no room to keep: they hold while the page is open. */
let unkept: Marks = {}

/**
 * Every plan's mark, as this browser has them. All its tabs write them, so they're read afresh each time, never held on
 * to: a tab that wrote back what it once read would undo what another has saved since.
 */
function marks(): Marks {
  const uid = me()
  let kept: Marks = {}
  try {
    kept = (uid && (JSON.parse(localStorage.getItem(marksKey(uid)) || '{}') as Marks)) || {}
  } catch {
    // Damaged, or storage blocked.
  }
  return { ...kept, ...unkept }
}

/**
 * The open plan's mark, which is this tab's own: what *its* copy was made from. (Another tab with the plan open too may
 * have saved a newer one, whose changes aren't in this copy: by that one's mark, they'd be saved over unseen.) `had`:
 * when each state this copy has been through was changed.
 */
let mine: { id: string; mark?: Mark; had: Set<number> } = { id: '', had: new Set() }

/** A plan opened, or a newer copy of the open one taken: it's what this tab works on from now. */
function follow(p: Project, mark = marks()[p.id]) {
  mine = { id: p.id, mark, had: new Set([p.updatedAt]) }
}

/** Whether the account's copy is this tab's as it is, or as it was before its last changes: nothing in it that isn't here. */
const passed = (id: string, remote: CloudRow) => mine.id === id && mine.had.has(remote.data.updatedAt)

const markOf = (id: string) => (id === mine.id ? mine.mark : marks()[id])

/** Note where a plan is in step with the account (or that it isn't there any more), leaving the others' marks alone. */
function setMark(id: string, mark?: Mark) {
  if (id === mine.id) mine.mark = mark
  const uid = me()
  if (!uid) return
  try {
    localStorage.setItem(marksKey(uid), JSON.stringify({ ...marks(), [id]: mark }))
    unkept = {}
  } catch {
    // Storage full: sync still works for this session.
    unkept[id] = mark
  }
}

const set = useCloud.setState
const isNetworkError = (e: unknown) => !navigator.onLine || (e instanceof TypeError && /fetch|network/i.test(e.message))

function fail(e: unknown) {
  if (isNetworkError(e)) set({ saveState: 'offline', error: null })
  else set({ saveState: 'error', error: e instanceof Error ? e.message : String(e) })
}

function toUser(session: Session | null): CloudUser | null {
  const u = session?.user
  if (!u) return null
  const m = u.user_metadata ?? {}
  return {
    id: u.id,
    email: u.email,
    name: (m.full_name as string) || (m.name as string) || (m.user_name as string) || undefined,
    avatar: (m.avatar_url as string) || (m.picture as string) || undefined,
    provider: u.app_metadata?.provider as string | undefined,
  }
}

// ---------------------------------------------------------------------------
// Saving

let timer: ReturnType<typeof setTimeout> | undefined
let inFlight = false
let again = false

function schedule(delay = SAVE_DELAY) {
  if (!backend || !useCloud.getState().user) return
  const { saveState, conflict } = useCloud.getState()
  if (conflict) return
  // Nothing new since the last cloud save (e.g. a plan was just loaded from the cloud).
  const p = useEditor.getState().project
  if (p.access && p.access.role !== 'editor') return
  const meta = markOf(p.id)
  if (meta && p.updatedAt <= meta.updatedAt) {
    if (saveState === 'saving') set({ saveState: 'saved' })
    return
  }
  if (saveState !== 'offline' || navigator.onLine) set({ saveState: 'saving' })
  clearTimeout(timer)
  timer = setTimeout(() => void saveNow(), delay)
}

/** Save the open project to the cloud if it has changes the cloud doesn't. */
export async function saveNow(): Promise<void> {
  if (!backend || !useCloud.getState().user || useCloud.getState().conflict) return
  if (inFlight) {
    again = true
    return
  }
  const p = useEditor.getState().project
  if (p.access && p.access.role !== 'editor') return
  if (isGone(p.id)) return
  const meta = markOf(p.id)
  if (meta && p.updatedAt <= meta.updatedAt) {
    set({ saveState: 'saved', error: null })
    return
  }
  inFlight = true
  set({ saveState: 'saving' })
  try {
    let version: number | null
    if (p.access) {
      // Someone else's plan: only ever saved over theirs.
      const owner = p.access.owner
      version = meta ? await backend.update(p, meta.version, owner) : null
      if (version === null) {
        if ((await backend.version(p.id, owner)) !== null) return await showConflict(p)
        return lostAccess(p)
      }
    } else if (!meta) {
      try {
        version = await backend.insert(p)
      } catch (e) {
        if (e instanceof AlreadyExistsError) return await showConflict(p)
        throw e
      }
    } else {
      version = await backend.update(p, meta.version)
      if (version === null) {
        // Either changed elsewhere, or deleted elsewhere (then just recreate it, unless it was deleted here).
        if ((await backend.version(p.id)) !== null) return await showConflict(p)
        if (isGone(p.id)) return
        version = await backend.insert(p)
      }
    }
    setMark(p.id, { version, updatedAt: p.updatedAt })
    set({ saveState: 'saved', lastSaved: Date.now(), error: null })
  } catch (e) {
    fail(e)
  } finally {
    inFlight = false
    if (again) {
      again = false
      schedule(300)
    }
  }
}

/**
 * The account has another copy than the one this was made from: which to keep is asked. Unless it's this very copy as it
 * was a moment ago (saved, but the answer never came; or saved by another tab): then it's only saved over.
 */
async function showConflict(p: Project) {
  const remote = await backend!.get(p.id, p.access?.owner)
  if (!remote || useEditor.getState().project.id !== p.id) return
  if (passed(p.id, remote)) {
    setMark(p.id, { version: remote.version, updatedAt: remote.data.updatedAt })
    again = true
    return
  }
  if (p.access) remote.data = { ...remote.data, access: p.access }
  set({ saveState: 'conflict', conflict: { projectId: p.id, remote } })
}

/** Resolve an edit conflict: keep this device's version, or take the cloud's. */
export async function resolveConflict(keep: 'mine' | 'theirs') {
  const c = useCloud.getState().conflict
  if (!c) return
  if (keep === 'mine') {
    // (Not noted until it's saved.)
    if (mine.id === c.projectId) mine.mark = { version: c.remote.version, updatedAt: 0 }
    set({ conflict: null })
    await saveNow()
  } else {
    set({ conflict: null, saveState: 'saved', lastSaved: Date.now() })
    takeFromAccount(c.remote)
  }
}

/** Another copy of the open plan in place of this one, what's being looked at staying as it is. */
function take(p: Project, mark: Mark) {
  follow(p, mark)
  useEditor.getState().loadProject(p, true)
}

/** The account's copy of the open plan in place of this one, in this browser too. */
function takeFromAccount(remote: { version: number; data: Project }) {
  const mark = { version: remote.version, updatedAt: remote.data.updatedAt }
  setMark(remote.data.id, mark)
  void saveProject(remote.data)
  take(remote.data, mark)
}

/**
 * Check the open project against the cloud: upload it if it isn't there, pull newer changes
 * made on another device, or ask when both sides changed.
 */
export async function reconcile(): Promise<void> {
  if (!backend || !useCloud.getState().user) return
  const open = () => useEditor.getState().project
  if (open().access) return reconcileShared(open())
  const { id } = open()
  // A copy here older than the one this device last synced (put back from a backup) is no longer in step with it.
  const isStale = () => open().updatedAt < (markOf(id)?.updatedAt ?? -Infinity)
  try {
    const remoteVersion = await backend.version(id)
    if (open().id !== id) return
    if (remoteVersion === null || (markOf(id)?.version === remoteVersion && !isStale())) return schedule(0)
    const remote = await backend.get(id)
    // Unless it was only opened just before another tab saved a newer one, which is what this browser has now.
    const overtaken = isStale() && (await loadProject(id))?.updatedAt === markOf(id)?.updatedAt
    // (As it is now: it may have been changed, or another opened, while that was on its way.)
    const p = open()
    if (p.id !== id) return
    if (!remote) return schedule(0)
    const meta = markOf(id)
    const stale = isStale()
    if (remote.data.updatedAt === p.updatedAt || (!stale && passed(id, remote))) {
      // The same copy as here, or as it was here before the last changes, whatever was noted of it.
      setMark(id, { version: remote.version, updatedAt: remote.data.updatedAt })
      set({ saveState: 'saved', lastSaved: remote.updatedAt })
      schedule(0)
    } else if (meta && (stale ? overtaken : p.updatedAt <= meta.updatedAt)) {
      takeFromAccount(remote)
      set({ saveState: 'saved', lastSaved: remote.updatedAt })
      toast(t('Loaded the latest version of this plan from your account.'))
    } else {
      set({ saveState: 'conflict', conflict: { projectId: p.id, remote } })
    }
  } catch (e) {
    fail(e)
  }
}

/**
 * Another tab saved a newer copy of the plan that's open here too: taken in place of this one, if this has no changes of
 * its own, so they're never worked on apart. In a tab that's hidden, once it's looked at.
 */
async function catchUp() {
  const p = useEditor.getState().project
  const theirs = marks()[p.id]
  const behind = () =>
    !!theirs &&
    !!mine.mark &&
    mine.id === p.id &&
    theirs.version > mine.mark.version &&
    p.updatedAt <= mine.mark.updatedAt &&
    useEditor.getState().project === p &&
    !useCloud.getState().conflict
  if (document.visibilityState !== 'visible' || !behind()) return
  const here = await loadProject(p.id).catch(() => null)
  if (!theirs || !behind()) return
  if (here?.updatedAt === theirs.updatedAt) {
    take(here, theirs)
    toast(t('This plan was changed in another tab, so this one has those changes now.'), { id: 'caught-up' })
  }
  // (One newer still, not in the account yet: that tab says so once it is.)
  else if (!here || here.updatedAt < theirs.updatedAt) await reconcile()
}

function startAutosave() {
  useEditor.subscribe((s, prev) => {
    if (s.project === prev.project) return
    if (s.project.id !== prev.project.id) {
      if (useCloud.getState().conflict?.projectId === prev.project.id) set({ conflict: null })
      follow(s.project)
      void reconcile()
    } else {
      mine.had.add(s.project.updatedAt)
      schedule()
    }
  })
  window.addEventListener('online', () => {
    if (useCloud.getState().user) void reconcile()
  })
  window.addEventListener('offline', () => {
    if (useCloud.getState().user) set({ saveState: 'offline' })
  })
  // Push pending changes when the tab is hidden (switching apps, closing the laptop); shown again, take another tab's.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') void catchUp()
    else if (timer) {
      clearTimeout(timer)
      void saveNow()
    }
  })
  // (Heard by the other tabs only, not the one that wrote it.)
  window.addEventListener('storage', (e) => {
    const uid = me()
    if (uid && e.key === marksKey(uid)) void catchUp()
  })
}

// ---------------------------------------------------------------------------
// Auth

async function onSession(session: Session | null) {
  const user = toUser(session)
  const prev = useCloud.getState().user
  if (user?.id === prev?.id) {
    set({ ready: true })
  } else if (!user) {
    unkept = {}
    set({ user: null, ready: true, saveState: 'local', conflict: null, error: null, lastSaved: null, passwordOpen: false })
  } else {
    set({ user, ready: true, saveState: 'saving', signInOpen: false, signInNote: null })
    follow(useEditor.getState().project)
    await reconcile()
    if (sessionStorage.getItem(JUST_SIGNED_IN)) {
      sessionStorage.removeItem(JUST_SIGNED_IN)
      await welcome(user)
    }
  }
  await openPendingShare()
}

/** After signing in: say where work is saved, and offer to upload plans kept only on this device. */
async function welcome(user: CloudUser) {
  let local: Awaited<ReturnType<typeof listProjects>> = []
  try {
    const inCloud = new Set((await backend!.list()).map((m) => m.id))
    const open = useEditor.getState().project.id
    local = (await listProjects()).filter((m) => !inCloud.has(m.id) && m.id !== open && !m.shared)
  } catch {
    // listing failed; skip the offer
  }
  const who = user.name || user.email || t('your account')
  if (local.length) {
    toast.success(t('Signed in as {who}. This plan now saves to your account.', { who }), {
      duration: 12000,
      description: local.length === 1 ? t('1 other plan is only on this device.') : t('{n} other plans are only on this device.', { n: local.length }),
      action: { label: t('Upload them'), onClick: () => void uploadLocal(local.map((m) => m.id)) },
    })
  } else {
    toast.success(t('Signed in as {who}. Your plans now save to your account.', { who }))
  }
}

function redirectUrl() {
  // Come back to the same page (e.g. https://user.github.io/planbreeze/), without query or hash.
  return window.location.origin + window.location.pathname
}

/** Supabase's sign-in, if this copy of the app has an account server. */
function auth() {
  if (!supabase) throw new Error(t('Cloud sign-in is not configured.'))
  return supabase.auth
}

/**
 * Supabase's sign-in for links it emails (to sign in, to confirm a new account, to reset a password): links that carry
 * the sign-in in them, so they work in whatever browser they're opened in, on any device (see takeLinkSignIn). Not the
 * PKCE way the rest signs in, whose links only work in the browser that asked for them. It keeps no session itself.
 */
function linkAuth() {
  if (!links) throw new Error(t('Cloud sign-in is not configured.'))
  return links.auth
}

export async function signInWithProvider(provider: OAuthProvider) {
  const a = auth()
  sessionStorage.setItem(JUST_SIGNED_IN, '1')
  const { error } = await a.signInWithOAuth({ provider, options: { redirectTo: redirectUrl() } })
  if (error) {
    sessionStorage.removeItem(JUST_SIGNED_IN)
    throw authProblem(error)
  }
}

/** Email a link that signs in (making an account if there isn't one), wherever it's opened. */
export async function signInWithEmail(email: string) {
  const { error } = await linkAuth().signInWithOtp({ email, options: { emailRedirectTo: redirectUrl() } })
  if (error) throw authProblem(error)
}

/** Sign in with an email and password (signed in once it resolves: see onSession). */
export async function signInWithPassword(email: string, password: string) {
  const a = auth()
  sessionStorage.setItem(JUST_SIGNED_IN, '1')
  const { error } = await a.signInWithPassword({ email, password })
  if (error) {
    sessionStorage.removeItem(JUST_SIGNED_IN)
    throw authProblem(error)
  }
}

/**
 * Make an account with an email and password. Signed in straight away, unless the email has to be confirmed first
 * (a link sent to it: `confirm`); `exists` if there's an account with that email already (Supabase then sends nothing,
 * and says so only by a user with no ways in).
 */
export async function signUpWithPassword(email: string, password: string): Promise<'signed-in' | 'confirm' | 'exists'> {
  // Made where its link to confirm the email works anywhere; signed in here if there's no confirming to do.
  const { data, error } = await linkAuth().signUp({ email, password, options: { emailRedirectTo: redirectUrl() } })
  if (error) throw authProblem(error)
  if (data.session) {
    sessionStorage.setItem(JUST_SIGNED_IN, '1')
    const { error: kept } = await auth().setSession(data.session)
    if (kept) {
      sessionStorage.removeItem(JUST_SIGNED_IN)
      throw authProblem(kept)
    }
    return 'signed-in'
  }
  if (data.user && data.user.identities?.length === 0) return 'exists'
  return 'confirm'
}

/** Send the link that confirms a new account's email again. */
export async function resendConfirmation(email: string) {
  const { error } = await linkAuth().resend({ type: 'signup', email, options: { emailRedirectTo: redirectUrl() } })
  if (error) throw authProblem(error)
}

/**
 * Email a link to choose a new password (if there's an account with that email: Supabase doesn't say). Wherever it's
 * opened, it signs in there and asks for the new password (see takeLinkSignIn).
 */
export async function sendPasswordReset(email: string) {
  const { error } = await linkAuth().resetPasswordForEmail(email, { redirectTo: redirectUrl() })
  if (error) throw authProblem(error)
}

/**
 * Back from a link Supabase emailed (see linkAuth): signed in with what's in it (#access_token=…&refresh_token=…&type=…),
 * and from a link to reset the password, asked for the new one. Or, if it couldn't (#error=…&error_code=…), why not.
 */
async function takeLinkSignIn(hash: URLSearchParams) {
  const access = hash.get('access_token')
  const refresh = hash.get('refresh_token')
  if (access && refresh) {
    const recovery = hash.get('type') === 'recovery'
    // Welcomed once signed in (see onSession); not when it's only to choose a new password.
    if (!recovery) sessionStorage.setItem(JUST_SIGNED_IN, '1')
    const { error } = await auth().setSession({ access_token: access, refresh_token: refresh })
    if (!error) {
      if (recovery) set({ passwordOpen: 'recovery' })
      return
    }
    sessionStorage.removeItem(JUST_SIGNED_IN)
    const why = t("That link didn't sign you in: {error}", { error: authMessage(error) })
    return refused(why, why)
  }
  if (hash.get('error_code') === 'otp_expired') {
    return refused(t('That link has expired, or has been used already. Ask for a new one here.'), t('That link has expired, or has been used already.'))
  }
  const why = t("That link didn't sign you in: {error}", { error: hash.get('error_description') || hash.get('error') || '' })
  return refused(why, why)
}

/** Why a link didn't sign in: with the way to sign in (and to ask for another link); or, already signed in here, just why. */
async function refused(signedOut: string, signedIn: string) {
  const { data } = await auth().getSession()
  if (data.session) toast.error(signedIn)
  else useCloud.getState().openSignIn(true, signedOut)
}

/** Give the signed-in account a new password (or a first one). */
export async function setNewPassword(password: string) {
  const { error } = await auth().updateUser({ password })
  if (error) throw authProblem(error)
}

/**
 * Sign out. With `clearDevice`, also remove this user's plans from this browser (shared computers): the deleted ones
 * kept to be put back too, and the rest of theirs kept here (the AI key, a plan link waiting for sign-in, design
 * choices); only once every change to their account's plans is in the account, so nothing's lost. If the server can't
 * be reached, signed out on this device all the same.
 */
export async function signOut(clearDevice = false) {
  const uid = useCloud.getState().user?.id
  for (let i = 0; inFlight && i < 40; i++) await new Promise((r) => setTimeout(r, 250))
  clearTimeout(timer)
  await saveNow().catch(() => {})
  if (clearDevice && uid) {
    // This device's copies changed since they were last saved to the account.
    const all = marks()
    const behind = (await listProjects()).filter((m) => !m.shared && m.updatedAt > (all[m.id]?.updatedAt ?? Infinity))
    if (behind.length || useCloud.getState().conflict) {
      toast.error(
        t("Some changes here aren't in your account yet, so nothing was removed and you're still signed in. Check your connection, then try again."),
        { duration: 10000 },
      )
      return
    }
  }
  let forget = false
  if (supabase) {
    const { error } = await supabase.auth.signOut()
    forget = !!error
  }
  await onSession(null)
  if (forget) {
    // The server couldn't be told: the session goes from this browser all the same.
    for (const k of Object.keys(localStorage)) if (/^sb-.+-auth-token/.test(k)) localStorage.removeItem(k)
  }
  if (clearDevice) {
    await clearPlans()
    for (const k of ['fp.anthropicKey', PENDING_SHARE, 'planbreeze.design']) localStorage.removeItem(k)
    if (uid) localStorage.removeItem(marksKey(uid))
    await saveProject(sampleProject())
  }
  // Nothing of theirs left in memory either (the session, the AI key in the import wizard, design choices).
  if (forget || clearDevice) window.location.assign(window.location.origin + window.location.pathname)
}

// ---------------------------------------------------------------------------
// Project list helpers (Projects dialog)

export async function listCloud(): Promise<CloudMeta[]> {
  if (!backend || !useCloud.getState().user) return []
  return backend.list()
}

/** A plan in the account as it's saved there (for a backup, or a copy kept as it's deleted). */
export async function fetchCloudProject(id: string): Promise<Project | null> {
  if (!backend || !useCloud.getState().user) return null
  return (await backend.get(id))?.data ?? null
}

export async function openCloudProject(id: string) {
  if (!backend) return
  const remote = await backend.get(id)
  if (!remote) throw new Error(t('That plan is no longer in your account.'))
  const mark = { version: remote.version, updatedAt: remote.data.updatedAt }
  setMark(id, mark)
  void saveProject(remote.data)
  useEditor.getState().loadProject(remote.data)
  follow(remote.data, mark)
}

export async function deleteCloudProject(id: string) {
  if (!backend) return
  for (let i = 0; inFlight && i < 40; i++) await new Promise((r) => setTimeout(r, 250))
  if (useEditor.getState().project.id === id) clearTimeout(timer)
  await backend.remove(id)
  setMark(id)
}

/**
 * Rename a plan that isn't open: in the account, and this device's copy if there is one. A copy here with changes the
 * account doesn't have is renamed here only (it goes up with them when the plan's next opened). One that isn't in step
 * with the account (never synced here, or older than what was synced, as one put back from a backup)
 * may hold other changes: each copy is renamed, keeping its own, and opening the plan asks which to keep.
 */
export async function renameCloudProject(id: string, name: string) {
  if (!backend) return
  const here = (await listProjects()).find((m) => m.id === id)
  const s = markOf(id)
  if (here && s && here.updatedAt > s.updatedAt) {
    const p = await loadProject(id)
    if (p) {
      await storeProject({ ...p, name, updatedAt: Date.now() })
      return
    }
  }
  const remote = await backend.get(id)
  if (!remote) throw new Error(t('That plan is no longer in your account.'))
  const data = { ...remote.data, name, updatedAt: Date.now() }
  const version = await backend.update(data, remote.version)
  if (version === null) throw new Error(t('The plan changed on another device. Open it and rename it there.'))
  if (here && !(s && here.updatedAt === s.updatedAt)) {
    const p = await loadProject(id)
    if (p) await storeProject({ ...p, name })
    return
  }
  setMark(id, { version, updatedAt: data.updatedAt })
  if (here) await storeProject(data)
}

/** Upload plans that are only on this device. Returns how many were uploaded. */
export async function uploadLocal(ids: string[], quiet = false) {
  if (!backend) return 0
  let n = 0
  for (const id of ids) {
    let p: Project | null = null
    try {
      p = await loadProject(id)
    } catch (e) {
      // One this browser can't read is left out; the rest go up.
      console.error("Couldn't read a plan to upload", id, e)
      continue
    }
    if (!p || p.access) continue
    try {
      const version = await backend.insert(p)
      setMark(id, { version, updatedAt: p.updatedAt })
      n++
    } catch (e) {
      if (!(e instanceof AlreadyExistsError)) {
        fail(e)
        break
      }
    }
  }
  if (!quiet) toast.success(n === 1 ? t('Uploaded 1 plan to your account.') : t('Uploaded {n} plans to your account.', { n }))
  return n
}

export const isSynced = (id: string) => !!markOf(id)

// ---------------------------------------------------------------------------

let started = false

export async function initCloud() {
  if (started) return
  started = true
  startAutosave()
  if (!cloudConfig) return
  const { createClient } = await import('@supabase/supabase-js')
  supabase = createClient(cloudConfig.url, cloudConfig.key, {
    auth: {
      flowType: 'pkce',
      // Back from Google or GitHub (?code=…): signed in by it. What an emailed link brings in its #… is taken here
      // instead (see takeLinkSignIn).
      detectSessionInUrl: () => false,
      persistSession: true,
      autoRefreshToken: true,
    },
  })
  links = createClient(cloudConfig.url, cloudConfig.key, {
    auth: { flowType: 'implicit', detectSessionInUrl: false, persistSession: false, autoRefreshToken: false, storageKey: 'planbreeze-email-links' },
  })
  backend = supabaseBackend(supabase, me)
  sharing = sharingBackend(supabase, me)

  // A shared plan's link (?plan=…&owner=…&key=…): opened once sign-in is restored (see openPendingShare).
  const url = new URL(window.location.href)
  const plan = url.searchParams.get('plan')
  const owner = url.searchParams.get('owner')
  if (plan && owner) {
    const link: PendingShare = { id: plan, owner, key: url.searchParams.get('key') || undefined, at: Date.now() }
    try {
      localStorage.setItem(PENDING_SHARE, JSON.stringify(link))
    } catch {
      // storage blocked: the link just won't open
    }
    for (const k of ['plan', 'owner', 'key']) url.searchParams.delete(k)
    window.history.replaceState(window.history.state, '', url.toString())
  }

  // A cancelled or failed sign-in comes back as ?error=…&error_description=…
  const err = url.searchParams.get('error_description') || url.searchParams.get('error')
  if (err) {
    sessionStorage.removeItem(JUST_SIGNED_IN)
    toast.error(t("Sign-in didn't complete: {error}", { error: err }))
    for (const k of ['error', 'error_code', 'error_description']) url.searchParams.delete(k)
    window.history.replaceState(window.history.state, '', url.toString())
  }

  // Supabase recommends not calling its API inside this callback, so defer the work. Back from a link to reset the
  // password: signed in, and asked for the new one.
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') set({ passwordOpen: 'recovery' })
    setTimeout(() => void onSession(session), 0)
  })

  // Back from a link Supabase emailed: signed in with it, the sign-in taken out of the address first.
  const hash = new URLSearchParams(window.location.hash.slice(1))
  if (hash.has('access_token') || hash.has('error') || hash.has('error_code')) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    await takeLinkSignIn(hash)
  }

  // Back from an emailed link with a code that couldn't sign in here (one sent before they worked anywhere): it only
  // works in the browser it was asked for in, and once. Confirming a new account's email is done all the same, so its
  // password signs in.
  if (url.searchParams.has('code')) {
    const { data } = await supabase.auth.getSession()
    const now = new URL(window.location.href)
    if (!data.session && now.searchParams.has('code')) {
      now.searchParams.delete('code')
      window.history.replaceState(window.history.state, '', now.toString())
      useCloud
        .getState()
        .openSignIn(true, t("That link only works once, in the browser it was asked for in. If it was to confirm your email, that's done: sign in with your password."))
    }
  }
}

// ---------------------------------------------------------------------------
// Sharing

const PENDING_SHARE = 'fp.pendingShare'
/** How long a shared link waits for its user to sign in (e.g. through an email link, in another tab). */
const PENDING_FOR = 24 * 3600 * 1000

interface PendingShare {
  owner: string
  id: string
  key?: string
  at: number
}

/** The sharing API, for the signed-in user. */
export function sharingApi(): SharingBackend {
  if (!sharing || !me()) throw new Error(t('Sign in to share plans.'))
  return sharing
}

/** The link to one of this user's plans: for the people it's shared with, and with the view key, for anyone. */
export function shareLink(id: string, key?: string | null) {
  const u = new URL(redirectUrl())
  u.searchParams.set('plan', id)
  u.searchParams.set('owner', me() ?? '')
  if (key) u.searchParams.set('key', key)
  return u.toString()
}

/** Make sure the open plan is saved in the account (it has to be there to be shared). */
export async function ensureInCloud() {
  if (!backend || !me()) throw new Error(t('Sign in to share plans.'))
  if (useCloud.getState().conflict) throw new Error(t('First choose which version of this plan to keep.'))
  for (let i = 0; inFlight && i < 40; i++) await new Promise((r) => setTimeout(r, 250))
  clearTimeout(timer)
  await saveNow()
  const id = useEditor.getState().project.id
  if (!markOf(id)) throw new Error(useCloud.getState().error ?? t("This plan isn't saved to your account yet. Check your connection and try again."))
}

/** Change what this user may do with the open plan (no undo step, and nothing to save). */
function setAccess(access: ProjectAccess | undefined) {
  useEditor.setState((s) => ({ project: { ...s.project, access } }))
}

/** The open plan isn't shared with this user any more: it stays on this device, to view. */
function lostAccess(p: Project) {
  if (p.access?.role !== 'viewer') setAccess(p.access && { ...p.access, role: 'viewer' })
  set({ saveState: 'error', error: t("this plan isn't shared with you any more") })
  toast.error(t("This plan isn't shared with you any more. Your copy stays on this device to view; make a copy to keep working on it."), {
    duration: 10000,
  })
}

/** Someone else's plan, opened: pick up the owner's latest changes, and what this user may do with it now. */
async function reconcileShared(p: Project): Promise<void> {
  const a = p.access!
  if (!backend || !sharing) return
  if (a.owner === me()) {
    // This user's own plan, opened with its link before signing in.
    setAccess(undefined)
    return reconcile()
  }
  try {
    let found = await sharing.roleFor(a.owner, p.id)
    let version = found ? await backend.version(p.id, a.owner) : null
    let byLink: CloudRow | null = null
    if (version === null && a.key) {
      byLink = await sharing.byLink(a.owner, p.id, a.key)
      if (byLink) {
        found = { role: 'viewer', ownerEmail: a.ownerEmail }
        version = byLink.version
      }
    }
    if (!found || version === null) return lostAccess(p)
    const access: ProjectAccess = { ...a, role: found.role, ownerEmail: found.ownerEmail ?? a.ownerEmail }
    const meta = markOf(p.id)
    const unsynced = !!meta && p.updatedAt > meta.updatedAt && access.role === 'editor'
    if (meta && meta.version === version) {
      if (access.role !== a.role || access.ownerEmail !== a.ownerEmail) setAccess(access)
      set({ saveState: 'saved', error: null })
      if (unsynced) schedule(0)
      return
    }
    const remote = byLink ?? (await backend.get(p.id, a.owner))
    // Changed here, or another plan opened, while that was on its way.
    const now = useEditor.getState().project
    if (now !== p) return now.id === p.id ? reconcile() : undefined
    if (!remote) return lostAccess(p)
    const data: Project = { ...remote.data, access }
    if (unsynced && passed(p.id, remote)) {
      setMark(p.id, { version: remote.version, updatedAt: remote.data.updatedAt })
      setAccess(access)
      return schedule(0)
    }
    if (unsynced) {
      set({ saveState: 'conflict', conflict: { projectId: p.id, remote: { ...remote, data } } })
      return
    }
    takeFromAccount({ version: remote.version, data })
    set({ saveState: 'saved', lastSaved: remote.updatedAt, error: null })
  } catch (e) {
    fail(e)
  }
}

/**
 * Open a plan someone shared: with this user by email (to view or edit), or with anyone who has its view link (`key`).
 * This user's own plans just open.
 */
export async function openSharedProject(owner: string, id: string, key?: string) {
  if (!backend || !sharing) throw new Error(t('Cloud sign-in is not configured.'))
  const user = useCloud.getState().user
  if (user && owner === user.id) return openCloudProject(id)
  // This device already has it as its own plan (e.g. its owner, signed out, followed its link): open that.
  const own = await loadProject(id)
  if (own && !own.access) return useEditor.getState().loadProject(own)
  let found = user ? await sharing.roleFor(owner, id) : null
  let remote = found ? await backend.get(id, owner) : null
  if (!remote && key) {
    remote = await sharing.byLink(owner, id, key)
    found = remote ? { role: 'viewer' } : null
  }
  if (!remote || !found) {
    throw new Error(
      user
        ? t("This plan isn't shared with {who}. Ask its owner to share it with that address, or sign in with the one they used.", { who: user.email ?? t('your account') })
        : t('Sign in to open this plan.'),
    )
  }
  const access: ProjectAccess = { owner, ownerEmail: found.ownerEmail, role: found.role, ...(key ? { key } : {}) }
  const data: Project = { ...remote.data, access }
  if (user) setMark(id, { version: remote.version, updatedAt: data.updatedAt })
  void saveProject(data)
  useEditor.getState().loadProject(data)
}

/** Open the shared plan whose link brought the user here, once sign-in is restored (or after they sign in). */
async function openPendingShare() {
  let link: PendingShare | null = null
  try {
    link = JSON.parse(localStorage.getItem(PENDING_SHARE) || 'null') as PendingShare | null
  } catch {
    link = null
  }
  if (!link) return
  if (Date.now() - link.at > PENDING_FOR) return localStorage.removeItem(PENDING_SHARE)
  if (!useCloud.getState().user && !link.key) {
    // Shared with people by email: they sign in first, and the link waits for them.
    useCloud.getState().openSignIn(true, t('Sign in with the email address this plan was shared with to open it.'))
    return
  }
  localStorage.removeItem(PENDING_SHARE)
  try {
    await openSharedProject(link.owner, link.id, link.key)
    const p = useEditor.getState().project
    if (p.access) {
      const who = p.access.ownerEmail
      const view = p.access.role === 'viewer'
      toast.success(
        who
          ? view
            ? t('Opened “{name}”, shared by {email} for you to view.', { name: p.name, email: who })
            : t('Opened “{name}”, shared by {email}. Your changes save to it.', { name: p.name, email: who })
          : view
            ? t('Opened “{name}”, shared for you to view.', { name: p.name })
            : t('Opened “{name}”, shared with you. Your changes save to it.', { name: p.name }),
      )
    }
  } catch (e) {
    toast.error((e as Error).message, { duration: 10000 })
  }
}

/** Forget a shared plan's link that's waiting for sign-in, unless a sign-in is under way (e.g. an email link). */
export function dismissPendingShare() {
  if (!sessionStorage.getItem(JUST_SIGNED_IN)) localStorage.removeItem(PENDING_SHARE)
}

/** Plans other people shared with this user. */
export async function listSharedWithMe(): Promise<SharedPlan[]> {
  if (!sharing || !useCloud.getState().user) return []
  return sharing.sharedWithMe()
}

/** Stop seeing a plan someone shared (it's removed from this device too). */
export async function leaveSharedProject(owner: string, id: string) {
  if (sharing && useCloud.getState().user) await sharing.leave(owner, id)
  await deleteProject(id)
  setMark(id)
}

/** Make the open plan this user's own: a copy of it, opened (e.g. to change a plan shared to view). */
export function makeOwnCopy() {
  const p = useEditor.getState().project
  const now = Date.now()
  const { access: _access, ...rest } = structuredClone(p)
  const copy: Project = { ...rest, id: uid(), name: t('{name} (copy)', { name: p.name }), createdAt: now, updatedAt: now }
  void saveProject(copy)
  useEditor.getState().loadProject(copy)
  toast.success(t("Made a copy: “{name}”. It's yours to change.", { name: copy.name }))
}

/** Development and tests only: run the sync engine against an in-memory cloud (`mem`: another tab's) with a fake user. */
export function connectMemoryCloudForTesting(mem = memoryBackend()) {
  backend = mem
  sharing = memorySharing(mem, () => useCloud.getState().user ?? undefined)
  set({ configured: true, ready: true, user: { id: 'test-user', name: 'Test user', email: 'owner@example.com' }, saveState: 'saving' })
  follow(useEditor.getState().project)
  void reconcile()
  return mem
}
