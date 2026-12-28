import { t } from '@/i18n'
import { useEffect, useMemo, useRef } from 'react'
import { ArrowRight, PenLine, ScanLine } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { usePlanTheme } from '@/hooks/use-plan-theme'
import { bbox } from '@/model/geometry'
import { floorBounds, floorStats, newProject } from '@/model/project'
import { projectFromTemplate, TEMPLATES } from '@/model/templates'
import type { Template } from '@/model/templates'
import { formatArea } from '@/model/units'
import type { Floor } from '@/model/types'
import { cn } from '@/lib/utils'
import { useEditor } from '@/store/editor'
import { saveProject } from '@/store/storage'
import { useUi } from '@/store/ui'
import { useAgent } from '@/agent/link'
import { useLayout } from '@/hooks/use-layout'
import { AiAurora, AiDemo } from './AiLook'
import { offerTour } from './tour'
import { PlanLayers } from './PlanLayers'

function Thumbnail({ floor }: { floor: Floor }) {
  const theme = usePlanTheme()
  const b = bbox(floorBounds(floor))
  const m = 40
  return (
    <svg
      viewBox={`${b.minX - m} ${b.minY - m} ${b.maxX - b.minX + m * 2} ${b.maxY - b.minY + m * 2}`}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
    >
      <PlanLayers floor={floor} units="metric" theme={theme} scale={1} showLabels={false} />
    </svg>
  )
}

/** At a card's end. (In a span: a drawing is left to right, so its own end is always the right.) */
function Arrow({ className }: { className: string }) {
  return (
    <span className={cn('absolute end-5 top-5', className)}>
      <ArrowRight className="rtl-flip size-5" />
    </span>
  )
}

function openProjectNow(p: ReturnType<typeof newProject>) {
  void saveProject(p)
  useEditor.getState().loadProject(p)
}

export function StartDialog() {
  const isOpen = useUi((s) => s.startOpen)
  const openStart = useUi((s) => s.openStart)
  const openImport = useUi((s) => s.openImport)
  const units = useEditor((s) => s.project.units)
  // Once it's closed on a first visit, the tour is offered.
  const wasOpen = useRef(isOpen)
  useEffect(() => {
    if (wasOpen.current && !isOpen) offerTour()
    wasOpen.current = isOpen
  }, [isOpen])
  const previews = useMemo(
    () =>
      TEMPLATES.map((tpl) => {
        const floor = tpl.build()
        return { tpl, floor, area: floorStats(floor).interiorArea }
      }),
    [],
  )

  const pickTemplate = (t: Template) => {
    openProjectNow(projectFromTemplate(t))
    openStart(false)
  }
  const blank = () => {
    openProjectNow(newProject(t('My plan')))
    useEditor.getState().setTool('rect')
    openStart(false)
  }
  // (The agent's app is on a computer; and one that's connected is asked there.)
  const { touch } = useLayout()
  const agent = useAgent((s) => s.phase !== 'off')
  const withAgent = () => {
    useAgent.getState().openDialog(true)
    openStart(false)
  }
  const fromDrawing = () => {
    openStart(false)
    openImport('new')
  }

  return (
    <Dialog open={isOpen} onOpenChange={openStart}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-xl">{t('Start a new plan')}</DialogTitle>
          <DialogDescription>{t('Pick the quickest way in. You can change everything afterwards.')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            onClick={fromDrawing}
            className="group relative flex flex-col gap-3 overflow-hidden rounded-xl border-2 border-primary/40 bg-primary/5 p-5 text-start transition-colors hover:border-primary hover:bg-primary/10"
          >
            <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">
              <ScanLine className="size-5.5" />
            </span>
            <span>
              <span className="flex items-center gap-2 text-base font-semibold">
                {t('From a drawing or photo')}
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold tracking-wide text-primary-foreground uppercase">
                  {t('Fastest')}
                </span>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {t('Snap a hand sketch or an existing plan. Rooms are detected for you.')}
              </span>
            </span>
            <Arrow className="text-primary" />
          </button>
          <button
            onClick={blank}
            className="group relative flex flex-col gap-3 rounded-xl border p-5 text-start transition-colors hover:border-foreground/30 hover:bg-muted/50"
          >
            <span className="grid size-11 place-items-center rounded-xl bg-muted text-foreground">
              <PenLine className="size-5.5" />
            </span>
            <span>
              <span className="text-base font-semibold">{t('Draw it yourself')}</span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {t('Start empty and drag out rooms. Type sizes for exact walls.')}
              </span>
            </span>
            <Arrow className="text-muted-foreground" />
          </button>
        </div>

        {!touch && !agent && (
          <button
            onClick={withAgent}
            className="relative isolate flex items-center gap-5 overflow-hidden rounded-xl border border-[color-mix(in_oklch,var(--ai-violet)_35%,transparent)] py-3 ps-5 pe-12 text-start transition-colors hover:border-[var(--ai-violet)]"
          >
            <AiAurora />
            <span className="w-64 shrink-0 max-md:w-auto max-md:shrink">
              <span className="text-base font-semibold">{t('Ask Claude or another AI app')}</span>
              <span className="mt-1 block text-sm text-foreground/70">{t('Say what you want, and watch it drawn here in your plan.')}</span>
            </span>
            <AiDemo className="flex-1 max-md:hidden [&>svg]:h-16 [&>svg]:w-24" />
            <Arrow className="text-[var(--ai-violet)]" />
          </button>
        )}

        <div className="space-y-2.5">
          <h3 className="text-sm font-medium">{t('Or begin with a ready-made layout')}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {previews.map(({ tpl, floor, area }) => (
              <button
                key={tpl.id}
                onClick={() => pickTemplate(tpl)}
                className="flex flex-col overflow-hidden rounded-xl border text-start transition-colors hover:border-primary"
              >
                <div className="aspect-[4/3] bg-muted/40 p-2">
                  <Thumbnail floor={floor} />
                </div>
                <div className="border-t px-3 py-2">
                  <div className="text-sm font-medium">{t(tpl.name)}</div>
                  <div className="text-xs text-muted-foreground">
                    {t('{n} rooms', { n: floor.rooms.length })} · {formatArea(area, units)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
