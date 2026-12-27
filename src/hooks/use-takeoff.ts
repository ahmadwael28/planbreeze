import { useMemo } from 'react'
import { t } from '@/i18n'
import { FINISHES, finishOf, GLOSS } from '@/model/finishes'
import { SKIRTING_WHITE, SKIRTING_WOODS } from '@/model/skirting'
import type { SkirtingLook } from '@/model/skirting'
import { SHELF_STONE, takeoff } from '@/model/takeoff'
import { FACES, stuffOf, STUFF_KINDS } from '@/model/joinery'
import { WORKTOPS } from '@/model/symbols'
import type { TakeoffPart, TakeoffPlace } from '@/model/takeoff'
import type { FaceLook, ProjectImage, Stuff, Surface } from '@/model/types'
import { useEditor, useFloor } from '@/store/editor'

/**
 * The takeoff of the floor being looked at (see model/takeoff), with the floors round it (stairs through it), worked
 * out again only when they change.
 */
export function useTakeoff(): TakeoffPart[] {
  const floor = useFloor()
  const floors = useEditor((s) => s.project.floors)
  const at = floors.indexOf(floor)
  const below = at > 0 ? floors[at - 1] : undefined
  const above = at >= 0 && at < floors.length - 1
  return useMemo(() => takeoff(floor, below, above), [floor, below, above])
}

/** What a finish is called, and which one (its color or photo, its size, its design). */
export function finishLabel(surface: Surface | undefined, place: TakeoffPlace, images?: ProjectImage[]) {
  if (!surface) return { name: t('No finish chosen'), detail: '' }
  const f = finishOf(surface, place === 'floor' ? 'floor' : 'wall')
  const kind = f.def.kind
  const photo = surface.image && images?.find((i) => i.id === surface.image)
  const color = f.def.colors.find((c) => c.hex.toLowerCase() === f.color.toLowerCase())?.name
  const what = photo ? photo.name : place === 'ceiling' ? t('Ceiling white') : color ? t(color) : t('Custom color')
  const size = f.size && (kind === 'tile' || kind === 'plank') ? ` · ${f.size[0]}×${f.size[1]}` : ''
  const gloss = f.gloss ? ` · ${t(GLOSS[f.gloss].name)}` : ''
  return { name: t(f.def.name), detail: `${what}${size}${gloss}${f.design && !photo ? ` · ${t(f.design.name)}` : ''}` }
}

/** What skirting's made of, and which. */
export function skirtingName(look: SkirtingLook, images?: ProjectImage[]) {
  if (look.surface) {
    const f = finishLabel(look.surface, 'floor', images)
    return `${f.name} · ${f.detail}`
  }
  if (look.stone) return t(look.stone.name)
  if (look.metal) return t(look.metal.name)
  const known = [{ name: 'White', hex: SKIRTING_WHITE }, ...(look.of === 'wood' ? SKIRTING_WOODS : FINISHES.paint.colors)].find((c) => c.hex.toLowerCase() === look.color?.toLowerCase())
  return `${look.of === 'wood' ? t('Wood') : t('Painted')} · ${t(known?.name ?? 'Custom color')}`
}

/** What panelling is called: its look (none: its boards), and what it's made of. */
export function panelName(look: FaceLook | undefined, stuff: Stuff) {
  const s = stuffOf(stuff)
  return { name: look ? t(FACES[look].name) : t('Ledges and top boards'), detail: `${t(STUFF_KINDS[s.kind].name)} · ${t(s.name)}` }
}

/** What a stone's called (a worktop's, or the light stone shelves are made of). */
export const stoneName = (id?: string) => (id === SHELF_STONE ? t('Light stone (shelves)') : t(WORKTOPS.find((w) => w.id === id)?.name ?? 'Stone'))
