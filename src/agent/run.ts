/**
 * Doing what an AI agent asks, in the editor, as a user would: through the same model and the same history, so what it
 * does shows as it's done, saves itself, and can be undone. Each call that changes the plan is one step back.
 */
import { applyDesigns, designRoom, guessUses, isFurnished, upgradeOptions } from '@/model/design'
import type { RoomDesign } from '@/model/design'
import { analyze } from '@/model/design/layout'
import { wallAcross } from '@/model/divide'
import { patternsFor, FINISHES } from '@/model/finishes'
import { bbox, crossesItself, dist, labelPoint, pointInPolygon, signedArea } from '@/model/geometry'
import { copyItems, deleteItems, moveItems, selectionOf } from '@/model/items'
import { CEILING_STYLES, pruneControls } from '@/model/lighting'
import { METALS } from '@/model/metals'
import { personDepth } from '@/model/people'
import { isOutdoor, isOpen, moveWall, newOutdoor, newProject, newRoom, rectPoints, symbolPose } from '@/model/project'
import { resizeItem } from '@/model/choices'
import { changeRailing, isMasonry, POSTS, RAILING_COLORS } from '@/model/railing'
import { WORKTOPS } from '@/model/symbols'
import { projectFromTemplate, TEMPLATES } from '@/model/templates'
import type { Floor, ItemRef, PlanSymbol, Point, Project, Room, RoomFloor, Surface, WallSurface } from '@/model/types'
import { addFloor, applyCeiling, closeWall, currentFloor, deleteFloor, draftFloor, duplicateFloor, fixAttachments, freshSymbol, isViewOnly, openWall, renameRoom, updatePerson, useEditor } from '@/store/editor'
import { check, hits, inFront, roomProblems } from './check'
import { choose } from './options'
import { alongSaid, colorsOf, FLOOR_FINISHES, itemSaid, kindOf, kindSaid, librarySaid, measured, planSaid, WALL_FINISHES } from './plan'
import { isTool, onlyReads, SCHEMAS } from './tools'
import type { Args, PlaceSpec, ToolName } from './tools'
import { beyond, findItem, findRoom, findWall, put, r1, roomWalls, Trouble } from './where'

export interface Picture {
  /** Base64, no `data:` before it. */
  data: string
  mimeType: string
  says: string
}

export interface Answer {
  text: string
  picture?: Picture
}

/** What the runner asks of the app round it (a stand-in for each, in tests). */
export interface Host {
  look: (args: Args<'look'>, floor: Floor) => Promise<Picture>
  /** The plans the agent may use: those it's been let into, or every one of the user's. */
  allowed: (id: string) => boolean
  /** Let it use one it's made itself. */
  allow: (id: string) => void
  plans: () => Promise<{ id: string; name: string; updatedAt: number }[]>
  open: (id: string) => Promise<void>
  /** Open a new plan, and keep it. */
  start: (p: Project) => Promise<void>
  /** Let the page draw between one room and the next. */
  breathe: () => Promise<void>
}

const editor = () => useEditor.getState()

// ---------------------------------------------------------------------------
// One call, one step back

/** The plans as an agent's calls left them, by their floors (the same through undo and redo): what it may take back. */
const left = new WeakSet<Floor[]>()

/** Do it as one step of the history, the user's selection kept; or, if it can't be done, not at all. */
function step<T>(does: () => T): T {
  const { project, past, future, selection, tool, floorId } = editor()
  try {
    return does()
  } catch (e) {
    useEditor.setState({ project, past, future, floorId })
    throw e
  } finally {
    const now = editor()
    if (now.project !== project) {
      left.add(now.project.floors)
      useEditor.setState({ past: [...past, project].slice(-100), future: [] })
    }
    const floor = currentFloor(editor())
    // What the user had picked stays picked, if it's still there.
    const there = (r: ItemRef) => (r.kind === 'room' ? floor.rooms : r.kind === 'symbol' ? floor.symbols : [...(floor.dimensions ?? []), ...(floor.views ?? [])]).some((x) => x.id === r.id)
    const kept = selection && floor.id === floorId && (selection.kind === 'multi' ? selectionOf(selection.items.filter(there)) : there(selection as ItemRef) ? selection : null)
    // (A corner or a wall of a room picked: only the room, in case its walls have changed.)
    useEditor.setState({ tool, selection: kept && kept.kind === 'room' ? { kind: 'room', id: kept.id } : kept || null })
  }
}

/** The floor asked for (as usual, the open one). */
function floorOf(ref?: string): Floor {
  const { project } = editor()
  if (ref === undefined) return currentFloor(editor())
  const same = (f: Floor) => f.id === ref || f.name.trim().toLowerCase() === ref.trim().toLowerCase()
  const found = project.floors.find(same)
  if (!found) throw new Trouble(`There's no floor "${ref}". This plan's floors: ${project.floors.map((f) => f.name).join(', ')}.`)
  return found
}

/** …and opened, to change it: what the agent does is seen as it does it. */
function onFloor(ref?: string): Floor {
  const f = floorOf(ref)
  if (f.id !== currentFloor(editor()).id) editor().setFloor(f.id)
  return f
}
const floorNow = () => currentFloor(editor())

/** Each of a list done by itself: what's wrong with one doesn't stop the rest. */
function each<T>(list: T[], name: (x: T, i: number) => string, does: (x: T, i: number) => string[]): { done: string[]; failed: string[] } {
  const done: string[] = []
  const failed: string[] = []
  list.forEach((x, i) => {
    try {
      done.push(...does(x, i))
    } catch (e) {
      if (!(e instanceof Trouble)) throw e
      failed.push(`${name(x, i)}: ${e.message}`)
    }
  })
  return { done, failed }
}

const listed = (title: string, rows: string[]) => (rows.length ? [`${title}:`, ...rows.map((r) => `- ${r}`)] : [])
function report(did: string, { done, failed }: { done: string[]; failed: string[] }, after: string[] = []) {
  if (!done.length && failed.length) throw new Trouble([`Nothing was changed.`, ...failed.map((f) => `- ${f}`)].join('\n'))
  return [...listed(did, done), ...listed('NOT done', failed), ...listed('To put right', after)].join('\n')
}

// ---------------------------------------------------------------------------
// Rooms

const HEX = /^#[0-9a-f]{6}$/i
function colorIn(finish: string, color: string): string {
  const known = colorsOf(finish).find((c) => c.name.toLowerCase() === color.trim().toLowerCase())
  if (known) return known.hex
  if (HEX.test(color)) return color.toLowerCase()
  throw new Trouble(`${finish} doesn't come in "${color}". Its colors: ${colorsOf(finish).map((c) => c.name).join(', ')}; or any as #rrggbb.`)
}

type SurfaceSpec = NonNullable<NonNullable<Args<'edit_rooms'>['changes'][number]['walls']>>

function surfaceOf(s: SurfaceSpec, place: 'floor' | 'wall'): Surface {
  const finishes = place === 'floor' ? FLOOR_FINISHES : WALL_FINISHES
  const finish = s.finish.trim().toLowerCase()
  if (!finishes.includes(finish)) throw new Trouble(`${place === 'floor' ? 'Floors' : 'Walls'} can't be finished in "${s.finish}". They can be: ${finishes.join(', ')}.`)
  const def = FINISHES[finish as keyof typeof FINISHES]
  const size = s.size as [number, number] | undefined
  if (s.pattern && !patternsFor(def, size ?? def.sizes[0]).includes(s.pattern)) {
    throw new Trouble(`${finish}${s.size ? ` ${s.size.join('×')}` : ''} isn't laid ${s.pattern}: ${patternsFor(def, size ?? def.sizes[0]).join(', ') || 'it has no pattern'}.${def.patterns.includes(s.pattern) ? ' (Its pieces have to be twice as long as they’re wide.)' : ''}`)
  }
  const design = s.design && def.designs?.find((d) => [d.id, d.name.toLowerCase()].includes(s.design!.toLowerCase()))
  if (s.design && !design) throw new Trouble(def.designs ? `There's no wallpaper "${s.design}". They are: ${def.designs.map((d) => d.id).join(', ')}.` : `Only wallpaper has a design.`)
  return {
    finish: finish as Surface['finish'],
    ...(s.color && { color: colorIn(finish, s.color) }),
    ...(size && { size }),
    ...(s.pattern && { pattern: s.pattern }),
    ...(s.gloss && def.gloss && { gloss: s.gloss }),
    ...(s.turned && { turned: true }),
    ...(design && { design: design.id }),
  }
}
const wallSurfaceOf = (s: SurfaceSpec): WallSurface => ({
  ...(surfaceOf(s, 'wall') as WallSurface),
  ...(s.height && { height: s.height }),
  ...(s.above && { above: colorIn('paint', s.above) }),
})

type RoomLook = Pick<
  Args<'edit_rooms'>['changes'][number],
  'use' | 'floor' | 'walls' | 'wall_finishes' | 'ceiling' | 'ceiling_color' | 'shadow_gaps' | 'curtain_pockets' | 'skirting' | 'covered' | 'railing' | 'outer_wall'
>

const edges = (room: Room, walls: (string | number)[]) => {
  const list = [...new Set(walls.map((w) => findWall(room, w as number).index))].sort((a, b) => a - b)
  return list.length ? list : undefined
}

function skirtingOf(s: NonNullable<RoomLook['skirting']>): Room['skirting'] {
  const { color, which, ...rest } = s
  const top = s.of === 'stone' && which !== undefined ? WORKTOPS.find((w) => w.id === which)?.id : undefined
  const metal = s.of === 'metal' && which !== undefined ? METALS.find((m) => m.id === which)?.id : undefined
  if (which !== undefined && !top && !metal) throw new Trouble(`Skirting "which" is for stone (${WORKTOPS.map((w) => w.id).join(', ')}) or metal (${METALS.map((m) => m.id).join(', ')}).`)
  return { ...rest, ...(color && { color: colorIn(s.of === 'wood' ? 'hdf' : 'paint', color) }), ...(top && { top }), ...(metal && { metal }) }
}

/** A balcony with its railing changed: that, and how thick it is. */
function railed(room: Room, { thickness, color, coping, posts, scrolls, ...rest }: NonNullable<RoomLook['railing']>): Pick<Room, 'railing' | 'wallThickness'> {
  const r = { ...room }
  changeRailing(r, rest)
  const { style } = r.railing!
  if (coping !== undefined && !isMasonry(style)) throw new Trouble(`A ${style} railing has no coping: only solid and classic ones do.`)
  if ((posts !== undefined || scrolls !== undefined) && style !== 'classic') throw new Trouble(`A ${style} railing has no posts or scrolls: only a classic one does.`)
  if (color && (style === 'glass' || style === 'none')) throw new Trouble(`A ${style} railing has no color.`)
  if (thickness) r.wallThickness = Math.min(thickness, 60)
  const hex = color && (RAILING_COLORS.find((c) => c.name.toLowerCase() === color.trim().toLowerCase())?.hex ?? (HEX.test(color) ? color.toLowerCase() : undefined))
  if (color && !hex) throw new Trouble(`Railings don't come in "${color}". Their colors: ${RAILING_COLORS.map((c) => c.name).join(', ')}; or any as #rrggbb.`)
  changeRailing(r, { ...(color !== undefined && { color: hex ?? undefined }), ...(coping !== undefined && { coping }), ...(posts !== undefined && { posts: posts > 0 ? Math.min(POSTS.max, Math.max(POSTS.min, posts)) : 0 }), ...(scrolls !== undefined && { scrolls }) })
  return { railing: r.railing, wallThickness: r.wallThickness }
}

/** What a room's for, and its finishes and ceiling: all checked first, so it's all done or none of it. */
function dress(id: string, look: RoomLook) {
  const room = findRoom(floorNow(), id)
  const patch: Partial<Record<keyof Room, unknown>> = {}
  if (look.use !== undefined) patch.use = look.use
  if (look.floor !== undefined) patch.floor = look.floor === null ? undefined : (surfaceOf(look.floor, 'floor') as RoomFloor)
  if (look.walls !== undefined) patch.walls = look.walls === null ? undefined : wallSurfaceOf(look.walls)
  if (look.wall_finishes) {
    const list = room.points.map((_, i) => room.wallFinishes?.[i] ?? null)
    for (const { wall, surface } of look.wall_finishes) list[findWall(room, wall).index] = surface && wallSurfaceOf(surface)
    patch.wallFinishes = list.some(Boolean) ? list : undefined
  }
  if (look.ceiling_color !== undefined) patch.ceilingColor = look.ceiling_color === null ? undefined : colorIn('paint', look.ceiling_color)
  if (look.shadow_gaps) patch.shadowGaps = edges(room, look.shadow_gaps)
  if (look.curtain_pockets) patch.curtainPockets = edges(room, look.curtain_pockets)
  if (look.skirting !== undefined) patch.skirting = look.skirting === null ? undefined : skirtingOf(look.skirting)
  if ((look.covered !== undefined || look.railing || look.outer_wall !== undefined) && !isOutdoor(room)) throw new Trouble(`${room.name} is a room: only balconies and terraces are covered, or have a railing or the building's wall outside.`)
  if (look.covered !== undefined) patch.covered = look.covered
  if (look.outer_wall !== undefined) patch.outerWall = look.outer_wall === null ? undefined : wallSurfaceOf(look.outer_wall)
  if (look.railing) Object.assign(patch, railed(room, look.railing))
  if (Object.keys(patch).length) {
    editor().commit((d) => {
      const r = draftFloor(d).rooms.find((x) => x.id === room.id) as unknown as Record<string, unknown>
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete r[k]
        else r[k] = v
      }
    })
  }
  if (look.ceiling !== undefined) {
    applyCeiling(room.id, look.ceiling?.style ?? null)
    const { drop, band } = look.ceiling ?? {}
    if (look.ceiling) {
      const usual = CEILING_STYLES[look.ceiling.style].defaults
      editor().commit((d) => {
        const c = draftFloor(d).rooms.find((x) => x.id === room.id)?.ceiling
        if (c) Object.assign(c, { drop: Math.min(drop ?? usual.drop, 120), band: look.ceiling!.style === 'flat' ? 0 : (band ?? usual.band) })
      })
    }
  }
}

/** Take away the wall between two rooms: from whichever of them it's seen whole. */
function openBetween(a: Room, b: Room) {
  const { rooms } = floorNow()
  for (const [r, o] of [[a, b], [b, a]]) {
    const edge = r.points.findIndex((_, i) => wallAcross(r, i, rooms)?.room.id === o.id)
    if (edge >= 0) return openWall(r.id, edge)
  }
  throw new Trouble(`There's no wall to take away between ${a.name} and ${b.name}: they have to stand next to each other, a wall's thickness apart.`)
}

const outline = (points: Point[]) => {
  const pts = points.map((p) => ({ x: r1(p.x), y: r1(p.y) }))
  if (crossesItself(pts)) throw new Trouble('That outline crosses itself.')
  if (Math.abs(signedArea(pts)) < 2500) throw new Trouble('That outline has hardly any floor in it.')
  // Clockwise on the plan, as rooms are drawn.
  return signedArea(pts) < 0 ? pts.reverse() : pts
}

type RoomSpec = Args<'add_rooms'>['rooms'][number]

const outdoor = (r: RoomSpec) => (r.kind === 'room' ? undefined : r.kind)

/** Where a new room goes: its inside corners. */
function shapeOf(r: RoomSpec, floor: Floor, wall: number): Point[] {
  if (r.points) return outline(r.points)
  let { width, length } = r
  if (!r.beside) {
    if (!width || !length) throw new Trouble('Give its width (west to east) and length (north to south), or its points.')
    if ((r.x === undefined || r.y === undefined) && floor.rooms.length) throw new Trouble('Say where it goes: `beside` another room, or x and y.')
    return rectPoints(r.x ?? 0, r.y ?? 0, width, length)
  }
  const { side, align = 'start', shift = 0 } = r.beside
  const other = findRoom(floor, r.beside.room)
  const b = bbox(other.points)
  const across = side === 'east' || side === 'west'
  // As long as the room it's beside, along the wall between them, if it isn't said.
  if (across) length ??= b.maxY - b.minY
  else width ??= b.maxX - b.minX
  if (!width || !length) throw new Trouble(`Give its ${across ? 'width (west to east)' : 'length (north to south)'}.`)
  // The wall between them is the indoor one's, beside a balcony.
  const gap = outdoor(r) ? other.wallThickness : isOutdoor(other) ? wall : Math.max(wall, other.wallThickness)
  const along = (from: number, to: number, size: number) => (align === 'start' ? from : align === 'end' ? to - size : (from + to - size) / 2) + shift
  if (across) return rectPoints(side === 'east' ? b.maxX + gap : b.minX - gap - width, along(b.minY, b.maxY, length), width, length)
  return rectPoints(along(b.minX, b.maxX, width), side === 'south' ? b.maxY + gap : b.minY - gap - length, width, length)
}

const placeSaid = (r: Room) => {
  const b = bbox(r.points)
  const whole = Math.abs(Math.abs(signedArea(r.points)) - (b.maxX - b.minX) * (b.maxY - b.minY)) < 100
  return `${JSON.stringify(r.name)} (id ${r.id}): x ${r1(b.minX)} to ${r1(b.maxX)}, y ${r1(b.minY)} to ${r1(b.maxY)}${whole ? '' : ', at its widest (it isn’t a rectangle)'}`
}

function addRooms({ floor: ref, rooms }: Args<'add_rooms'>): string {
  onFloor(ref)
  const made: string[] = []
  const out = step(() =>
    each(rooms, (r) => r.name, (r) => {
      const floor = floorNow()
      const wall = editor().project.defaultWallThickness
      const points = shapeOf(r, floor, wall)
      const room = { ...(outdoor(r) ? newOutdoor(floor, points, outdoor(r)!) : newRoom(floor, points, wall)), name: r.name.trim() }
      const before = editor()
      try {
        editor().commit((d) => void draftFloor(d).rooms.push(room))
        dress(room.id, r)
        for (const o of r.open_to ?? []) openBetween(findRoom(floorNow(), room.id), findRoom(floorNow(), o))
      } catch (e) {
        useEditor.setState({ project: before.project })
        throw e
      }
      made.push(room.id)
      return [placeSaid(findRoom(floorNow(), room.id))]
    }),
  )
  editor().requestFit()
  const floor = floorNow()
  return report('Added', out, roomProblems(floor, floor.rooms.filter((r) => made.includes(r.id))))
}

function editRooms({ floor: ref, changes }: Args<'edit_rooms'>): string {
  onFloor(ref)
  const ids: string[] = []
  const out = step(() =>
    each(changes, (c) => c.room, (c) => {
      const before = editor()
      const room = findRoom(floorNow(), c.room)
      const now = () => findRoom(floorNow(), room.id)
      const did: string[] = []
      /** A new outline for it, its doors and windows kept on their walls. */
      const reshape = (points: Point[]) => {
        const old = now()
        if (crossesItself(points)) throw new Trouble('Its walls would cross.')
        editor().commit((d) => {
          draftFloor(d).rooms.find((r) => r.id === room.id)!.points = points
          fixAttachments(d, old, points.length !== old.points.length)
        })
      }
      try {
        if (c.name !== undefined && c.name.trim() !== room.name) renameRoom(room.id, c.name.trim())
        for (const o of c.close_to ?? []) {
          const other = findRoom(floorNow(), o)
          const w = roomWalls(now()).find((x) => x.open && beyondOpen(now(), x.index, other))
          if (!w) throw new Trouble(`${now().name} isn't open to ${other.name}.`)
          closeWall(room.id, w.index)
        }
        if (c.points) reshape(outline(c.points))
        for (const m of c.move_walls ?? []) reshape(moveWall(now().points, findWall(now(), m.wall).index, m.by).map((p) => ({ x: r1(p.x), y: r1(p.y) })))
        if (c.move) {
          const f = floorNow()
          const inIt = f.symbols.filter((s) => !s.wall && !s.room && pointInPolygon(s, now().points)).map((s): ItemRef => ({ kind: 'symbol', id: s.id }))
          const clip = copyItems(f, [{ kind: 'room', id: room.id }, ...inIt])
          editor().commit((d) => moveItems(draftFloor(d), clip, c.move!.x, c.move!.y))
        }
        for (const o of c.open_to ?? []) {
          const gone = openBetween(now(), findRoom(floorNow(), o))
          if (gone > 0) did.push(`${gone} doors or windows in the wall that was between ${now().name} and ${o} went with it`)
        }
        dress(room.id, c)
      } catch (e) {
        useEditor.setState({ project: before.project })
        throw e
      }
      ids.push(room.id)
      return [placeSaid(now()), ...did]
    }),
  )
  const floor = floorNow()
  return report('Changed', out, [...new Set([...roomProblems(floor, floor.rooms.filter((r) => ids.includes(r.id))), ...troubles(floor, floor.symbols.filter((s) => !s.wall && floor.rooms.some((r) => ids.includes(r.id) && pointInPolygon(s, r.points))))])])
}

/** Whether a room's open side is open to that room. */
function beyondOpen(room: Room, edge: number, other: Room) {
  const w = roomWalls(room)[edge]
  return isOpen(room, edge) && beyond(room, w, { ...floorNow(), rooms: [room, other] }).length > 0
}

// ---------------------------------------------------------------------------
// Items

/** What the items just placed or changed are in the way of. */
function troubles(floor: Floor, items: PlanSymbol[]): string[] {
  return check(floor, new Set(items.map((s) => s.id))).problems
}

/** Its sizes and options, as asked: a look and a style come in sizes of their own, so they go first. */
function make(s: PlanSymbol, { width, depth, height, options = {} }: { width?: number; depth?: number; height?: number; options?: Record<string, unknown> }) {
  const FIRST = ['look', 'style', 'mount', 'corner', 'ceilingCabinet', 'pullOut', 'inches', 'litres']
  const some = (first: boolean) => Object.fromEntries(Object.entries(options).filter(([k]) => FIRST.includes(k) === first))
  const wrong = choose(s, some(true))
  const size = { ...(width !== undefined && { width }), ...(depth !== undefined && { depth }), ...(height !== undefined && { height }) }
  if (Object.keys(size).length) resizeItem(s, size)
  wrong.push(...choose(s, some(false)))
  if (wrong.length) throw new Trouble(wrong.join('\n  '))
  if (s.type === 'person') s.depth = personDepth(s.height, s.width, s.pose)
  // Asked for a size it can't be: said, not left for them to find.
  return (['width', 'depth', 'height'] as const).flatMap((k) => (size[k] !== undefined && Math.abs(s[k] - size[k]!) > 0.6 ? [`its ${k} is ${r1(s[k])}, as near ${size[k]} as it comes`] : []))
}

/** Whether something can stand there, with the floor it needs in front of it. */
function standsFree(floor: Floor, uses: ReturnType<typeof guessUses>) {
  const kept = new Map<string, ReturnType<typeof analyze>>()
  const usable = new Map<string, PlanSymbol[]>()
  return (s: PlanSymbol, room: Room) => {
    if (!kept.has(room.id)) kept.set(room.id, analyze(room, floor, [], uses))
    const an = kept.get(room.id)!
    if (hits(s, floor, an).length || inFront(s, room, floor)) return false
    // Nor on the floor others there need in front of them.
    if (!usable.has(room.id)) usable.set(room.id, floor.symbols.filter((o) => pointInPolygon(symbolPose(o, floor.rooms), room.points) && !inFront(o, room, floor)))
    const now = { ...floor, symbols: [...floor.symbols, s] }
    return !usable.get(room.id)!.some((o) => o.id !== s.id && dist(symbolPose(o, floor.rooms), s) < 400 && inFront(o, room, now))
  }
}

/** What's worked out for a new item from where it is: found once it's known where that is. */
const BY_PLACE = new Set(['beam', 'alcove-niche', 'partition', 'switch', 'wall-post'])

type ItemSpec = Args<'place_items'>['items'][number]

/** A new item where it was asked for, as it was asked for. */
function placed(it: ItemSpec, place: PlaceSpec): { sym: PlanSymbol; notes: string[] } {
  const floor = floorNow()
  const fits = standsFree(floor, guessUses(floor))
  let sym = freshSymbol(it.type, { x: 0, y: 0 })
  const spec = { ...place, fit: it.width === undefined }
  if (it.type === 'beam' && place.room !== undefined && place.x === undefined && place.wall === undefined && it.width === undefined) {
    // From wall to wall, across the room.
    const p = labelPoint(findRoom(floor, place.room).points)
    sym = freshSymbol(it.type, p)
    return { notes: make(sym, it), sym }
  }
  let notes = make(sym, it)
  put(sym, spec, floor, fits)
  if (BY_PLACE.has(sym.type)) {
    const again = freshSymbol(it.type, sym, sym.rotation, sym.wall)
    if (sym.type !== 'beam') sym = { ...again, flipX: sym.flipX, flipY: sym.flipY }
    notes = make(sym, it)
  }
  return { sym, notes }
}

/** Spread evenly over a room: the middles of the columns and rows. */
function gridIn(room: Room, { columns, rows, margin }: NonNullable<ItemSpec['grid']>): Point[] {
  const b = bbox(room.points)
  const at = (from: number, to: number, n: number, i: number) => {
    if (n === 1) return (from + to) / 2
    const m = margin ?? (to - from) / n / 2
    return from + m + (i * (to - from - 2 * m)) / (n - 1)
  }
  const out: Point[] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) out.push({ x: r1(at(b.minX, b.maxX, columns, c)), y: r1(at(b.minY, b.maxY, rows, r)) })
  return out.filter((p) => pointInPolygon(p, room.points))
}

function placeItems({ floor: ref, items }: Args<'place_items'>): string {
  onFloor(ref)
  const ids: string[] = []
  /** What they're called in this call. */
  const refs = new Map<string, string[]>()
  const real = (r: string) => refs.get(r)?.[0] ?? r
  const out = step(() =>
    each(items, (it, i) => `item ${i + 1}, ${it.type}`, (it) => {
      kindOf(it.type)
      const place: PlaceSpec = { ...it.place, ...(it.place.beside !== undefined && { beside: real(it.place.beside) }), ...(it.place.over !== undefined && { over: real(it.place.over) }) }
      const options = { ...it.options }
      if (Array.isArray(options.controls)) options.controls = options.controls.flatMap((c) => refs.get(String(c)) ?? [findItem(floorNow(), String(c)).id])
      let spots: PlaceSpec[] = [place]
      if (it.grid) {
        if (place.room === undefined) throw new Trouble('A grid goes over a room: say which with place.room.')
        spots = gridIn(findRoom(floorNow(), place.room), it.grid).map((p) => ({ ...p, facing: place.facing }))
      }
      const said: string[] = []
      const before = editor().project
      const mine: string[] = []
      try {
        for (const spot of spots) {
          const { sym, notes } = placed({ ...it, options }, spot)
          // A room's own light: one of each.
          if (sym.room && floorNow().symbols.some((s) => s.room === sym.room && s.type === sym.type)) throw new Trouble(`${findRoom(floorNow(), sym.room).name} has a ${sym.type} already.`)
          editor().commit((d) => void draftFloor(d).symbols.push(sym))
          if (sym.type === 'person') updatePerson(sym.id)
          mine.push(sym.id)
          const now = floorNow().symbols.find((s) => s.id === sym.id)!
          said.push([itemSaid(now, floorNow()), now.wall && alongSaid(now, floorNow()), ...notes].filter(Boolean).join(' · '))
        }
      } catch (e) {
        useEditor.setState({ project: before })
        throw e
      }
      ids.push(...mine)
      if (it.ref) refs.set(it.ref, mine)
      return it.grid ? [`${it.type} ×${mine.length}: ${mine.join(', ')}`] : said
    }),
  )
  const floor = floorNow()
  return report('Placed', out, troubles(floor, floor.symbols.filter((s) => ids.includes(s.id))))
}

function editItems({ floor: ref, changes }: Args<'edit_items'>): string {
  onFloor(ref)
  const ids: string[] = []
  const out = step(() =>
    each(changes, (c) => c.id, (c) => {
      const floor = floorNow()
      const old = findItem(floor, c.id)
      const sym = structuredClone(old)
      const options = { ...c.options }
      if (Array.isArray(options.controls)) options.controls = options.controls.map((x) => findItem(floor, String(x)).id)
      const notes = make(sym, { ...c, options })
      if (c.turn) {
        if (sym.wall) throw new Trouble('It’s in a wall, so it can’t be turned: use flipX, flipY, or place.opens_into and place.hinge.')
        sym.rotation = (((sym.rotation + c.turn) % 360) + 360) % 360
      }
      if (c.place) {
        const without = { ...floor, symbols: floor.symbols.filter((s) => s.id !== sym.id) }
        const swings = c.place.opens_into !== undefined || c.place.hinge !== undefined
        const { opens_into, hinge, ...elsewhere } = c.place
        // Only which way it opens: it stays where it is.
        const stays = swings && !Object.keys(elsewhere).length && !!sym.wall
        const room = stays ? floor.rooms.find((r) => r.id === sym.wall!.roomId) : undefined
        const spot: PlaceSpec = room ? { ...stayingAt(sym, room), opens_into, hinge } : c.place
        put(sym, { ...spot, fit: false }, without, standsFree(without, guessUses(floor)))
      }
      editor().commit((d) => {
        const f = draftFloor(d)
        f.symbols[f.symbols.findIndex((s) => s.id === sym.id)] = sym
      })
      if (sym.type === 'person') updatePerson(sym.id)
      ids.push(sym.id)
      const now = floorNow().symbols.find((s) => s.id === sym.id)!
      return [[itemSaid(now, floorNow(), true), now.wall && alongSaid(now, floorNow()), ...notes].filter(Boolean).join(' · ')]
    }),
  )
  const floor = floorNow()
  return report('Changed', out, troubles(floor, floor.symbols.filter((s) => ids.includes(s.id))))
}

/** Where something in a wall is, as it would be asked for. */
function stayingAt(sym: PlanSymbol, room: Room): PlaceSpec {
  const w = roomWalls(room)[sym.wall!.edge]
  return { room: room.id, wall: w.index, at: w.turned ? w.length - sym.wall!.offset : sym.wall!.offset }
}

function remove({ floor: ref, ids, contents }: Args<'remove'>): string {
  onFloor(ref)
  return step(() => {
    const floor = floorNow()
    const refs: ItemRef[] = []
    const { done, failed } = each(ids, (id) => id, (id) => {
      const sym = floor.symbols.find((s) => s.id === id)
      if (sym) {
        refs.push({ kind: 'symbol', id })
        return [`${sym.type} ${id}`]
      }
      if (!floor.rooms.some((r) => r.id === id || r.name.toLowerCase() === id.trim().toLowerCase())) throw new Trouble('there’s nothing with that id on this floor')
      const room = findRoom(floor, id)
      refs.push({ kind: 'room', id: room.id })
      const inIt = contents ? floor.symbols.filter((s) => !s.wall && !s.room && pointInPolygon(s, room.points)) : []
      refs.push(...inIt.map((s): ItemRef => ({ kind: 'symbol', id: s.id })))
      return [`${room.name}${inIt.length ? ` and the ${inIt.length} things in it` : ''}`]
    })
    editor().commit((d) => {
      deleteItems(draftFloor(d), refs)
      pruneControls(draftFloor(d))
    })
    return report('Removed', { done, failed })
  })
}

// ---------------------------------------------------------------------------
// The designer

async function designRooms(a: Args<'design_rooms'>, host: Host): Promise<string> {
  const floor = onFloor(a.floor)
  const uses = guessUses(floor)
  const rooms = a.rooms ? a.rooms.map((r) => findRoom(floor, r)) : floor.rooms.filter((r) => r.points.length >= 3 && uses.has(r.id) && !isFurnished(floor, r))
  if (!rooms.length) throw new Trouble(floor.rooms.length ? 'Every room is furnished already. Name the rooms to design again.' : 'There are no rooms yet: draw them with add_rooms.')
  const opts = upgradeOptions({ style: a.style, furniture: a.furniture, finishes: a.finishes, ceilings: a.ceilings, lighting: a.lighting, curtains: a.curtains, ac: a.ac })
  const designs: RoomDesign[] = []
  const skipped: string[] = []
  for (const room of rooms) {
    const use = uses.get(room.id)
    if (use) designs.push(designRoom(floor, room, use, uses, opts, a.idea ?? 0))
    else skipped.push(`${room.name}: say what it's for first (edit_rooms, use)`)
    await host.breathe()
  }
  if (!designs.length) throw new Trouble(skipped.join('\n'))
  if (floorNow().id !== floor.id) editor().setFloor(floor.id)
  step(() => editor().commit((d) => applyDesigns(draftFloor(d), designs)))
  const now = floorNow()
  const done = designs.map((d) => {
    const count = new Map<string, number>()
    for (const s of d.add) count.set(s.type, (count.get(s.type) ?? 0) + 1)
    return `${findRoom(now, d.roomId).name} as a ${d.use}: ${[...count].map(([t, n]) => (n > 1 ? `${n} ${t}` : t)).join(', ') || 'nothing would fit'}${d.remove.length ? ` (${d.remove.length} things that were there taken out)` : ''}`
  })
  const added = new Set(designs.flatMap((d) => d.add.map((s) => s.id)))
  return [report('Designed', { done, failed: skipped }, troubles(now, now.symbols.filter((s) => added.has(s.id)))), 'get_plan with a room lists what’s in it, with ids. `idea` gives another layout.'].join('\n')
}

// ---------------------------------------------------------------------------
// Floors, plans, history

function floors(a: Args<'floors'>): string {
  const all = () => editor().project.floors
  if (a.action === 'open') return `${onFloor(a.floor).name} is open.`
  const f = floorOf(a.floor)
  const named = (name?: string, height?: number) =>
    editor().commit((d) => {
      const x = draftFloor(d)
      if (name) x.name = name
      if (height) x.height = height
    })
  if (a.height !== undefined && (a.height < 200 || a.height > 600)) throw new Trouble('Walls are 200 to 600 cm high.')
  const others = step(() => {
    if (a.action === 'add') {
      addFloor()
      named(a.name, a.height)
      return ''
    }
    if (a.action === 'copy') {
      duplicateFloor(f.id)
      named(a.name, a.height)
      return ''
    }
    if (a.action === 'remove') {
      if (all().length < 2) throw new Trouble('It’s the plan’s only floor.')
      deleteFloor(f.id)
      return `${f.name} is gone. `
    }
    editor().setFloor(f.id)
    if (a.action === 'rename' && !a.name?.trim()) throw new Trouble('Give its new name.')
    if (a.action === 'height' && !a.height) throw new Trouble('Give its walls’ height.')
    named(a.name?.trim(), a.height)
    return ''
  })
  if (a.action === 'add' || a.action === 'copy') editor().requestFit()
  return `${others}Floors, lowest first: ${all().map((x) => `${x.name} (id ${x.id}, ${x.height} cm high${x.id === editor().floorId ? ', open' : ''})`).join('; ')}`
}

function undo({ steps = 1, redo }: Args<'undo'>): string {
  let n = 0
  while (n < steps) {
    const { project, past, future } = editor()
    const next = redo ? future[0] : project
    if (!(redo ? future : past).length || !next || !left.has(next.floors)) break
    if (redo) editor().redo()
    else editor().undo()
    n++
  }
  const word = redo ? 'Done again' : 'Taken back'
  if (n) return `${word}: ${n} ${n === 1 ? 'step' : 'steps'}.${n < steps ? ' (No more were yours.)' : ''}`
  throw new Trouble(redo ? 'There’s nothing of yours to do again.' : 'The last change wasn’t yours, so it stays: the user can undo it, or ask you to change it.')
}

async function newPlan(a: Args<'new_plan'>, host: Host): Promise<string> {
  const start = (a.start ?? 'blank').trim().toLowerCase()
  const now = Date.now()
  let p: Project
  if (start === 'blank') p = newProject(a.name)
  else if (start === 'copy') {
    const { access: _, ...rest } = structuredClone(editor().project)
    p = { ...rest, id: newProject().id, name: a.name ?? `${rest.name} (copy)`, createdAt: now, updatedAt: now }
  } else {
    const tpl = TEMPLATES.find((t) => t.id === start || t.name.toLowerCase() === start)
    if (!tpl) throw new Trouble(`There's no template "${a.start}". They are: blank, copy, ${TEMPLATES.map((t) => t.id).join(', ')}.`)
    p = projectFromTemplate(tpl)
    if (a.name) p.name = a.name
  }
  host.allow(p.id)
  await host.start(p)
  return `${JSON.stringify(p.name)} (id ${p.id}) is open.\n\n${planSaid(editor().project, floorNow(), floorNow().id, undefined, false)}`
}

async function openPlan({ id }: Args<'open_plan'>, host: Host): Promise<string> {
  if (!host.allowed(id)) throw new Trouble('The user let you use only the plan they had open (and any you made). Ask them: they can choose “All my plans” when they connect you.')
  if (id !== editor().project.id) await host.open(id)
  return planSaid(editor().project, floorNow(), floorNow().id, undefined, false)
}

// ---------------------------------------------------------------------------

/** Tools that have nothing to do with the plan that's open. */
const ANYWHERE = new Set<ToolName>(['list_plans', 'open_plan', 'new_plan', 'search_library', 'describe_item'])

/** Do what's asked. Throws `Trouble`, in words for the agent, when it can't be done. */
export async function run(name: string, given: unknown, host: Host): Promise<Answer> {
  if (!isTool(name)) throw new Trouble(`There's no tool "${name}". Reload the tools.`)
  const read = SCHEMAS[name].safeParse(given ?? {})
  if (!read.success) throw new Trouble(`That isn't how ${name} is asked:\n${read.error.issues.map((i) => `- ${i.path.join('.') || 'arguments'}: ${i.message}`).join('\n')}`)
  const args = read.data as never
  const { project } = editor()
  if (!ANYWHERE.has(name) || (name === 'new_plan' && (args as Args<'new_plan'>).start === 'copy')) {
    if (!host.allowed(project.id)) throw new Trouble('The user has opened another plan, one they haven’t let you into. Ask them to go back to the one you were working in, or to connect you again.')
  }
  if (!ANYWHERE.has(name) && !onlyReads(name) && !(name === 'floors' && (args as Args<'floors'>).action === 'open') && isViewOnly(project)) throw new Trouble('This plan is shared with the user to view only. new_plan with start "copy" makes a copy that can be changed.')
  const text = await answer(name, args, host)
  return typeof text === 'string' ? { text } : text
}

async function answer(name: ToolName, args: never, host: Host): Promise<string | Answer> {
  switch (name) {
    case 'get_plan': {
      const a: Args<'get_plan'> = args
      const floor = floorOf(a.floor)
      return planSaid(editor().project, floor, floorNow().id, a.room === undefined ? undefined : findRoom(floor, a.room), a.detail === 'full')
    }
    case 'list_plans': {
      const list = (await host.plans()).filter((p) => host.allowed(p.id))
      const open = editor().project.id
      return [...list.map((p) => `- ${JSON.stringify(p.name)} (id ${p.id}), changed ${new Date(p.updatedAt).toISOString().slice(0, 10)}${p.id === open ? ', open' : ''}`), 'open_plan opens one; new_plan starts one.'].join('\n')
    }
    case 'open_plan':
      return openPlan(args, host)
    case 'new_plan':
      return newPlan(args, host)
    case 'search_library': {
      const a: Args<'search_library'> = args
      return librarySaid(a.query, a.category)
    }
    case 'describe_item':
      return kindSaid((args as Args<'describe_item'>).type)
    case 'add_rooms':
      return addRooms(args)
    case 'edit_rooms':
      return editRooms(args)
    case 'place_items':
      return placeItems(args)
    case 'edit_items':
      return editItems(args)
    case 'remove':
      return remove(args)
    case 'design_rooms':
      return designRooms(args, host)
    case 'check_plan': {
      const floor = floorOf((args as Args<'check_plan'>).floor)
      const { problems, notes } = check(floor)
      return problems.length || notes.length ? [...listed('To put right', problems), ...listed('Worth a thought', notes)].join('\n') : 'Nothing’s wrong that can be worked out from the plan. Look at it too.'
    }
    case 'measure': {
      const a: Args<'measure'> = args
      const floor = floorOf(a.floor)
      return measured(editor().project, floor, a.room === undefined ? undefined : findRoom(floor, a.room))
    }
    case 'floors':
      return floors(args)
    case 'undo':
      return undo(args)
    case 'look': {
      const a: Args<'look'> = args
      const floor = floorOf(a.floor)
      if (a.room !== undefined) findRoom(floor, a.room)
      if (a.item !== undefined) findItem(floor, a.item)
      const picture = await host.look(a, floor)
      return { text: picture.says, picture }
    }
  }
}

export { Trouble }
