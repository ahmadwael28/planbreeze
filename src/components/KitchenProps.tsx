import { CookingPot, PanelLeft, Refrigerator, Waves } from 'lucide-react'
import { t } from '@/i18n'
import { Switch } from '@/components/ui/switch'
import { choosePullOut } from '@/model/choices'
import { bowlsOf, dispenserFits, DISPENSER_FROM, FIVE_BURNERS_FROM, frontsFit, gasHob, pullOutBuilt, TWO_BOWLS_FROM, twoBowlsFit } from '@/model/kitchen'
import { sizeRule } from '@/model/sizes'
import type { PlanSymbol, Units } from '@/model/types'
import { formatLength, formatSmall } from '@/model/units'
import { inText } from './BathProps'
import { Choice } from './Choice'
import { Panel } from './Inspector'
import { updateSymbol } from './LightingProps'

const Hint = ({ children }: { children: string }) => <p className="text-xs text-muted-foreground">{children}</p>

/** A sink's bowls: one, or two where there's room for them. */
function Bowls({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const bowls = bowlsOf(sym)
  const two = bowls.length > 1
  return (
    <Panel id="sink-bowls" icon={Waves} title={t('Bowls')} summary={two ? t('Two bowls') : t('One bowl')} open>
      <Choice
        label={t('Bowls')}
        value={two ? 'two' : 'one'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'two' ? (s.bowls = 2) : delete s.bowls))}
        options={[
          { value: 'one', label: t('One') },
          { value: 'two', label: t('Two'), disabled: !twoBowlsFit(sym.width) },
        ]}
      >
        <Hint>
          {two
            ? t('Two bowls the same, {size} wide each, under one opening in the worktop, with one tap.', { size: inText(formatSmall(bowls[0].width, units)) })
            : twoBowlsFit(sym.width)
              ? t('Or two side by side, with one tap between them.')
              : t('Two bowls need a sink {size} wide or more.', { size: inText(formatSmall(TWO_BOWLS_FROM, units)) })}
        </Hint>
      </Choice>
    </Panel>
  )
}

/** A stove's hob, and what's under it. */
function HobAndOven({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const gas = sym.hob === 'gas'
  const drawers = sym.underHob === 'drawers'
  const n = gasHob(sym.width, sym.depth, drawers).burners.length
  return (
    <Panel
      id="stove"
      icon={CookingPot}
      title={t('Hob and oven')}
      summary={[gas ? t('Gas, {n} burners', { n }) : t('Electric'), drawers ? t('Drawers') : t('Oven')].join(' · ')}
      open
    >
      <Choice
        label={t('Hob')}
        value={gas ? 'gas' : 'electric'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'gas' ? (s.hob = 'gas') : delete s.hob))}
        options={[
          { value: 'electric', label: t('Electric') },
          { value: 'gas', label: t('Gas') },
        ]}
      >
        <Hint>{gas ? t('{n} burners: a gas hob has four, and five from {size} wide.', { n, size: inText(formatLength(FIVE_BURNERS_FROM, units)) }) : t('A sheet of black glass, its controls on it.')}</Hint>
      </Choice>
      <Choice
        label={t('Under the hob')}
        value={drawers ? 'drawers' : 'oven'}
        onChange={(v) => updateSymbol(sym.id, (s) => void (v === 'drawers' ? (s.underHob = 'drawers') : delete s.underHob))}
        options={[
          { value: 'oven', label: t('Oven') },
          { value: 'drawers', label: t('Drawers') },
        ]}
      >
        {drawers && <Hint>{t('For a kitchen with its oven in a tower of its own.')}</Hint>}
      </Choice>
    </Panel>
  )
}

/** A water and ice dispenser in a fridge's door. */
function Dispenser({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const fits = dispenserFits(sym.height)
  const on = fits && !!sym.dispenser
  return (
    <Panel id="fridge-door" icon={Refrigerator} title={t('Door')} summary={on ? t('Water and ice dispenser') : t('Plain')} open>
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>{t('Water and ice dispenser')}</span>
        <Switch size="sm" checked={on} disabled={!fits} onCheckedChange={(v) => updateSymbol(sym.id, (s) => void (v ? (s.dispenser = true) : delete s.dispenser))} />
      </label>
      {!fits && <Hint>{t('It needs a fridge {size} high or more.', { size: inText(formatLength(DISPENSER_FROM, units)) })}</Hint>}
    </Panel>
  )
}

/** A base unit's front: cupboards, or a narrow one that pulls out. */
function Front({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const pull = !!sym.pullOut
  const fits = frontsFit(sym.width)
  const range = sizeRule({ type: 'counter', pullOut: true }, 'width')!
  const n = pullOutBuilt(sym.width, sym.depth, sym.height).shelves.length
  const size = { min: inText(formatLength(range.min, units)), max: inText(formatLength(range.max, units)) }
  return (
    <Panel id="counter-front" icon={PanelLeft} title={t('Front')} summary={pull ? t('Pull-out, {n} shelves', { n }) : t('Cupboards')} open>
      <Choice
        label={t('Front')}
        value={pull ? 'pull' : 'cupboards'}
        onChange={(v) => updateSymbol(sym.id, (s) => choosePullOut(s, v === 'pull'))}
        options={[
          { value: 'cupboards', label: t('Cupboards'), disabled: pull && !fits.cupboards },
          { value: 'pull', label: t('Pull-out'), disabled: !pull && !fits.pullOut },
        ]}
      >
        <Hint>
          {pull
            ? t('One tall front with wire shelves behind it, {min} to {max} wide. In 3D, click it to pull it out or push it in.', size)
            : fits.pullOut
              ? t('Or one tall front that pulls out, with wire shelves behind it for bottles and spices.')
              : t('A pull-out is {min} to {max} wide: make this one narrower, or add one from the library.', size)}
        </Hint>
        {pull && !fits.cupboards && <Hint>{t('Cupboards start at {size} wide.', { size: inText(formatLength(sizeRule('counter', 'width')!.min, units)) })}</Hint>}
      </Choice>
    </Panel>
  )
}

/** What can be chosen about a kitchen's sink, stove, fridge or base unit, in a panel of its own; nothing for anything else. */
export function KitchenPanel(props: { sym: PlanSymbol; units: Units }) {
  switch (props.sym.type) {
    case 'kitchen-sink':
      return <Bowls {...props} />
    case 'stove':
      return <HobAndOven {...props} />
    case 'fridge':
      return <Dispenser {...props} />
    case 'counter':
      return <Front {...props} />
  }
  return null
}
