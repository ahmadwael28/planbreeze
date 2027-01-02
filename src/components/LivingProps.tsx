import { t } from '@/i18n'
import { FRONT_LOOKS, HANDLES, stuff } from '@/model/joinery'
import { finishLiving, LIVING_BODY, livingOf, livingTops, livingUsual, notItsOwn, woodsHere } from '@/model/living'
import { hasGlass } from '@/model/symbols'
import type { Floor, Joinery, PlanSymbol, Stuff, Units } from '@/model/types'
import { changeItem, FacePicker, Group, HandlePicker, StuffPicker } from './JoineryProps'

/** What a TV unit, a TV table, a display cabinet or a sideboard is made of, how its doors look and how they open. */

const set = (s: PlanSymbol, change: Joinery) => finishLiving(s, { ...s.joinery, ...change })

/** What it's made of: its body, and the rest like it unless they're given their own. */
export function LivingLook({ sym, floor, units }: { sym: PlanSymbol; floor: Floor; units: Units }) {
  const j = sym.joinery
  const usual = livingUsual(sym)
  const here = woodsHere(floor)
  /** What a part's in with nothing of its own, and the woods the doors and the kitchen are in. */
  const also = (value: Stuff, likeBody = !!j?.body) => [notItsOwn(value, likeBody), ...here]
  const glassOnly = sym.type === 'sideboard' && hasGlass(sym)
  const frames = livingOf(sym).framed ? (j?.front?.stuff ?? usual.front) : stuff('metal', 'black')
  return (
    <>
      <StuffPicker id={sym.id} label={t('Body')} value={j?.body ?? usual.body} also={also(usual.body, false)} kinds={LIVING_BODY} set={(s, body) => set(s, { body })} />
      <p className="text-xs text-muted-foreground">{t('Its doors and its top are the same, unless they’re given their own.')}</p>
      {glassOnly ? (
        <StuffPicker id={sym.id} label={t('Door frames')} value={frames} also={j?.body ? also(usual.front) : here} kinds={['wood', 'paint', 'metal']} set={(s, v) => set(s, { front: { look: 'panels', ...s.joinery?.front, stuff: v } })} />
      ) : (
        <Group title={t('Fronts')}>
          <FacePicker id={sym.id} face={{ look: 'panels', ...j?.front }} usual={usual.front} also={also(usual.front)} looks={FRONT_LOOKS} units={units} set={(s, front) => set(s, { front })} />
        </Group>
      )}
      <HandlePicker sym={sym} usual={usual.handle ?? ''} plain={(j?.handle ?? usual.handle) === 'knob' && !glassOnly ? '#b08d57' : '#e4e4e7'} set={set} />
      <StuffPicker id={sym.id} label={t('Top')} value={j?.top ?? usual.top} also={also(usual.top)} kinds={livingTops(sym.type)} set={(s, top) => set(s, { top })} />
      {j && (
        <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => changeItem(sym.id, (s) => void delete s.joinery)}>
          {t('All of it as usual')}
        </button>
      )}
    </>
  )
}

/** Its materials, each said once; its fronts' look and its handles, where they're chosen. */
export function livingLookSummary(sym: PlanSymbol) {
  const j = sym.joinery
  if (!j) return t('Usual')
  const { body, front, top, metal } = livingOf(sym)
  const usual = livingUsual(sym)
  const named = (own: Stuff | undefined, name: string, was: Stuff) => t(own || was === j.body ? name : 'Usual')
  const handled = (j.handle ?? usual.handle) !== 'none'
  const made = [j.body ? t(body.name) : t('Usual'), named(j.front?.stuff, front.stuff.name, usual.front), named(j.top, top.name, usual.top)]
  return [...new Set(made), front.look !== 'panels' && t(front.def.name), j.handle && t(HANDLES[j.handle].name), handled && metal && t(metal.name)].filter(Boolean).join(' · ')
}
