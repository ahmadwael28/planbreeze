import type { ReactNode } from 'react'
import { Box, Check, Copy, Focus, ListPlus, RotateCw, SlidersHorizontal, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useLayout } from '@/hooks/use-layout'
import { cn } from '@/lib/utils'
import { SYMBOL_MAP } from '@/model/symbols'
import type { Floor, Selection } from '@/model/types'
import { currentFloor, deleteSelection, draftFloor, duplicateSelection, isViewOnly, removeVertices, rotateSelection, useEditor } from '@/store/editor'
import { useUi } from '@/store/ui'
import { t } from '@/i18n'
import { viewIn3D, viewOf } from '@/utils/view3d'

function Action({ label, onClick, active, danger, children }: { label: string; onClick: () => void; active?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn('shrink-0', active && 'bg-primary/15 text-primary', danger && 'text-destructive hover:text-destructive')}
    >
      {children}
    </Button>
  )
}

/** What what's picked is called. */
export function selectionName(selection: Selection | null, floor: Floor): string {
  if (!selection) return ''
  if (selection.kind === 'multi') return t('{n} items', { n: selection.items.length })
  if (selection.kind === 'dimension') return t('Dimension line')
  if (selection.kind === 'view') return floor.views?.find((v) => v.id === selection.id)?.name ?? t('Saved view')
  if (selection.kind === 'room') return floor.rooms.find((r) => r.id === selection.id)?.name ?? t('Room')
  const sym = floor.symbols.find((s) => s.id === selection.id)
  const def = sym && SYMBOL_MAP.get(sym.type)
  return sym?.label || (def ? t(def.name) : '')
}

/** Whether the bar for what's picked is there: what else is along the bottom makes way for it. */
export function useSelectionBar(): boolean {
  const { touch, panel } = useLayout()
  const picked = useEditor((s) => !!s.selection)
  // While drawing by touch, the drawing tool's bar is there instead (see Canvas).
  const drawing = useEditor((s) => s.viewMode === '2d' && s.tool !== 'select')
  const open = useUi((s) => s.sidebarOpen)
  if (!picked || (touch && drawing)) return false
  // With a mouse and the panel beside the plan, the panel and keyboard do all this; over the plan, it shows it all already.
  return panel === 'docked' ? touch : !open
}

/**
 * What's picked and what can be done with it, along the bottom: what a keyboard and the panel do on a computer
 * (delete, duplicate, turn, pick more, let go), for touch screens and wherever the panel isn't beside the plan.
 */
export function SelectionBar() {
  const selection = useEditor((s) => s.selection)
  const floor = useEditor(currentFloor)
  const viewOnly = useEditor((s) => isViewOnly(s.project))
  const { panel, bottomBar } = useLayout()
  const open = useUi((s) => s.sidebarOpen)
  const multiPick = useUi((s) => s.multiPick)
  const setMultiPick = useUi((s) => s.setMultiPick)
  const is2d = useEditor((s) => s.viewMode === '2d')
  const shown = useSelectionBar()

  if (!selection || !shown) return null

  const done = () => {
    setMultiPick(false)
    useEditor.getState().select(null)
  }

  let title = selectionName(selection, floor)
  let corners: number[] = []
  let turnable = selection.kind === 'multi'
  if (selection.kind === 'room') {
    corners = selection.vertices ?? (selection.vertex !== undefined ? [selection.vertex] : [])
    if (corners.length === 1) title = `${title} · ${t('Corner {n}', { n: corners[0] + 1 })}`
    else if (corners.length > 1) title = `${title} · ${t('{n} corners', { n: corners.length })}`
    else if (selection.edge !== undefined) title = `${title} · ${t('Wall {n}', { n: selection.edge + 1 })}`
  } else if (selection.kind === 'symbol') {
    const sym = floor.symbols.find((s) => s.id === selection.id)
    turnable = !!sym && !sym.wall && !sym.room
  }

  const remove = () => {
    if (corners.length && selection.kind === 'room') {
      if (!removeVertices(selection.id, corners)) toast(t('A room needs at least three corners.'))
      return
    }
    setMultiPick(false)
    deleteSelection()
  }
  const turn = () => {
    if (selection.kind === 'multi') return rotateSelection(90)
    if (selection.kind !== 'symbol') return
    const id = selection.id
    useEditor.getState().commit((d) => {
      const s = draftFloor(d).symbols.find((x) => x.id === id)
      if (s && !s.wall) s.rotation = (s.rotation + 90) % 360
    })
  }
  const showPanel = () => {
    useUi.getState().setSidebarTab('properties')
    useUi.getState().setSidebarOpen(true)
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full min-w-0 items-center gap-0.5 rounded-2xl border bg-background/95 p-1 shadow-lg backdrop-blur">
        <div className="min-w-0 px-2.5">
          <div className="line-clamp-2 max-w-44 text-xs leading-tight font-medium md:line-clamp-1 md:text-sm">{title}</div>
          {multiPick && <div className="truncate text-xs text-primary">{t('Tap to add or take out')}</div>}
        </div>
        {viewOf(selection) &&
          (is2d ? (
            <Button variant="secondary" size="lg" className="shrink-0 text-primary" onClick={() => viewIn3D()} aria-label={t('View in 3D')}>
              <Box />
              3D
            </Button>
          ) : (
            <Action label={t('Go to {place}', { place: selectionName(selection, floor) })} onClick={() => viewIn3D()}>
              <Focus className="text-primary" />
            </Action>
          ))}
        {/* (On a phone, the plan's bar right under this has it.) */}
        {!(panel === 'docked' && open) && !(is2d && bottomBar) && (
          <Action label={t('Properties')} onClick={showPanel}>
            <SlidersHorizontal />
          </Action>
        )}
        {!viewOnly && (
          <>
            {selection.kind !== 'view' && (
              <Action label={selection.kind === 'room' ? t('Pick several corners or things') : t('Pick several')} active={multiPick} onClick={() => setMultiPick(!multiPick)}>
                <ListPlus />
              </Action>
            )}
            {turnable && (
              <Action label={t('Turn 90°')} onClick={turn}>
                <RotateCw />
              </Action>
            )}
            {!corners.length && selection.kind !== 'view' && (
              <Action label={t('Duplicate')} onClick={duplicateSelection}>
                <Copy />
              </Action>
            )}
            <Action label={corners.length > 1 ? t('Remove {n} corners', { n: corners.length }) : corners.length ? t('Remove corner {n}', { n: corners[0] + 1 }) : t('Delete')} onClick={remove} danger>
              <Trash2 />
            </Action>
          </>
        )}
        <Action label={t('Done')} onClick={done}>
          <Check />
        </Action>
      </div>
    </div>
  )
}
