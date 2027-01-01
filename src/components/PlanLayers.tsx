import { memo, useId } from 'react'
import {
  add,
  area,
  bbox,
  dist,
  inwardNormal,
  labelPoint,
  mul,
  normalize,
  polygonPath,
  signedArea,
  sub,
} from '@/model/geometry'
import { FINISHES, finishOf, surfaceLayout, wallSurfaceAt } from '@/model/finishes'
import { doorSlats } from '@/model/doors'
import { openSides } from '@/model/guides'
import { columnBoxes, inShowersWay, showerRuns } from '@/model/shower'
import { aroundColumns, developed, wallColumns } from '@/model/developed'
import { cellRect, hasMix, parseKey, tileGrid, tileIndex, tileStyle } from '@/model/tiles'
import { ceilingLight, ceilingRoom, ceilingZones, coveRuns, lightHex, nearestOnStrip, onCeilingJoin, pocketWidth, SHADOW_GAP, WIRE_COLORS } from '@/model/lighting'
import { dimensionPoints, isOpen, isOutdoor, railingRuns, roomOuter, symbolPose } from '@/model/project'
import { floorOrigins } from '@/model/divide'
import { FITTED, fittedBuilt } from '@/model/fitted'
import type { Fitted } from '@/model/fitted'
import { PANEL, panelBuilt, seated } from '@/model/panelling'
import type { PanelBuilt } from '@/model/panelling'
import { classicRailing, onRun, postOutline, railingOf } from '@/model/railing'
import { bottomUp, flueRun } from '@/model/stacking'
import { surroundOutlines } from '@/model/surround'
import { SYMBOL_MAP } from '@/model/symbols'
import { shortSwitchLabel, switchRoom } from '@/model/switches'
import { metalOf } from '@/model/metals'
import { hasThreshold, stripOf, thresholdOf, thresholdStone } from '@/model/thresholds'
import type { PlanTheme } from '@/model/theme'
import { formatArea, formatLength } from '@/model/units'
import { outerFaces } from '@/model/walls'
import type { Dimension, Floor, PlanLayer, PlanSymbol, Point, ProjectImage, Room, Units } from '@/model/types'

interface Props {
  floor: Floor
  units: Units
  theme: PlanTheme
  /** Screen pixels per cm; used to keep label sizes constant on screen. */
  scale: number
  showWallLengths?: boolean
  showAreas?: boolean
  /** Room names, areas and wall lengths. */
  showLabels?: boolean
  showDimensions?: boolean
  /** 'lighting' shows the ceiling plan: gypsum, fixtures and switch wiring, with furniture faded. */
  layer?: PlanLayer
  /** While wiring: the switch whose connections are emphasized. */
  activeSwitch?: string | null
  ghost?: boolean
  /** Rendering for PDF: no invisible hit areas or effects the PDF converter can't reproduce. */
  forPrint?: boolean
  /** Library categories (and 'Dimensions') shown faded and not clickable, to work around them. */
  faded?: string[]
  /** What's picked (with the select tool): a beam's then taken anywhere in it, not only by its outline (see SymbolGraphic). */
  selected?: string
  /** The project's photos (finishes using one show in its color). */
  images?: ProjectImage[]
}

const FADE = 0.15

function wallPath(room: Room) {
  return polygonPath(roomOuter(room)) + polygonPath(room.points)
}

const SymbolGraphic = memo(function SymbolGraphic({
  sym,
  rooms,
  theme,
  forPrint,
  faded,
  columns,
  edges,
  panel,
  fitted,
  run,
}: {
  sym: PlanSymbol
  rooms: Room[]
  theme: PlanTheme
  forPrint?: boolean
  faded?: boolean
  /** For a shower: what's in its glass's way on the floor (columns, walls, toilets' boxes: see model/shower). */
  columns?: PlanSymbol[]
  /**
   * Picked only by its outline and centre line (something overhead, drawn over what's on the floor): a click inside it
   * goes through to what's under it.
   */
  edges?: boolean
  /** For wall panelling: its pieces, as they're built. */
  panel?: PanelBuilt
  /** For furniture built to fit: what's built, round the columns there. */
  fitted?: Fitted
  /** For a gas heater: how far its flue goes to the wall beside it. */
  run?: number
}) {
  const def = SYMBOL_MAP.get(sym.type)
  const pose = symbolPose(sym, rooms)
  const depth = pose.wallThickness ?? sym.depth
  const sx = sym.flipX ? -1 : 1
  const sy = sym.flipY ? -1 : 1
  return (
    <g
      data-kind="symbol"
      data-id={sym.id}
      transform={`translate(${pose.x},${pose.y}) rotate(${pose.rotation}) scale(${sx},${sy})`}
      opacity={faded ? FADE : undefined}
      pointerEvents={faded ? 'none' : undefined}
    >
      {!forPrint &&
        (edges ? (
          <g fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" pointerEvents={faded ? 'none' : 'stroke'}>
            <rect x={-sym.width / 2} y={-depth / 2} width={sym.width} height={depth} vectorEffect="non-scaling-stroke" />
            <line x1={-sym.width / 2} y1={0} x2={sym.width / 2} y2={0} vectorEffect="non-scaling-stroke" />
          </g>
        ) : (
          <rect x={-sym.width / 2} y={-depth / 2} width={sym.width} height={depth} fill="transparent" />
        ))}
      <g pointerEvents={edges ? 'none' : undefined}>
      {def ? (
        // A shower with glass where there's no wall: which sides that is, for where its head goes, and its glass round
        // the columns there, for where its door is (see model/shower).
        sym.type === 'shower' ? (
          (() => {
            const seenSym = sym.screens ? sym : { ...sym, screens: openSides(sym, rooms) }
            return def.render(sym.width, depth, theme, seenSym, { glass: showerRuns(sym, seenSym.screens!, columns ?? []), columns: columnBoxes(sym, columns ?? []) })
          })()
        ) : (
          def.render(sym.width, depth, theme, sym, panel || fitted || run ? { panel, fitted, run } : undefined)
        )
      ) : (
        <rect x={-sym.width / 2} y={-depth / 2} width={sym.width} height={depth} fill="#f87171" />
      )}
      </g>
    </g>
  )
})

/** A classic railing from above: its base, the edges of its coping, each baluster, its iron scrolls as a thin bar, and its posts. */
function ClassicRailing({ room, floor, theme }: { room: Room; floor: Floor; theme: PlanTheme }) {
  const look = railingOf(room)
  const { runs, posts, baluster } = classicRailing(room, floor)
  const t = look.thick
  const b = baluster / 2
  return (
    <g data-kind="room" data-id={room.id} stroke={theme.ink} strokeWidth={0.9}>
      {runs.map((r, i) => {
        // Across it from one side of something to the other, its ends cut as the run's are.
        const strip = (o0: number, o1: number) => [onRun(r, r.from + r.turnFrom * o0, o0), onRun(r, r.to + r.turnTo * o0, o0), onRun(r, r.to + r.turnTo * o1, o1), onRun(r, r.from + r.turnFrom * o1, o1)]
        const over = look.coping / 2
        return (
          <g key={i}>
            <path d={polygonPath(strip(t / 2 - over, t / 2 + over))} fill={theme.paper} strokeWidth={0.5} strokeOpacity={0.55} vectorEffect="non-scaling-stroke" />
            <path d={polygonPath(strip(0, t))} fill={theme.paper} vectorEffect="non-scaling-stroke" />
            <path
              d={r.balusters.map((s) => polygonPath([onRun(r, s - b, t / 2 - b), onRun(r, s + b, t / 2 - b), onRun(r, s + b, t / 2 + b), onRun(r, s - b, t / 2 + b)])).join('')}
              fill={theme.wall}
              stroke="none"
            />
            {r.scrolls && (
              <path
                d={polygonPath([onRun(r, r.scrolls[0] + 2, t / 2 - 1), onRun(r, r.scrolls[1] - 2, t / 2 - 1), onRun(r, r.scrolls[1] - 2, t / 2 + 1), onRun(r, r.scrolls[0] + 2, t / 2 + 1)])}
                fill={theme.ink}
                stroke="none"
              />
            )}
          </g>
        )
      })}
      {posts.map((p, i) => (
        <path key={i} d={polygonPath(postOutline(p))} fill={theme.wall} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  )
}

/** What's round doors and windows on the outside: their pilasters on the wall, and the head over them (overhead), dashed. */
function Surrounds({ floor, theme }: { floor: Floor; theme: PlanTheme }) {
  const list = floor.symbols.filter((s) => s.surround)
  if (!list.length) return null
  return (
    <g pointerEvents="none" stroke={theme.ink}>
      {list.map((sym) => {
        const o = surroundOutlines(sym, floor)
        if (!o) return null
        return (
          <g key={sym.id}>
            {o.head && <path d={polygonPath(o.head)} fill="none" strokeWidth={0.8} strokeOpacity={0.6} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />}
            {o.pilasters.map((p, i) => (
              <path key={i} d={polygonPath(p)} fill={o.color ?? theme.paper} strokeWidth={0.9} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        )
      })}
    </g>
  )
}

/**
 * A balcony's or terrace's open edges: a thin railing band (a filled one for a solid parapet, a classic one's
 * parts), or just a dashed edge when there's no railing.
 */
function Railings({ room, floor, theme }: { room: Room; floor: Floor; theme: PlanTheme }) {
  const { rooms } = floor
  const sa = signedArea(room.points)
  const style = room.railing?.style
  if (style === 'classic') return <ClassicRailing room={room} floor={floor} theme={theme} />
  const solid = style === 'solid'
  const runs = railingRuns(room, rooms)
  if (style === 'none') {
    return (
      <g data-kind="room" data-id={room.id}>
        {runs.map(({ a, b }, i) => (
          <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={theme.ink} strokeWidth={1} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    )
  }
  return (
    <g data-kind="room" data-id={room.id}>
      {runs.map(({ a, b }, i) => {
        const out = mul(inwardNormal(a, b, sa), -room.wallThickness)
        return (
          <path
            key={i}
            d={polygonPath([a, b, add(b, out), add(a, out)])}
            fill={solid ? theme.wall : theme.paper}
            stroke={theme.ink}
            strokeWidth={solid ? 0 : 0.9}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </g>
  )
}

/** A hidden LED running around its room's ceiling (only along the walls it's on for). */
function CoveLight({ sym, room, scale, forPrint }: { sym: PlanSymbol; room: Room; scale: number; forPrint?: boolean }) {
  const { runs } = coveRuns(room, ceilingLight(sym, room))
  const color = sym.light?.color === 'cool' ? '#60a5fa' : sym.light?.color === 'white' ? '#eab308' : '#f59e0b'
  const d = runs.map(({ a, b }) => `M${a.x},${a.y}L${b.x},${b.y}`).join('')
  if (!d) return null
  return (
    <g data-kind="symbol" data-id={sym.id}>
      {!forPrint && <path d={d} fill="none" stroke="transparent" strokeWidth={14 / scale} />}
      <path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeDasharray="5 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </g>
  )
}

/** Shadow gaps: a dark groove along the walls where they meet the ceiling (ceiling plan). */
function ShadowGaps({ room, theme }: { room: Room; theme: PlanTheme }) {
  // A curtain pocket, or a hidden light's gap, on the same wall takes its place.
  const pockets = new Set([...(room.ceiling && room.ceiling.style !== 'floating' ? (room.curtainPockets ?? []) : []), ...(room.hiddenGaps ?? [])])
  const gaps = room.shadowGaps?.filter((i) => !pockets.has(i))
  if (!gaps?.length) return null
  const pts = room.points
  const sa = signedArea(pts)
  return (
    <g pointerEvents="none">
      {gaps.map((i) => {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        if (!a || !b) return null
        const n = mul(inwardNormal(a, b, sa), SHADOW_GAP.width)
        const quad = [a, b, add(b, n), add(a, n)]
        return <path key={i} d={polygonPath(quad)} fill={theme.ink} fillOpacity={0.75} />
      })}
    </g>
  )
}

/** Curtain pockets: a strip along the wall where the gypsum ceiling stops short, with the curtain track in it. */
function CurtainPockets({ room, theme }: { room: Room; theme: PlanTheme }) {
  const pockets = room.ceiling && room.ceiling.style !== 'floating' ? room.curtainPockets : undefined
  // A hidden light's gap too, where there's no pocket.
  const hidden = (room.hiddenGaps ?? []).filter((i) => !pockets?.includes(i))
  if (!pockets?.length && !hidden.length) return null
  const pts = room.points
  const sa = signedArea(pts)
  return (
    <g pointerEvents="none">
      {hidden.map((i) => {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        if (!a || !b) return null
        const n = mul(inwardNormal(a, b, sa), room.hiddenGapWidth ?? 10)
        return <path key={`h${i}`} d={polygonPath([a, b, add(b, n), add(a, n)])} fill={theme.paper} stroke={theme.ink} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      })}
      {(pockets ?? []).map((i) => {
        const w = pocketWidth(room)
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        if (!a || !b) return null
        const n = inwardNormal(a, b, sa)
        const quad = [a, b, add(b, mul(n, w)), add(a, mul(n, w))]
        const m1 = add(a, mul(n, w / 2))
        const m2 = add(b, mul(n, w / 2))
        return (
          <g key={i}>
            <path d={polygonPath(quad)} fill={theme.paper} stroke={theme.ink} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <line x1={m1.x} y1={m1.y} x2={m2.x} y2={m2.y} stroke={theme.ink} strokeWidth={1} strokeDasharray="8 3 2 3" vectorEffect="non-scaling-stroke" />
          </g>
        )
      })}
    </g>
  )
}

/**
 * A room's floor finish on the plan: its tiles' or planks' joints as faint lines, laid from `origin` (the room's corner,
 * or the corner of the whole space it's open to, so they run on across). Their width follows the zoom by hand, as
 * Chrome draws non-scaling strokes in patterns far too wide at some zooms.
 */
function FloorFinish({ room, origin, theme, scale, images }: { room: Room; origin: Point; theme: PlanTheme; scale: number; images?: ProjectImage[] }) {
  // Unique on the page: the same room can be drawn twice (the plan, and a preview of it over the plan).
  const uid = useId().replace(/[^\w-]/g, '')
  const layout = room.floor && surfaceLayout(room.floor, 'floor')
  if (!layout) return null
  const [bw, bh] = layout.block
  const id = `floor-${uid}`
  // Laid with several tiles: the others in their colors (a photo's average), under the joints.
  const floor = room.floor!
  const grid = hasMix(floor) ? tileGrid(floor, 'floor') : null
  const toneOf = (k: number) => {
    const st = tileStyle(floor, k)
    return (st.image && images?.find((m) => m.id === st.image)?.tone) || st.color || finishOf(floor, 'floor').color
  }
  return (
    <g pointerEvents="none">
      {grid && (
        <>
          <clipPath id={`${id}-clip`}>
            <path d={polygonPath(room.points)} />
          </clipPath>
          <g clipPath={`url(#${id}-clip)`}>
            <g transform={`translate(${origin.x} ${origin.y}) rotate(${grid.angle})`}>
              {Object.keys(floor.cells ?? {}).map((key) => {
                const k = tileIndex(floor, key)
                if (!k) return null
                const r = cellRect(grid, parseKey(key))
                return <rect key={key} x={r.x} y={r.y} width={r.w} height={r.h} fill={theme.tint(toneOf(k))} />
              })}
            </g>
          </g>
        </>
      )}
      <defs>
        <pattern
          id={id}
          width={bw}
          height={bh}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${origin.x} ${origin.y}) rotate(${layout.angle})`}
        >
          {layout.pieces.flatMap((p) =>
            [-bw, 0, bw].flatMap((dx) =>
              [-bh, 0, bh].map((dy) => (
                <path
                  key={`${p.id}-${p.pts[0].x}-${p.pts[0].y}-${dx}-${dy}`}
                  d={polygonPath(p.pts.map((q) => ({ x: q.x + dx, y: q.y + dy })))}
                  fill="none"
                  stroke={theme.ink}
                  strokeOpacity={0.22}
                  strokeWidth={0.9 / scale}
                />
              )),
            ),
          )}
        </pattern>
      </defs>
      <path d={polygonPath(room.points)} fill={`url(#${id})`} />
    </g>
  )
}

/** How wide the strip showing a wall's finish is on the plan (cm). */
const WALL_STRIP = 5

/** A room's wall finishes on the plan: a strip of each one's color along the inside of the walls, with tile joints. */
function WallFinishes({ room, floor, theme, images }: { room: Room; floor: Floor; theme: PlanTheme; images?: ProjectImage[] }) {
  // Round a balcony, the building's wall's, where it's been given one there.
  if (isOutdoor(room)) {
    const s = room.outerWall
    if (!s) return null
    const color = (s.image && images?.find((m) => m.id === s.image)?.tone) || finishOf(s, 'wall').color
    return (
      <g pointerEvents="none">
        {outerFaces(room, floor.rooms).map((f) => {
          const [p, q] = [f.s1, f.s2].map((d) => add(add(f.a, mul(f.dir, d)), mul(f.inward, WALL_STRIP / 2)))
          return <line key={`${f.edge}|${f.s1}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={WALL_STRIP} />
        })}
      </g>
    )
  }
  if (!room.walls && !room.wallFinishes) return null
  const pts = room.points
  const sa = signedArea(pts)
  return (
    <g pointerEvents="none">
      {pts.map((a, i) => {
        const s = wallSurfaceAt(room, i)
        if (!s) return null
        const b = pts[(i + 1) % pts.length]
        const inn = inwardNormal(a, b, sa)
        const p = add(a, mul(inn, WALL_STRIP / 2))
        const q = add(b, mul(inn, WALL_STRIP / 2))
        const f = finishOf(s, 'wall')
        const color = (s.image && images?.find((m) => m.id === s.image)?.tone) || f.color
        // Joints every tile (along the wall) or slat; tiles from where the wall's grid starts (see model/tiles).
        const k = f.def.kind
        const step = f.size && (k === 'tile' ? (s.turned ? Math.min(...f.size) : Math.max(...f.size)) : k === 'slats' ? f.size[0] + f.size[1] : 0)
        const L = dist(a, b)
        const along = normalize(sub(b, a))
        // Along the wall as seen from the room runs from a to b, or the other way.
        const sign = along.x * inn.y - along.y * inn.x > 0 ? 1 : -1
        // On the developed wall, round the columns standing on it (see model/developed): between them, joints carry on
        // from where they'd be after going round each one.
        const cols = k === 'tile' ? wallColumns(floor, room, i) : []
        const [w0, w1] = sign > 0 ? [0, L] : [-L, 0]
        const grid = k === 'tile' ? tileGrid(s, 'wall', { u0: developed(cols, w0), u1: developed(cols, w1) }) : null
        const stretches = aroundColumns(cols, w0, w1).map(([ua, ub]) => {
          const [s0, s1] = [sign * ua, sign * ub].sort((x, y) => x - y)
          const shift = developed(cols, ua) - ua
          const first = grid && step ? (((sign * (grid.origin.x - shift) - s0) % step) + step) % step : 0
          return { s0, s1, first }
        })
        const pt = (d: number) => add(p, mul(along, d))
        return (
          <g key={i}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={WALL_STRIP} />
            {!!step &&
              f.pattern !== 'herringbone' &&
              f.pattern !== 'chevron' &&
              f.pattern !== 'diagonal' &&
              stretches.map(({ s0, s1, first }) => (
                <line
                  key={s0}
                  x1={pt(s0).x}
                  y1={pt(s0).y}
                  x2={pt(s1).x}
                  y2={pt(s1).y}
                  stroke={theme.ink}
                  strokeOpacity={0.35}
                  strokeWidth={WALL_STRIP}
                  strokeDasharray={`${Math.min(0.5, step / 4)} ${step - Math.min(0.5, step / 4)}`}
                  strokeDashoffset={-first}
                />
              ))}
            <line
              x1={p.x + (inn.x * WALL_STRIP) / 2}
              y1={p.y + (inn.y * WALL_STRIP) / 2}
              x2={q.x + (inn.x * WALL_STRIP) / 2}
              y2={q.y + (inn.y * WALL_STRIP) / 2}
              stroke={theme.ink}
              strokeOpacity={0.3}
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )
      })}
    </g>
  )
}

/**
 * The floor in the doorways on the plan, over their gaps in the walls: a threshold's slab in its stone, from face to face
 * of the wall; a metal strip, along the joint. (Where the floors only meet there's nothing to show.)
 */
function Thresholds({ floor, theme, fade }: { floor: Floor; theme: PlanTheme; fade: (s: PlanSymbol) => boolean }) {
  return (
    <g pointerEvents="none">
      {floor.symbols.filter(hasThreshold).map((sym) => {
        const th = thresholdOf(sym, floor)
        if (th.kind === 'floor') return null
        const pose = symbolPose(sym, floor.rooms)
        const deep = pose.wallThickness ?? sym.depth
        const w = sym.width
        return (
          <g key={sym.id} transform={`translate(${pose.x},${pose.y}) rotate(${pose.rotation})`} opacity={fade(sym) ? FADE : undefined}>
            {th.kind === 'slab' ? (
              <rect x={-w / 2} y={-deep / 2} width={w} height={deep} fill={thresholdStone(th).color} fillOpacity={0.55} stroke={theme.ink} strokeOpacity={0.5} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
            ) : (
              <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke={metalOf(th.metal).hex} strokeWidth={stripOf(th).wide} />
            )}
          </g>
        )
      })}
    </g>
  )
}

/**
 * Wood slats round doors on the plan: on each face of the wall a door has them on, a strip of the wood beside it, slat by
 * slat on their dark backing, in place of the wall's finish there; what's over the door (overhead), dashed.
 */
function DoorSlatStrips({ floor, theme }: { floor: Floor; theme: PlanTheme }) {
  const doors = floor.symbols.filter((s) => s.slats && s.wall)
  if (!doors.length) return null
  return (
    <g pointerEvents="none">
      {doors.flatMap((sym) => {
        const sides = doorSlats(sym, floor)
        if (!sides.length) return []
        const pose = symbolPose(sym, floor.rooms)
        const t = pose.wallThickness ?? sym.depth
        const r = (pose.rotation * Math.PI) / 180
        // Across the door (x, its middle at 0) and out from the wall's centre line (y, into its room).
        const at = (x: number, y: number) => ({ x: pose.x + x * Math.cos(r) - y * Math.sin(r), y: pose.y + x * Math.sin(r) + y * Math.cos(r) })
        return sides.map((sd) => {
          const y = sd.face * (t / 2 + WALL_STRIP / 2)
          const edge = sd.face * (t / 2 + WALL_STRIP)
          const color = sd.surface.color ?? FINISHES.slats.colors[0].hex
          // In their look: slat by slat on their dark felt; open battens, the wall's own strip between them; flutes side
          // by side, a fine line where they meet.
          const { slat, gap, backing, round } = sd.look
          const pitch = slat + gap
          const beside = sd.pieces.filter((p) => p.bottom < 1).map((p) => [p.x0, p.x1])
          // Overhead only where there's none from the floor (over a window, there are under it).
          const over = sd.pieces.filter((p) => p.bottom >= 1 && !beside.some(([a, b]) => a < p.x1 - 0.5 && b > p.x0 + 0.5))
          return (
            <g key={`${sym.id}${sd.face}`}>
              {beside.map(([a, b], i) => {
                const [p, q] = [at(a, y), at(b, y)]
                // Slats on a grid from the door's middle, as they're built (see buildScene).
                const phase = (((a + slat / 2) % pitch) + pitch) % pitch
                const [p1, q1] = [at(a, edge), at(b, edge)]
                return (
                  <g key={i}>
                    {backing && !round && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#1d1c1b" strokeWidth={WALL_STRIP} />}
                    {round ? (
                      <>
                        <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={WALL_STRIP} />
                        <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#1d1c1b" strokeOpacity={0.45} strokeWidth={WALL_STRIP} strokeDasharray={`0.4 ${slat - 0.4}`} strokeDashoffset={phase} />
                      </>
                    ) : (
                      <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={color} strokeWidth={WALL_STRIP} strokeDasharray={`${slat} ${gap}`} strokeDashoffset={phase} />
                    )}
                    <line x1={p1.x} y1={p1.y} x2={q1.x} y2={q1.y} stroke={theme.ink} strokeOpacity={0.45} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
                  </g>
                )
              })}
              {over.map((p, i) => (
                <line
                  key={i}
                  x1={at(p.x0, y).x}
                  y1={at(p.x0, y).y}
                  x2={at(p.x1, y).x}
                  y2={at(p.x1, y).y}
                  stroke={color}
                  strokeWidth={1.4}
                  strokeDasharray="5 4"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )
        })
      })}
    </g>
  )
}

function uprightAngle(deg: number) {
  return deg > 90 || deg < -90 ? deg + 180 : deg
}

function RoomLabels({
  room,
  units,
  scale,
  theme,
  showWallLengths,
  showAreas,
}: { room: Room } & Pick<Props, 'units' | 'scale' | 'theme' | 'showWallLengths' | 'showAreas'>) {
  const fs = 12 / scale
  const pts = room.points
  const sa = signedArea(pts)
  const lp = labelPoint(pts)
  // Too small on screen for its name, its area and the lengths along its walls without them running into each
  // other (zoomed out, or on a phone): the name and area win.
  const bb = bbox(pts)
  const roomy = Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) * scale >= 100
  return (
    <g pointerEvents="none" fontFamily="system-ui, sans-serif" fill={theme.label}>
      <text x={lp.x} y={lp.y} fontSize={fs * 1.15} fontWeight={600} textAnchor="middle">
        {room.name}
      </text>
      {showAreas && (
        <text x={lp.x} y={lp.y + fs * 1.4} fontSize={fs} textAnchor="middle" fill={theme.labelMuted}>
          {formatArea(area(pts), units)}
        </text>
      )}
      {showWallLengths &&
        roomy &&
        pts.map((a, i) => {
          const b = pts[(i + 1) % pts.length]
          const L = dist(a, b)
          const text = formatLength(L, units)
          // Only where the length fits along its wall.
          if (L * scale < text.length * 6.5 + 12 || isOpen(room, i)) return null
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          const pos = add(mid, mul(inwardNormal(a, b, sa), fs * 1.1))
          const ang = uprightAngle((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI)
          return (
            <text
              key={i}
              x={pos.x}
              y={pos.y}
              fontSize={fs * 0.9}
              textAnchor="middle"
              dominantBaseline="central"
              fill={theme.lengthLabel}
              transform={`rotate(${ang},${pos.x},${pos.y})`}
            >
              {text}
            </text>
          )
        })}
    </g>
  )
}

/** A gypsum edge's outline, but not along a line its ceiling runs on across into the next room's (one ceiling). */
function edgePath(room: Room, pts: Point[]) {
  if (!room.openEdges?.length) return polygonPath(pts)
  return pts
    .map((a, i) => [a, pts[(i + 1) % pts.length]])
    .filter(([a, b]) => !onCeilingJoin(room, a, b))
    .map(([a, b]) => `M${a.x},${a.y}L${b.x},${b.y}`)
    .join('')
}

/** Gypsum ceiling zones of one room (lighting layer). */
function CeilingZones({ room, theme }: { room: Room; theme: PlanTheme }) {
  const fill = theme.dark ? '#71717a' : '#a1a1aa'
  return (
    <g pointerEvents="none">
      {ceilingZones(room).map((z, i) => (
        <g key={i}>
          <path
            d={polygonPath(z.outer) + (z.inner ? polygonPath(z.inner) : '')}
            fill={fill}
            fillOpacity={0.22 + i * 0.08}
            fillRule="evenodd"
          />
          <path
            d={edgePath(room, z.inner ?? z.outer)}
            fill="none"
            stroke={theme.ink}
            strokeWidth={1}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </g>
  )
}

/** Where a wire should end on a light: its center, or for a room's LED strip the nearest point of it that's lit. */
function wireEnd(sym: PlanSymbol, floor: Floor, from: Point): Point {
  if (sym.room) {
    const plain = floor.rooms.find((r) => r.id === sym.room)
    if (plain) {
      const room = ceilingRoom(plain, floor)
      return nearestOnStrip(room, ceilingLight(sym, room), from) ?? labelPoint(plain.points)
    }
  }
  return symbolPose(sym, floor.rooms)
}

/**
 * The lights built into items (niches, cabinets, mirrors, vanities) in the ceiling plan, where the items themselves are
 * faded and can't be picked: each one's outline and a lamp in it, to pick it by, or to wire it to a switch.
 */
function BuiltInLights({ floor, lights, scale, theme, forPrint }: { floor: Floor; lights: PlanSymbol[]; scale: number; theme: PlanTheme; forPrint?: boolean }) {
  const r = 5.5 / scale
  return (
    <g>
      {lights.map((s) => {
        const pose = symbolPose(s, floor.rooms)
        const depth = pose.wallThickness ?? s.depth
        const color = lightHex(s.light)
        return (
          <g key={s.id} data-kind="symbol" data-id={s.id} transform={`translate(${pose.x},${pose.y}) rotate(${pose.rotation})`} style={forPrint ? undefined : { cursor: 'pointer' }}>
            <rect x={-s.width / 2} y={-depth / 2} width={s.width} height={depth} fill={color} fillOpacity={0.22} stroke="#f59e0b" strokeWidth={1.2} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
            {/* Easy to hit, however small it's drawn. */}
            {!forPrint && <circle r={r * 2} fill="transparent" />}
            <circle r={r} fill={color} stroke={theme.ink} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            <path d={[0, 1, 2, 3].map((k) => `M${Math.cos((k * Math.PI) / 4) * r},${Math.sin((k * Math.PI) / 4) * r}L${-Math.cos((k * Math.PI) / 4) * r},${-Math.sin((k * Math.PI) / 4) * r}`).filter((_, k) => k % 2).join('')} stroke={theme.ink} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
          </g>
        )
      })}
    </g>
  )
}

function Wiring({ floor, scale, activeSwitch }: { floor: Floor; scale: number; activeSwitch?: string | null }) {
  const switches = floor.symbols.filter((s) => s.type === 'switch')
  const byId = new Map(floor.symbols.map((s) => [s.id, s]))
  return (
    <g pointerEvents="none">
      {switches.map((sw, i) => {
        const color = WIRE_COLORS[i % WIRE_COLORS.length]
        const from = symbolPose(sw, floor.rooms)
        const dim = activeSwitch && activeSwitch !== sw.id
        return (
          <g key={sw.id} opacity={dim ? 0.25 : 1}>
            {(sw.controls ?? []).map((id) => {
              const light = byId.get(id)
              if (!light) return null
              const to = wireEnd(light, floor, from)
              const L = dist(from, to)
              if (L < 1) return null
              const n = normalize({ x: -(to.y - from.y), y: to.x - from.x })
              const c = add(mul(add(from, to), 0.5), mul(n, L * 0.18))
              return (
                <g key={id}>
                  <path
                    d={`M${from.x},${from.y} Q${c.x},${c.y} ${to.x},${to.y}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={activeSwitch === sw.id ? 2.5 : 1.6}
                    strokeDasharray="7 4"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle cx={to.x} cy={to.y} r={3.5 / scale} fill={color} />
                </g>
              )
            })}
            <circle cx={from.x} cy={from.y} r={4 / scale} fill={color} />
          </g>
        )
      })}
    </g>
  )
}

function SwitchLabels({ floor, scale, theme, forPrint }: { floor: Floor; scale: number; theme: PlanTheme; forPrint?: boolean }) {
  const fs = 11 / scale
  return (
    <g pointerEvents="none" fontFamily="system-ui, sans-serif" fontWeight={600} fill={theme.label}>
      {floor.symbols
        .filter((s) => s.type === 'switch')
        .map((s, i) => {
          // Place the name inside the room, away from the wall the switch is on.
          const p = symbolPose(s, floor.rooms)
          const r = (p.rotation * Math.PI) / 180
          const at = add(p, mul({ x: -Math.sin(r), y: Math.cos(r) }, fs * 1.7))
          return (
            <text
              key={s.id}
              x={at.x}
              y={at.y}
              fontSize={fs}
              textAnchor="middle"
              dominantBaseline="central"
              fill={WIRE_COLORS[i % WIRE_COLORS.length]}
              {...(forPrint ? {} : { stroke: theme.paper, strokeWidth: 3, paintOrder: 'stroke', vectorEffect: 'non-scaling-stroke' })}
            >
              {shortSwitchLabel(s, switchRoom(s, floor.rooms)) || `S${i + 1}`}
            </text>
          )
        })}
    </g>
  )
}

export function DimensionGraphic({
  d,
  units,
  scale,
  theme,
  forPrint,
}: {
  d: Dimension
  units: Units
  scale: number
  theme: PlanTheme
  forPrint?: boolean
}) {
  const [p, q] = dimensionPoints(d)
  const L = dist(d.a, d.b)
  if (L < 1) return null
  const dir = normalize(sub(d.b, d.a))
  const n = { x: dir.y, y: -dir.x }
  const side = d.offset >= 0 ? 1 : -1
  const gap = 4 / scale
  const over = 5 / scale
  const tick = 5 / scale
  const fs = 11 / scale
  const ext = (from: Point, to: Point) => {
    const s = add(from, mul(n, side * Math.min(gap, Math.abs(d.offset))))
    const e = add(to, mul(n, side * over))
    return <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} />
  }
  const slash = (c: Point) => {
    const v = normalize(add(dir, n))
    return <line x1={c.x - v.x * tick} y1={c.y - v.y * tick} x2={c.x + v.x * tick} y2={c.y + v.y * tick} strokeWidth={1.8} />
  }
  const mid = add(mul(add(p, q), 0.5), mul(n, side * fs * 0.7))
  const ang = uprightAngle((Math.atan2(dir.y, dir.x) * 180) / Math.PI)
  return (
    <g data-kind="dimension" data-id={d.id}>
      {!forPrint && <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="transparent" strokeWidth={12 / scale} />}
      <g stroke={theme.ink} strokeWidth={1} vectorEffect="non-scaling-stroke" fill="none">
        {ext(d.a, p)}
        {ext(d.b, q)}
        <line x1={p.x - dir.x * over} y1={p.y - dir.y * over} x2={q.x + dir.x * over} y2={q.y + dir.y * over} />
        {slash(p)}
        {slash(q)}
      </g>
      <text
        x={mid.x}
        y={mid.y}
        fontSize={fs}
        fontFamily="system-ui, sans-serif"
        fontWeight={500}
        textAnchor="middle"
        dominantBaseline="central"
        fill={theme.label}
        transform={`rotate(${ang},${mid.x},${mid.y})`}
        pointerEvents="none"
      >
        {formatLength(L, units)}
      </text>
    </g>
  )
}

export function PlanLayers({
  floor: planned,
  units,
  theme,
  scale,
  showWallLengths = true,
  showAreas = true,
  showLabels = true,
  showDimensions = true,
  layer = 'plan',
  activeSwitch,
  ghost,
  forPrint,
  faded = [],
  images,
  selected,
}: Props) {
  if (ghost) {
    return (
      <g pointerEvents="none" opacity={0.35}>
        {planned.rooms.map((r) => (
          <path key={r.id} d={wallPath(r)} fill={theme.ghost} fillRule="evenodd" />
        ))}
      </g>
    )
  }
  // (What hangs on a wall with panelling on it, on its face.)
  const floor = seated(planned)
  const lighting = layer === 'lighting'
  const origins = lighting || forPrint ? null : floorOrigins(floor)
  const fadedSet = new Set(faded)
  const fade = (s: PlanSymbol) => fadedSet.has(SYMBOL_MAP.get(s.type)?.category ?? '')
  const isFixture = (s: PlanSymbol) => !!SYMBOL_MAP.get(s.type)?.fixture
  // Seen from above, higher things are drawn over lower ones (a wall TV over the unit under it, people over their seats).
  const furniture = bottomUp(floor.symbols.filter((s) => !s.wall && !isFixture(s) && s.type !== 'gypsum-box' && s.type !== 'beam'), floor)
  const beams = floor.symbols.filter((s) => s.type === 'beam')
  const fixtures = bottomUp(floor.symbols.filter((s) => isFixture(s) && !s.room), floor)
  const coves = floor.symbols.filter((s) => s.room)
  const boxes = floor.symbols.filter((s) => s.type === 'gypsum-box')
  // Columns, for the showers' glass to stop at.
  const columns = floor.symbols.filter(inShowersWay)
  const roomById = new Map(floor.rooms.map((r) => [r.id, r]))

  return (
    <g>
      <g>
        {floor.rooms.map((r) => (
          <path
            key={r.id}
            data-kind="room"
            data-id={r.id}
            d={polygonPath(r.points)}
            fill={theme.tint(r.color)}
            fillOpacity={lighting ? 0.55 : 1}
          />
        ))}
        {origins && floor.rooms.map((r) => <FloorFinish key={r.id} room={r} origin={origins.get(r.id)!} theme={theme} scale={scale} images={images} />)}
        {!lighting && floor.rooms.map((r) => <WallFinishes key={r.id} room={r} floor={floor} theme={theme} images={images} />)}
        {!lighting && <DoorSlatStrips floor={floor} theme={theme} />}
      </g>
      {lighting && (
        <g>
          {floor.rooms.map((r) => (
            <CeilingZones key={r.id} room={ceilingRoom(r, floor)} theme={theme} />
          ))}
          {floor.rooms.map((r) => (
            <CurtainPockets key={r.id} room={ceilingRoom(r, floor)} theme={theme} />
          ))}
          {floor.rooms.map((r) => (
            <ShadowGaps key={r.id} room={ceilingRoom(r, floor)} theme={theme} />
          ))}
        </g>
      )}
      <g>
        {floor.rooms.filter(isOutdoor).map((r) => (
          <Railings key={r.id} room={r} floor={floor} theme={theme} />
        ))}
        {floor.rooms
          .filter((r) => !isOutdoor(r))
          .map((r) => (
            <path key={r.id} data-kind="room" data-id={r.id} d={wallPath(r)} fill={theme.wall} fillRule="evenodd" />
          ))}
        {!lighting && <Surrounds floor={floor} theme={theme} />}
        {/* No wall between rooms open to each other: a dashed line where one ends and the other starts. */}
        <g pointerEvents="none" stroke={theme.ink} strokeOpacity={0.45} strokeWidth={1.2} strokeDasharray="7 5">
          {floor.rooms.flatMap((r) =>
            (r.openEdges ?? []).map((i) => {
              const a = r.points[i]
              const b = r.points[(i + 1) % r.points.length]
              if (!a || !b) return null
              // Drawn the same way round from either room, so the dashes fall in the same places.
              const [p, q] = a.x < b.x - 0.01 || (Math.abs(a.x - b.x) <= 0.01 && a.y < b.y) ? [a, b] : [b, a]
              return <line key={`${r.id}-${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} vectorEffect="non-scaling-stroke" />
            }),
          )}
        </g>
      </g>
      <g opacity={lighting ? 0.22 : 1} pointerEvents={lighting ? 'none' : undefined}>
        {furniture.map((s) => (
          <SymbolGraphic key={s.id} sym={s} rooms={floor.rooms} theme={theme} forPrint={forPrint} faded={fade(s)} columns={s.type === 'shower' ? columns : undefined} panel={s.type === PANEL ? panelBuilt(s, floor) : undefined} fitted={FITTED.has(s.type) ? fittedBuilt(s, floor) : undefined} run={flueRun(s, floor.rooms)} />
        ))}
      </g>
      {/* In the ceiling plan, beams under the gypsum boxes and wall items, all of each one pickable (the furniture's faded). */}
      {lighting && (
        <g>
          {beams.map((s) => (
            <SymbolGraphic key={s.id} sym={s} rooms={floor.rooms} theme={theme} forPrint={forPrint} faded={fade(s)} />
          ))}
        </g>
      )}
      {lighting && (
        <g>
          {boxes.map((s) => (
            <SymbolGraphic key={s.id} sym={s} rooms={floor.rooms} theme={theme} forPrint={forPrint} faded={fade(s)} />
          ))}
        </g>
      )}
      <g>
        {floor.symbols
          .filter((s) => s.wall)
          .map((s) => (
            <SymbolGraphic key={s.id} sym={s} rooms={floor.rooms} theme={theme} forPrint={forPrint} faded={fade(s)} />
          ))}
      </g>
      <Thresholds floor={floor} theme={theme} fade={fade} />
      {/*
        Beams overhead: dashed, over what's on the floor, as plans draw what's overhead, picked by their outline and centre
        line so what's under them still can be; the picked one anywhere in it (to drag it), lights, labels and dimensions
        still over it. (In the ceiling plan, below.)
      */}
      {!lighting && (
        <g>
          {beams.map((s) => (
            <SymbolGraphic key={s.id} sym={s} rooms={floor.rooms} theme={theme} forPrint={forPrint} faded={fade(s)} edges={s.id !== selected} />
          ))}
        </g>
      )}
      {lighting && (
        <g opacity={fadedSet.has('Lighting') ? FADE : undefined} pointerEvents={fadedSet.has('Lighting') ? 'none' : undefined}>
          {coves.map((s) => {
            const room = roomById.get(s.room!)
            return room ? <CoveLight key={s.id} sym={s} room={ceilingRoom(room, floor)} scale={scale} forPrint={forPrint} /> : null
          })}
        </g>
      )}
      <g opacity={lighting ? 1 : 0.85}>
        {fixtures.map((s) => (
          <SymbolGraphic key={s.id} sym={s} rooms={floor.rooms} theme={theme} forPrint={forPrint} faded={fade(s)} />
        ))}
      </g>
      {lighting && (
        <g opacity={fadedSet.has('Lighting') ? FADE : undefined} pointerEvents={fadedSet.has('Lighting') ? 'none' : undefined}>
          <BuiltInLights floor={floor} lights={floor.symbols.filter((s) => s.led && !isFixture(s))} scale={scale} theme={theme} forPrint={forPrint} />
        </g>
      )}
      {lighting && (
        <g opacity={fadedSet.has('Lighting') ? FADE : undefined}>
          <Wiring floor={floor} scale={scale} activeSwitch={activeSwitch} />
        </g>
      )}
      {showLabels && (
        <g>
          {floor.rooms.map((r) => (
            <RoomLabels
              key={r.id}
              room={r}
              units={units}
              theme={theme}
              scale={scale}
              showWallLengths={showWallLengths && !lighting}
              showAreas={showAreas}
            />
          ))}
          {lighting && <SwitchLabels floor={floor} scale={scale} theme={theme} forPrint={forPrint} />}
        </g>
      )}
      {showDimensions && (
        <g opacity={fadedSet.has('Dimensions') ? FADE : undefined} pointerEvents={fadedSet.has('Dimensions') ? 'none' : undefined}>
          {(floor.dimensions ?? []).map((d) => (
            <DimensionGraphic key={d.id} d={d} units={units} scale={scale} theme={theme} forPrint={forPrint} />
          ))}
        </g>
      )}
    </g>
  )
}
