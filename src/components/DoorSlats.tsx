import { t } from '@/i18n'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { canPanel, doorSlats, framedOver, panelOver, SLATS_BESIDE, slatSideNames, slatStyle } from '@/model/doors'
import type { SlatStyle } from '@/model/doors'
import { FINISHES } from '@/model/finishes'
import type { Floor, PlanSymbol, Units } from '@/model/types'
import { draftFloor, useEditor } from '@/store/editor'
import { Choice } from './Choice'
import { KeptColors } from './KeptColors'
import { LengthInput } from './LengthInput'

/** Change a door's slats (none: take them away), as one undo step. */
function setSlats(id: string, next: PlanSymbol['slats'] | ((s: NonNullable<PlanSymbol['slats']>) => void)) {
  useEditor.getState().commit((d) => {
    const s = draftFloor(d).symbols.find((x) => x.id === id)
    if (!s) return
    if (typeof next === 'function') {
      if (s.slats) next(s.slats)
    } else if (next) s.slats = next
    else delete s.slats
  })
}

/**
 * Choose how a door's slats go (none: take them away). Over it they're as wide as its frame to start with; beside it, as
 * far as they first go, or went before.
 */
function chooseStyle(id: string, v: SlatStyle | 'none', was?: PlanSymbol['slats']) {
  if (v === 'none') return setSlats(id, undefined)
  const next: NonNullable<PlanSymbol['slats']> = { ...was, width: v === 'over' ? 0 : was && slatStyle(was) !== 'over' ? was.width : SLATS_BESIDE }
  if (v === 'round') delete next.style
  else next.style = v
  setSlats(id, next)
}

/**
 * Wood slats round a door: none, or on the wall beside it (as far as chosen) and over it up to the ceiling, only over
 * it, only beside it, or over the whole wall; on one face of its wall or both, in a wood.
 */
export function DoorSlats({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const s = sym.slats
  const style = s ? slatStyle(s) : 'none'
  const names = slatSideNames(sym, floor)
  const color = s?.color ?? FINISHES.slats.colors[0].hex
  const ring = 'ring-2 ring-primary ring-offset-2 ring-offset-background'
  const sides = doorSlats(sym, floor)
  const plain = panelOver(sym)
  const stopped = sides.some((x) => x.stopped)
  const covered = sides.some((x) => x.covered)
  return (
    <>
      <Choice
        label={t('Slats')}
        value={style}
        onChange={(v) => chooseStyle(sym.id, v, s)}
        options={[
          { value: 'none', label: t('None') },
          { value: 'round', label: t('Round it'), title: t('Beside the door and over it') },
          { value: 'over', label: t('Over it'), title: t('Only over the door') },
          { value: 'beside', label: t('Either side'), title: t('Only beside the door') },
          { value: 'wall', label: t('Whole wall'), title: t('The whole wall, round the door and what else is in it') },
        ]}
      >
        <p className="text-xs text-muted-foreground">
          {style === 'round'
            ? t('Fluted wood on a dark backing, beside the door from the floor and over it, up to the ceiling.')
            : style === 'over'
              ? plain
                ? framedOver(sym)
                  ? t('A plain panel over the door in its own finish, inside its frame, which goes on up to the ceiling round it.')
                  : t('A plain panel over the door in its own finish, up to the ceiling.')
                : framedOver(sym)
                ? t('Wood slats over the door, inside its frame, which goes on up to the ceiling round them.')
                : t('Fluted wood on a dark backing over the door, from its frame up to the ceiling.')
              : style === 'beside'
                ? t('Fluted wood on a dark backing either side of the door, from the floor up to the ceiling.')
                : style === 'wall'
                  ? t('Fluted wood on a dark backing over the whole wall, from end to end and up to the ceiling, round the door and any window or niche in it.')
                  : t('Wood slats on the wall round the door, up to the ceiling.')}
          {stopped && ' ' + t('They stop at what’s next to it in the wall, where there’s no wall to fix them to.')}
          {covered && ' ' + t('Where another door in the wall has slats over the whole of it, those are this one’s too.')}
        </p>
      </Choice>
      {s && (
        <>
          {style !== 'wall' && (
            <div data-field className="grid grid-cols-[104px_1fr] items-center gap-2">
              <Label htmlFor={`${sym.id}-slats`} className="font-normal text-muted-foreground">
                {style === 'over' ? t('Past it') : t('Beside it')}
              </Label>
              <LengthInput
                id={`${sym.id}-slats`}
                value={s.width}
                units={units}
                min={style === 'over' ? 0 : 5}
                onChange={(v) => setSlats(sym.id, (x) => void (x.width = Math.min(400, v)))}
              />
            </div>
          )}
          <Choice
            label={t('Look')}
            value={plain ? 'plain' : !s.look || s.look === 'plain' ? 'acoustic' : s.look}
            onChange={(v) => setSlats(sym.id, (x) => void (v === 'acoustic' ? delete x.look : (x.look = v as 'battens' | 'fluted' | 'wide' | 'fine' | 'plain')))}
            options={[
              { value: 'acoustic', label: t('Acoustic'), title: t('3 cm slats on a dark felt backing') },
              { value: 'battens', label: t('Open battens'), title: t('4 cm battens on the wall, 3 cm apart, the wall showing between them') },
              { value: 'fluted', label: t('Fluted'), title: t('Half-round flutes side by side on a board') },
              { value: 'wide', label: t('Wide slats'), title: t('6 cm slats on a dark felt backing') },
              { value: 'fine', label: t('Fine slats'), title: t('1.6 cm slats, 1 cm apart, on a dark backing') },
              // Only over a wooden door, in its own finish.
              ...(style === 'over' && canPanel(sym) ? [{ value: 'plain', label: t('Plain panel'), title: t('No slats: one panel in the door’s own finish') }] : []),
            ]}
          >
            <p className="text-xs text-muted-foreground">
              {plain
                ? t('One flat panel like the door, a fine dark line round it. It takes the door’s finish, and moves with it.')
                : s.look === 'battens'
                ? t('Battens fixed to the wall with gaps between them, the wall’s own finish showing through.')
                : s.look === 'fluted'
                  ? t('Rounded flutes side by side, no gaps, on a board in the same wood.')
                  : s.look === 'wide'
                    ? t('Wide slats on a dark felt backing.')
                    : s.look === 'fine'
                      ? t('Fine slats close together on a dark backing.')
                    : t('Narrow slats on a dark felt backing, as acoustic panels are.')}
            </p>
          </Choice>
          <Choice
            label={plain ? t('Panel on') : t('Slats on')}
            value={s.side ?? 'home'}
            onChange={(v) => setSlats(sym.id, (x) => void (v === 'home' ? delete x.side : (x.side = v)))}
            options={[
              { value: 'home', label: names.home },
              { value: 'other', label: names.other },
              { value: 'both', label: t('Both sides') },
            ]}
          />
          {!plain && <div data-field className="grid grid-cols-[104px_1fr] items-start gap-2">
            <Label className="pt-1.5 font-normal text-muted-foreground">{t('Wood')}</Label>
            <div className="space-y-1.5 py-1">
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t('Wood')}>
                {FINISHES.slats.colors.map((c) => {
                  const on = c.hex.toLowerCase() === color.toLowerCase()
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      title={t(c.name)}
                      aria-label={t(c.name)}
                      onClick={() => setSlats(sym.id, (x) => void (c.hex === FINISHES.slats.colors[0].hex ? delete x.color : (x.color = c.hex)))}
                      className={cn('size-6 shrink-0 rounded-full border shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', on && ring)}
                      style={{ background: c.hex }}
                    />
                  )
                })}
              </div>
              <KeptColors current={color} keep={color} onPick={(hex) => setSlats(sym.id, (x) => void (x.color = hex))} />
            </div>
          </div>}
        </>
      )}
    </>
  )
}
