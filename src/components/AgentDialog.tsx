import { useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Copy, CopyPlus, Download, FileText, Files, Undo2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { t } from '@/i18n'
import { agentName, allow, ask, stopAgent, useAgent } from '@/agent/link'
import type { Scope } from '@/agent/link'
import { CONNECTOR, HOME, readInvite } from '@/agent/protocol'
import type { Invite } from '@/agent/protocol'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { isViewOnly, useEditor } from '@/store/editor'
import { AiAurora, AiButton, AiDemo, AiMark, AiOrb, useWorking } from './AiLook'

/** Where the connector's downloads are: beside the app (see mcp/build.mjs). */
const file = (name: string) => new URL(`mcp/${name}`, new URL(import.meta.env.BASE_URL, window.location.href)).href
/** Where the app is now: if not where it usually is, the connector has to be told. */
const here = () => new URL(import.meta.env.BASE_URL, window.location.origin + window.location.pathname).href

const SCOPES: { id: Scope; icon: LucideIcon; name: string; hint: string }[] = [
  { id: 'plan', icon: FileText, name: 'This plan', hint: 'It works in the plan you have open, and in new ones it starts.' },
  { id: 'copy', icon: CopyPlus, name: 'A copy of this plan', hint: 'It works in a copy; yours stays as it is.' },
  { id: 'all', icon: Files, name: 'All my plans', hint: 'It can also see the list of your plans, and open them.' },
]

/** AI agents: connecting one, saying yes to one that asks, and stopping it. */
export function AgentDialog() {
  const { open, openDialog, phase, invite } = useAgent()
  return (
    <Dialog open={open} onOpenChange={openDialog}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {invite ? <Asking key={invite.key} invite={invite} /> : phase === 'on' ? <Connected /> : phase === 'connecting' ? <Connecting /> : <Setup />}
      </DialogContent>
    </Dialog>
  )
}

/** The top of the dialog, on the AI's colors; `icon`: with an agent's ball beside it. */
function Top({ icon, children }: { icon?: boolean; children: ReactNode }) {
  return (
    <div className="relative isolate -m-4 mb-0 flex items-start gap-3.5 overflow-hidden rounded-t-xl p-4 pe-12">
      <AiAurora className="ai-fades" />
      {icon && <AiOrb className="mt-0.5 size-11" />}
      <DialogHeader className="min-w-0 flex-1">{children}</DialogHeader>
    </div>
  )
}

/** One's asking to come in. */
function Asking({ invite }: { invite: Invite }) {
  const project = useEditor((s) => s.project)
  const viewOnly = isViewOnly(project)
  const [scope, setScope] = useState<Scope>(viewOnly ? 'copy' : 'plan')
  const agent = invite.name ?? t('An AI agent')
  return (
    <>
      <Top icon>
        <DialogTitle>{t('Let {agent} design here?', { agent })}</DialogTitle>
        <DialogDescription className="text-foreground/75">
          {t('An app on this computer is asking to see and change your plans in this tab. Only allow it if you’ve just asked it to. What it reads (the plan, and pictures of it) goes to the AI it uses.')}
        </DialogDescription>
      </Top>
      <div role="radiogroup" aria-label={t('What it may work on')} className="space-y-2">
        {SCOPES.map(({ id, icon: Icon, name, hint }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={scope === id}
            onClick={() => setScope(id)}
            className={cn('flex w-full items-center gap-3 rounded-lg border p-3 text-start transition-colors hover:bg-muted/60', scope === id && 'border-primary bg-primary/5 hover:bg-primary/5')}
          >
            <Icon className={cn('size-5 shrink-0 text-muted-foreground', scope === id && 'text-primary')} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {t(name)}
                {id !== 'all' && <span className="font-normal text-muted-foreground"> · {project.name}</span>}
              </span>
              <span className="block text-xs text-muted-foreground">{id === 'plan' && viewOnly ? t('It’s shared with you to view, so it can only look.') : t(hint)}</span>
            </span>
            <Check className={cn('size-4 shrink-0 text-primary', scope !== id && 'invisible')} />
          </button>
        ))}
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Undo2 className="rtl-flip size-4 shrink-0" /> {t('You see each change as it’s made, and can undo it. It can’t delete plans.')}
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={() => useAgent.getState().openDialog(false)}>
          {t('Don’t allow')}
        </Button>
        <Button onClick={() => void allow(invite, scope)}>{t('Allow')}</Button>
      </DialogFooter>
    </>
  )
}

function Connecting() {
  return (
    <>
      <Top>
        <DialogTitle>{t('Connecting…')}</DialogTitle>
        <DialogDescription className="text-foreground/75">{t('If your browser asks whether Planbreeze may reach other apps on this device, allow it: that’s how the agent’s app is reached.')}</DialogDescription>
      </Top>
      <div className="flex justify-center py-5">
        <AiOrb className="size-16" />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={stopAgent}>
          {t('Cancel')}
        </Button>
      </DialogFooter>
    </>
  )
}

function Connected() {
  const scope = useAgent((s) => s.scope)
  const doing = useAgent((s) => s.doing)
  // (Said again as its name comes.)
  useAgent((s) => s.agent)
  return (
    <>
      <Top icon>
        <DialogTitle>{t('{agent} is connected', { agent: agentName() })}</DialogTitle>
        <DialogDescription className="text-foreground/75">
          {scope === 'all'
            ? t('It can see and change all your plans. Ask it for what you want in its own app, and watch it work here.')
            : t('It can see and change the plan it was let into, and new ones it starts. Ask it for what you want in its own app, and watch it work here.')}
        </DialogDescription>
      </Top>
      <p className="text-sm text-muted-foreground">{doing ? t('Now: {what}', { what: t(doing) }) : t('Waiting for what you ask it.')}</p>
      <DialogFooter>
        <Button variant="destructive" onClick={stopAgent}>
          {t('Disconnect')}
        </Button>
      </DialogFooter>
    </>
  )
}

// ---------------------------------------------------------------------------
// Setting one up

function CodeLine({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      toast(t('Couldn’t copy it: select it and copy it yourself.'))
    }
  }
  return (
    <div className="relative">
      <pre dir="ltr" className="max-h-64 overflow-auto rounded-lg border bg-muted/60 p-3 pe-11 text-left font-mono text-xs break-all whitespace-pre-wrap select-all">
        {text}
      </pre>
      <Button variant="ghost" size="icon" className="absolute top-1.5 right-1.5 size-8" onClick={() => void copy()} aria-label={label}>
        {copied ? <Check className="text-primary" /> : <Copy />}
      </Button>
    </div>
  )
}

function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-2.5 ps-5 text-sm marker:text-muted-foreground">{children}</ol>
}

function DownloadButton({ name, children }: { name: string; children: ReactNode }) {
  return (
    <AiButton filled className="h-11 w-full text-[15px]" href={file(name)} download={name}>
      <Download /> {children} <span className="text-xs font-normal opacity-80" dir="ltr">{name}</span>
    </AiButton>
  )
}

const windows = () => /Windows/i.test(navigator.userAgent)

function Setup() {
  const { problem, retry } = useAgent()
  const [code, setCode] = useState('')
  const elsewhere = here() === HOME ? undefined : here()
  // (On Windows, npx is a script: it's run through cmd.)
  // The version's in the address, as npx keeps what it once fetched from the same one.
  const command = [...(windows() ? ['cmd', '/c'] : []), 'npx', '-y', `${file('planbreeze-mcp.tgz')}?v=${CONNECTOR}`]
  // (The dashes in quotes, as PowerShell keeps bare ones to itself.)
  const claude = `claude mcp add --scope user planbreeze${elsewhere ? ` --env PLANBREEZE_URL=${elsewhere}` : ''} "--" ${command.map((c) => (c.includes('?') ? `"${c}"` : c)).join(' ')}`
  // (Its arguments on one line, to be read at a glance.)
  const config = JSON.stringify({ mcpServers: { planbreeze: { command: command[0], args: command.slice(1), ...(elsewhere && { env: { PLANBREEZE_URL: elsewhere } }) } } }, null, 2).replace(
    /\[[^\]]*\]/,
    JSON.stringify(command.slice(1)).replaceAll('","', '", "'),
  )
  const byHand = () => {
    const invite = readInvite(code)
    if (invite) ask(invite)
    else toast(t('That isn’t a connection code. The agent gives it when it can’t open Planbreeze itself.'))
  }
  return (
    <>
      <Top>
        <DialogTitle className="text-lg">{t('Design with an AI agent')}</DialogTitle>
        <DialogDescription className="text-foreground/75">
          {t('Claude and other AI apps on this computer can draw rooms, furnish them, choose finishes and lights, check the plan and look at it in 3D, here in the plan you have open.')}
        </DialogDescription>
        <AiDemo className="mt-2" />
      </Top>
      {problem && (
        <div className="space-y-2 rounded-md bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
          <p>{problem}</p>
          {retry && (
            <Button size="sm" variant="outline" className="text-foreground" onClick={retry}>
              {t('Try again')}
            </Button>
          )}
        </div>
      )}
      <Tabs defaultValue="desktop">
        <TabsList className="w-full">
          <TabsTrigger value="desktop">Claude Desktop</TabsTrigger>
          <TabsTrigger value="code">Claude Code</TabsTrigger>
          <TabsTrigger value="other">{t('Other apps')}</TabsTrigger>
        </TabsList>
        <TabsContent value="desktop" className="space-y-3 pt-2">
          <Steps>
            <li>
              <span className="mb-2 block">{t('Download the Planbreeze extension.')}</span>
              <DownloadButton name="planbreeze.mcpb">{t('Download for Claude Desktop')}</DownloadButton>
            </li>
            <li>{t('Open it with Claude Desktop (double-click it), and press Install. Or in Claude: Settings, Extensions, Advanced settings, Install Extension.')}</li>
            <li>{t('Ask Claude for what you want: “Design a two-bedroom flat in Planbreeze, 90 m²”.')}</li>
          </Steps>
          {elsewhere && (
            <p className="text-xs text-muted-foreground">
              {t('In the extension’s settings, set Planbreeze’s address to {url}', { url: `\u2066${elsewhere}\u2069` })}
            </p>
          )}
        </TabsContent>
        <TabsContent value="code" className="space-y-3 pt-2">
          <Steps>
            <li>
              <span className="mb-2 block">{t('Run this in a terminal:')}</span>
              <CodeLine text={claude} label={t('Copy the command')} />
            </li>
            <li>{t('Start Claude Code, and ask for what you want.')}</li>
          </Steps>
        </TabsContent>
        <TabsContent value="other" className="space-y-3 pt-2">
          <p className="text-sm">{t('Any app that uses MCP servers (Cursor, VS Code, Windsurf…): add this to its MCP settings. It needs Node.js 20 or newer.')}</p>
          <CodeLine text={config} label={t('Copy the settings')} />
          <p className="text-xs text-muted-foreground">
            {t('Or download it as one file, and run it with Node:')}{' '}
            <a className="font-medium text-foreground underline underline-offset-2" href={file('planbreeze-mcp.mjs')} download="planbreeze-mcp.mjs" dir="ltr">
              planbreeze-mcp.mjs
            </a>
          </p>
        </TabsContent>
      </Tabs>
      <p className="text-xs text-muted-foreground">
        {t('When the agent first needs it, Planbreeze opens and asks you what it may work on. Nothing is shared before that.')}
      </p>
      <Collapsible>
        <CollapsibleTrigger className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground">{t('Have a connection code?')}</CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              byHand()
            }}
          >
            <Input dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="47811.…" aria-label={t('Connection code')} className="h-9 flex-1 font-mono" autoComplete="off" spellCheck={false} />
            <Button type="submit" variant="outline" disabled={!code.trim()}>
              {t('Connect')}
            </Button>
          </form>
        </CollapsibleContent>
      </Collapsible>
    </>
  )
}

/** In the top bar while one's connected: which, and that it's working. */
export function AgentStatus({ compact }: { compact: boolean }) {
  const phase = useAgent((s) => s.phase)
  const doing = useAgent((s) => s.doing)
  const agent = useAgent((s) => s.agent)
  const working = useWorking() || phase === 'connecting'
  if (phase === 'off') return null
  const name = agent ?? t('AI agent')
  const says = phase === 'connecting' ? t('Connecting…') : doing ? `${name}: ${t(doing)}` : t('{agent} is connected', { agent: name })
  return (
    <AiButton still={!working} onClick={() => useAgent.getState().openDialog(true)} aria-label={says} title={says} className={cn('mx-1 h-8', !compact && 'max-w-48')}>
      <AiMark />
      {!compact && <span className="truncate max-lg:hidden">{doing ? t(doing) : name}</span>}
    </AiButton>
  )
}
