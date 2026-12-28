import { t } from '@/i18n'
import { useState } from 'react'
import { Bookmark, BookmarkPlus, Camera, ChevronLeft, ChevronRight, ChevronUp, Crosshair, MoreHorizontal, Pause, Pencil, Play, SwitchCamera, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useWhere } from '@/three/viewpoints'
import type { Viewpoint } from '@/three/viewpoints'

/**
 * From a viewpoint outside, a marker over each room and saved view, to go there. The viewer positions them every frame
 * (and hides the ones behind the camera) through the elements passed to `register`.
 */
export function ViewpointMarkers({
  points,
  onGo,
  register,
}: {
  points: Viewpoint[]
  onGo: (id: string) => void
  register: (id: string, el: HTMLElement | null) => void
}) {
  const at = useWhere((s) => s.id)
  if (points.find((p) => p.id === at)?.kind !== 'outside') return null
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {points.map((vp) =>
        vp.kind === 'outside' ? null : (
          <button
            key={vp.id}
            ref={(el) => {
              register(vp.id, el)
            }}
            onClick={() => onGo(vp.id)}
            aria-label={t('Go to {place}', { place: vp.label })}
            style={{ visibility: 'hidden' }}
            className="group pointer-events-auto absolute top-0 left-0 flex max-w-36 items-center gap-1.5 rounded-full border bg-background/90 py-1 ps-1 pe-2.5 text-foreground shadow-md backdrop-blur outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-110">
              {vp.kind === 'room' ? <Camera className="size-3.5" /> : <Bookmark className="size-3.5" />}
            </span>
            <span dir="auto" className="truncate text-xs font-medium">
              {vp.label}
            </span>
          </button>
        ),
      )}
    </div>
  )
}

export interface SavedViewActions {
  onSave: () => void
  onRename: (savedId: string, name: string) => void
  /** Store the camera's current position and angle in a saved view. */
  onUpdate: (savedId: string) => void
  onDelete: (savedId: string) => void
}

const heading = 'mb-1.5 text-xs font-medium text-muted-foreground'

/**
 * Where the camera is, and everywhere else it can go: a small bar that's always the same size and in the same place, so
 * its arrows can be tapped again and again. Its name opens the list of rooms, saved views and sides of the home.
 */
export function ViewpointBar({
  points,
  playing,
  onGo,
  onStep,
  onAngle,
  onTogglePlay,
  saved: actions,
  className,
}: {
  points: Viewpoint[]
  playing: boolean
  onGo: (id: string) => void
  onStep: (dir: 1 | -1) => void
  /** See the room from elsewhere in it. */
  onAngle: () => void
  onTogglePlay: () => void
  saved: SavedViewActions
  className?: string
}) {
  const rooms = points.filter((p) => p.kind === 'room')
  const saved = points.filter((p) => p.kind === 'saved')
  const outside = points.filter((p) => p.kind === 'outside')
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState<Viewpoint | null>(null)
  const at = useWhere((s) => s.id)
  const inRoom = useWhere((s) => !!s.room)
  const here = points.find((p) => p.id === at)
  const go = (id: string) => {
    setOpen(false)
    onGo(id)
  }

  const tip = (label: string, button: React.ReactElement) => (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
  const round = 'shrink-0 rounded-full'

  return (
    <div role="toolbar" aria-label={t('Viewpoints')} data-tour="viewpoints" className={cn('flex items-center rounded-full border bg-background/95 p-1 shadow-lg backdrop-blur', className)}>
      {tip(
        t('Previous (Page Up)'),
        <Button variant="ghost" size="icon" className={round} onClick={() => onStep(-1)} aria-label={t('Previous viewpoint')}>
          <ChevronLeft className="rtl-flip" />
        </Button>,
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" className="w-[calc(100vw-12.5rem)] max-w-44 gap-1.5 rounded-full px-2" data-sheet={t('Viewpoints')} aria-label={here ? t('Viewpoints: {place}', { place: here.label }) : t('Viewpoints')}>
            {here?.kind === 'saved' ? <Bookmark className="text-primary" /> : <Camera className="text-primary" />}
            <span dir="auto" className="min-w-0 truncate">
              {!here ? t('Viewpoints') : here.kind === 'outside' ? `${t('Outside')} ${here.arrow}` : here.label}
            </span>
            <ChevronUp className={cn('text-muted-foreground transition-transform', open && 'rotate-180')} />
          </Button>
        </PopoverTrigger>
        <PopoverContent side="top" align="center" sideOffset={10} collisionPadding={12} className="flex max-h-[min(30rem,60dvh)] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-0 p-0">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {rooms.length > 0 && (
              <div className="grid grid-cols-2 gap-1">
                {rooms.map((vp) => (
                  <Button key={vp.id} variant={vp.id === at ? 'default' : 'secondary'} className="min-w-0 justify-start px-2.5" aria-pressed={vp.id === at} onClick={() => go(vp.id)}>
                    <span dir="auto" className="truncate">
                      {vp.label}
                    </span>
                  </Button>
                ))}
              </div>
            )}
            {outside.length > 0 && (
              <div>
                <div className={heading}>{t('Outside')}</div>
                {/* (The corners of the plan they're at: the same way round in Arabic.) */}
                <div dir="ltr" className="grid grid-cols-4 gap-1">
                  {outside.map((vp) => (
                    <Button key={vp.id} variant={vp.id === at ? 'default' : 'secondary'} className="text-lg" aria-pressed={vp.id === at} aria-label={vp.label} title={vp.label} onClick={() => go(vp.id)}>
                      {vp.arrow}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {saved.length > 0 && (
              <div>
                <div className={heading}>{t('Saved views')}</div>
                {saved.map((vp) => (
                  <div key={vp.id} className="flex items-center gap-1">
                    <Button variant={vp.id === at ? 'default' : 'ghost'} className="min-w-0 flex-1 justify-start px-2.5" aria-pressed={vp.id === at} onClick={() => go(vp.id)}>
                      <Bookmark />
                      <span dir="auto" className="truncate">
                        {vp.label}
                      </span>
                    </Button>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t('Options for {name}', { name: vp.label })}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent side="top" align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setOpen(false)
                            setRenaming(vp)
                          }}
                        >
                          <Pencil /> {t('Rename…')}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => actions.onUpdate(vp.of!)}>
                          <Crosshair /> {t('Keep the current angle')}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(vp.of!)}>
                          <Trash2 /> {t('Delete')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex gap-1 border-t p-2">
            <Button
              variant="ghost"
              className="min-w-0 flex-1 px-2"
              onClick={() => {
                setOpen(false)
                actions.onSave()
              }}
            >
              <BookmarkPlus /> <span className="truncate">{t('Save this view')}</span>
            </Button>
            <Button
              variant="ghost"
              className="min-w-0 flex-1 px-2"
              onClick={() => {
                setOpen(false)
                onTogglePlay()
              }}
            >
              {playing ? <Pause /> : <Play />} <span className="truncate">{playing ? t('Pause the tour') : t('Play a tour')}</span>
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {tip(
        t('Next (Page Down)'),
        <Button variant="ghost" size="icon" className={round} onClick={() => onStep(1)} aria-label={t('Next viewpoint')}>
          <ChevronRight className="rtl-flip" />
        </Button>,
      )}
      <div className="mx-0.5 h-5 w-px shrink-0 bg-border" />
      {playing
        ? tip(
            t('Pause the tour'),
            <Button size="icon" className={round} onClick={onTogglePlay} aria-label={t('Pause the tour')}>
              <Pause />
            </Button>,
          )
        : tip(
            t('See this room from another angle'),
            <Button variant="ghost" size="icon" className={round} onClick={onAngle} disabled={!inRoom} aria-label={t('See this room from another angle')}>
              <SwitchCamera />
            </Button>,
          )}
      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('Rename view')}</DialogTitle>
          </DialogHeader>
          {renaming && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
                if (name) actions.onRename(renaming.of!, name)
                setRenaming(null)
              }}
            >
              <Input name="name" defaultValue={renaming.label} aria-label={t('View name')} autoFocus onFocus={(e) => e.currentTarget.select()} />
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                  {t('Cancel')}
                </Button>
                <Button type="submit">{t('Save')}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
