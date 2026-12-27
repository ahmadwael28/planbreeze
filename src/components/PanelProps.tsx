import { useMemo } from 'react'
import { BedDouble, LayoutPanelTop, MoveHorizontal, MoveVertical } from 'lucide-react'
import { t } from '@/i18n'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { faceOf, OAK, relook, stuff, TAUPE } from '@/model/joinery'
import { clearWall, HEADS, LAYOUTS, lookOf, panelBuilt, PANEL_LOOKS, panelLights, panelOf, stoppedBy, wearLook } from '@/model/panelling'
import { keepBack } from '@/model/project'
import type { Face, Floor, PanelHead, PanelLight, Panelling, PlanSymbol, Units } from '@/model/types'
import { formatLength } from '@/model/units'
import { Choice } from './Choice'
import { Panel } from './Inspector'
import { changeItem, FacePicker, Group, Looks, Row, StuffPicker } from './JoineryProps'
import { LengthInput } from './LengthInput'
import { PanelPicture } from './PanelPicture'
import { sample } from './sample'

type Layout = NonNullable<Panelling['layout']> | 'flat'

const change = (sym: PlanSymbol, recipe: (p: Panelling, s: PlanSymbol) => void) => changeItem(sym.id, (s) => recipe((s.panel ??= {}), s))

/** Under a panelling's size: up to the ceiling or not, over the whole wall, and what it stops at. */
export function PanelSize({ sym, floor }: { sym: PlanSymbol; floor: Floor }) {
  const low = sym.panel?.layout === 'low'
  const clear = clearWall(sym, floor)
  const whole = !!clear && Math.abs(clear.width - sym.width) < 0.5
  const built = panelBuilt(sym, floor)
  const said = built.room ? stoppedBy(built) : t('It’s not on a wall yet: drag it up to one.')
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant={sym.toCeiling && !low ? 'secondary' : 'outline'}
          size="sm"
          aria-pressed={!!sym.toCeiling && !low}
          disabled={low}
          onClick={() =>
            changeItem(sym.id, (s) => {
              if (!s.toCeiling) return void (s.toCeiling = true)
              delete s.toCeiling
              s.height = Math.round(built.top) || s.height
            })
          }
        >
          <MoveVertical /> {t('Up to the ceiling')}
        </Button>
        <Button variant={whole ? 'secondary' : 'outline'} size="sm" disabled={!clear || whole} onClick={() => clear && changeItem(sym.id, (s) => void Object.assign(s, clear))}>
          <MoveHorizontal /> {t('The whole wall')}
        </Button>
      </div>
      {said && <p className="text-xs text-muted-foreground">{said}</p>}
    </>
  )
}

/** How a panelling's laid out, and the headboard on it. */
export function PanelLayout({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const p = panelOf(sym)
  const head = sym.panel?.head
  const setHead = (recipe: (h: PanelHead) => void) => change(sym, (x) => void (x.head && recipe(x.head)))
  return (
    <>
      <Panel
        id="panel-layout"
        icon={LayoutPanelTop}
        title={t('Layout')}
        summary={[
          t(LAYOUTS[p.layout].name),
          p.layout === 'ledge' ? t('ledge at {height}', { height: formatLength(p.ledge, units) }) : undefined,
          p.layout === 'middle' ? t('middle {width}', { width: formatLength(p.middle, units) }) : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
        open
      >
        <Row label={t('Layout')} top>
          {() => (
            <div className="grid gap-1.5" role="radiogroup" aria-label={t('Layout')}>
              {(Object.keys(LAYOUTS) as Layout[]).map((l) => (
                <Button
                  key={l}
                  role="radio"
                  aria-checked={p.layout === l}
                  variant={p.layout === l ? 'secondary' : 'ghost'}
                  size="sm"
                  title={t(LAYOUTS[l].hint)}
                  className="justify-start"
                  onClick={() =>
                    change(sym, (x, s) => {
                      if (l === 'flat') delete x.layout
                      else x.layout = l
                      // Low, it's as high as a headboard's ledge is; no longer low, as high as walls go.
                      if (l === 'low' && (s.toCeiling || s.height > 160)) s.height = 120
                      if (l !== 'low' && p.layout === 'low') s.toCeiling = true
                      if ((l === 'ledge' || l === 'low') && s.depth < 8) {
                        keepBack(s, 10)
                        s.depth = 10
                      }
                    })
                  }
                >
                  {t(LAYOUTS[l].name)}
                </Button>
              ))}
            </div>
          )}
        </Row>
        <p className="text-xs text-muted-foreground">{t(LAYOUTS[p.layout].hint)}</p>
        {p.layout === 'ledge' && (
          <Row label={t('Ledge height')}>{(id) => <LengthInput id={id} value={p.ledge} units={units} min={30} onChange={(v) => change(sym, (x) => void (x.ledge = Math.min(400, v)))} />}</Row>
        )}
        {p.layout === 'middle' && (
          <Row label={t('Middle width')}>{(id) => <LengthInput id={id} value={p.middle} units={units} min={20} onChange={(v) => change(sym, (x) => void (x.middle = v))} />}</Row>
        )}
        {(p.layout === 'ledge' || p.layout === 'middle') && (
          <Row label={p.layout === 'ledge' ? t('Upper part, out') : t('Sides, out')}>
            {(id) => <LengthInput id={id} value={p.otherOut} units={units} min={1} onChange={(v) => change(sym, (x) => void (x.otherOut = Math.min(60, v)))} />}
          </Row>
        )}
        {(p.layout === 'middle' || head) && (
          <Row label={t('Off the middle')}>
            {(id) => <LengthInput id={id} value={p.at} units={units} min={-sym.width / 2} onChange={(v) => change(sym, (x) => void (v ? (x.at = Math.min(sym.width / 2, v)) : delete x.at))} />}
          </Row>
        )}
      </Panel>
      <Panel
        id="panel-head"
        icon={BedDouble}
        title={t('Headboard')}
        summary={p.head ? [t(HEADS[p.head.look].name), `${formatLength(p.head.width, units)} × ${formatLength(p.head.height, units)}`, t(p.head.stuff.name)].join(' · ') : t('None')}
      >
        <Choice
          label={t('Headboard')}
          value={head?.look ?? 'none'}
          onChange={(v) =>
            change(sym, (x) => {
              if (v === 'none') delete x.head
              else {
                const { stuff: was, n: _, ...rest } = x.head ?? {}
                const keep = was && HEADS[v].kinds.includes(was.slice(0, was.indexOf(':')) as 'fabric' | 'wood')
                x.head = { ...rest, look: v, ...(keep && { stuff: was }) }
              }
            })
          }
          options={[{ value: 'none' as const, label: t('None') }, ...(Object.keys(HEADS) as PanelHead['look'][]).map((h) => ({ value: h, label: t(HEADS[h].name) }))]}
        >
          {p.head && <p className="text-xs text-muted-foreground">{t('A bed standing against it does without a headboard of its own.')}</p>}
        </Choice>
        {p.head && (
          <>
            <Row label={t('Width')}>{(id) => <LengthInput id={id} value={p.head!.width} units={units} min={40} onChange={(v) => setHead((h) => void (h.width = v))} />}</Row>
            <Row label={t('Its top at')}>
              {(id) => <LengthInput id={id} value={p.head!.height} units={units} min={40} onChange={(v) => setHead((h) => void (h.height = v))} />}
            </Row>
            {(p.head.look === 'channels' || p.head.look === 'squares') && (
              <Choice
                label={p.head.look === 'channels' ? t('Channels') : t('Squares across')}
                value={String(p.head.n)}
                onChange={(v) => setHead((h) => void (h.n = Number(v)))}
                options={(p.head.look === 'channels' ? [4, 6, 8, 10, 12] : [3, 4, 5, 6, 8]).map((n) => ({ value: String(n), label: String(n) }))}
              />
            )}
            <StuffPicker
              id={sym.id}
              label={p.head.look === 'wood' ? t('Wood') : t('Fabric')}
              value={head!.stuff ?? (p.head.look === 'wood' ? stuff('wood', p.head.stuff.id) : TAUPE)}
              kinds={HEADS[p.head.look].kinds}
              set={(s, v) => void (s.panel!.head!.stuff = v)}
            />
          </>
        )}
      </Panel>
    </>
  )
}

/** Its ready-made looks, then each part's own. */
export function PanelLook({ sym, units }: { sym: PlanSymbol; units: Units }) {
  const p = panelOf(sym)
  const on = lookOf(sym)
  const head = sym.panel?.head
  // Pictured as they'd be with the headboard this one has, or none.
  const pictures = useMemo(
    () =>
      PANEL_LOOKS.map((l) => ({
        l,
        sym: sample('wall-panel', (s) => {
          s.width = 280
          s.panel = head ? { head: { look: 'plain', width: 170, height: 104 } } : {}
          wearLook(s, l)
        }),
      })),
    [head],
  )
  const face: Face = sym.panel?.face ?? { look: 'fine' }
  const other: Face = sym.panel?.other ?? face
  const two = p.layout === 'ledge' || p.layout === 'middle'
  const mine = <FacePicker id={sym.id} face={face} units={units} set={(s, f) => void ((s.panel ??= {}).face = f)} />
  return (
    <>
      <Looks
        looks={pictures.map(({ l, sym: s }) => ({
          id: l.id,
          name: t(l.name),
          on: on === l.id,
          picture: <PanelPicture sym={s} />,
          pick: () => changeItem(sym.id, (x) => wearLook(x, l)),
        }))}
      />
      {two ? (
        <>
          <Group title={p.layout === 'ledge' ? t('Lower part') : t('Middle part')}>{mine}</Group>
          <Group title={p.layout === 'ledge' ? t('Upper part') : t('Sides')}>
            <label className="flex items-center justify-between gap-2 text-sm">
              <span>{p.layout === 'ledge' ? t('Like the lower part') : t('Like the middle part')}</span>
              <Switch
                size="sm"
                checked={!sym.panel?.other}
                onCheckedChange={(v) => change(sym, (x) => void (v ? delete x.other : (x.other = structuredClone(relook(face, face.look)))))}
              />
            </label>
            {sym.panel?.other && <FacePicker id={sym.id} face={other} units={units} set={(s, f) => void (s.panel!.other = f)} />}
          </Group>
        </>
      ) : (
        mine
      )}
      {(p.layout === 'ledge' || p.layout === 'low' || p.lights.size > 0) && (
        <StuffPicker
          id={sym.id}
          label={t('Ledge and edges')}
          value={sym.panel?.trim ?? (faceOf(face).stuff.kind === 'fabric' || faceOf(face).stuff.kind === 'metal' ? OAK : stuff(faceOf(face).stuff.kind, faceOf(face).stuff.id))}
          kinds={['wood', 'paint', 'stone']}
          set={(s, v) => void ((s.panel ??= {}).trim = v)}
        />
      )}
    </>
  )
}

export const panelLookSummary = (sym: PlanSymbol) => {
  const p = panelOf(sym)
  const look = PANEL_LOOKS.find((l) => l.id === lookOf(sym))
  if (look) return t(look.name)
  const one = (f: typeof p.face) => `${t(f.def.name)}, ${t(f.stuff.name)}`
  return [one(p.face), (p.layout === 'ledge' || p.layout === 'middle') && sym.panel?.other ? one(p.other) : undefined].filter(Boolean).join(' · ')
}

const LINE_NAMES: Record<PanelLight, [string, string]> = {
  top: ['Along the top', 'Washing up the wall over it'],
  ledge: ['On the ledge', 'Washing up the upper part'],
  under: ['Under the top', 'Washing down its face'],
  joints: ['Between the panels', 'Upright lines set into the joints'],
  sides: ['Either side of the bed', 'Two upright lines, either side of the middle'],
  edges: ['Round its edges', 'A glow on the wall behind it'],
  head: ['Behind the headboard', 'A glow round it'],
}

/** Its lines of light: any of them together. */
export function PanelLines({ sym }: { sym: PlanSymbol }) {
  const lit = panelOf(sym).lights
  return (
    <div className="space-y-2">
      {panelLights(sym).map((l) => (
        <label key={l} className="flex items-center justify-between gap-2 text-sm">
          <span className="min-w-0">
            {t(LINE_NAMES[l][0])}
            <span className="block text-xs text-muted-foreground">{t(LINE_NAMES[l][1])}</span>
          </span>
          <Switch
            size="sm"
            checked={lit.has(l)}
            onCheckedChange={(on) =>
              change(sym, (x, s) => {
                const next = panelLights(sym).filter((k) => (k === l ? on : lit.has(k)))
                if (next.length) {
                  s.led = true
                  x.lights = next
                } else {
                  delete s.led
                  delete x.lights
                }
              })
            }
          />
        </label>
      ))}
    </div>
  )
}

export const panelLightSummary = (sym: PlanSymbol) => {
  const lit = panelOf(sym).lights
  return panelLights(sym)
    .filter((l) => lit.has(l))
    .map((l) => t(LINE_NAMES[l][0]))
    .join(', ')
}

