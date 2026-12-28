import { useId, useMemo } from 'react'
import { BASE_H, DRESSING, dressingBuilt, mediaBuilt, SIDE } from '@/model/fitted'
import type { Bay, Cabinet, Finish, Fitted } from '@/model/fitted'
import { rowOf } from '@/model/joinery'
import type { FaceOf } from '@/model/joinery'
import { mirrorCut } from '@/model/mirrors'
import type { MirrorShape, PlanSymbol } from '@/model/types'
import { shade } from './shade'

const DARK = '#262422'
const LIGHT = '#ffe2a4'

/** One front, x across and y up from the floor: its slats, frame or panel. */
function Front({ x, y, w, h, face, f, door }: { x: number; y: number; w: number; h: number; face: FaceOf; f: Finish; door?: 'left' | 'right' }) {
  const hex = face.stuff.hex
  const metal = f.metal === 'black' ? '#26272a' : '#b08d55'
  const row = face.slats ? rowOf(face, w) : null
  // (Fine slats would only be a blur: every other one's drawn, twice as wide.)
  const every = row && row.each + row.gap < 5 ? 2 : 1
  const at = door === 'left' ? x + 5 : door === 'right' ? x + w - 5 : x + w / 2
  const high = door ? y + h * 0.7 : y + h / 2
  return (
    <g>
      <rect x={x} y={-y - h} width={w} height={h} fill={row ? shade(hex, face.slats!.round ? -0.18 : -0.6) : hex} stroke={shade(hex, -0.28)} strokeWidth={0.6} />
      {row && Array.from({ length: Math.ceil(row.n / every) }, (_, i) => <rect key={i} x={x + row.from + i * every * (row.each + row.gap)} y={-y - h + 0.4} width={row.each * (row.gap ? every : 1.7)} height={h - 0.8} fill={hex} />)}
      {(face.look === 'frames' || face.look === 'cane') && w > 12 && h > 9 && <rect x={x + 4.5} y={-y - h + Math.min(4.5, h * 0.2)} width={w - 9} height={h - 2 * Math.min(4.5, h * 0.2)} fill={face.look === 'cane' ? '#dcc497' : 'none'} stroke={shade(hex, -0.25)} strokeWidth={1.2} />}
      {f.handle === 'knob' && <circle cx={at} cy={-high} r={1.9} fill={metal} />}
      {f.handle === 'bar' && (door ? <rect x={at - 0.9} y={-high - 6} width={1.8} height={16} rx={0.9} fill={metal} /> : <rect x={at - 8} y={-high - 0.9} width={16} height={1.8} rx={0.9} fill={metal} />)}
    </g>
  )
}

/** A cabinet with its left end at x: its base, its frame, and each of its sections. */
function Box({ c, x, f, lit }: { c: Cabinet; x: number; f: Finish; lit: boolean }) {
  const own: FaceOf = { ...f.front, look: 'panels', slats: undefined, stuff: c.id === 'slim' ? f.boards : f.body }
  const face = c.own || c.id === 'slim' ? own : f.front
  const h = c.y1 - c.y0
  const bay = (b: Bay, i: number) => {
    const [bx, w] = [x + b.x0 + 0.6, b.x1 - b.x0 - 1.2]
    if (b.kind === 'open' || b.kind === 'vent')
      return (
        <g key={i}>
          <rect x={bx + 1} y={-c.y1 + 1.6} width={w - 2} height={h - 3.2} fill={lit ? shade(f.body.hex, -0.12) : shade(f.body.hex, -0.45)} />
          {lit && <rect x={bx + 1} y={-c.y1 + 1.6} width={w - 2} height={h * 0.4} fill={LIGHT} opacity={0.6} />}
          {Array.from({ length: b.n }, (_, k) => <rect key={k} x={bx} y={-c.y0 - (h * (k + 1)) / (b.n + 1)} width={w} height={1.8} fill={f.body.hex} />)}
          {b.kind === 'vent' ? Array.from({ length: Math.floor(w / 5) }, (_, k) => <rect key={k} x={bx + 1.5 + k * 5} y={-c.y1 + 1} width={2.4} height={h - 2} fill={f.front.stuff.hex} />) : <rect x={bx + w * 0.2} y={-c.y0 - 9} width={w * 0.6} height={6.5} rx={1} fill={DARK} />}
        </g>
      )
    if (b.kind === 'door') return <Front key={i} x={bx} y={c.y0 + 0.8} w={w} h={h - 1.6} face={face} f={f} door={c.bays.length === 1 || i < c.bays.length / 2 ? 'right' : 'left'} />
    const each = (h - 1) / b.n
    return Array.from({ length: b.n }, (_, k) => <Front key={`${i}.${k}`} x={bx} y={c.y0 + 0.5 + k * each + 0.3} w={w} h={each - 0.6} face={face} f={f} />)
  }
  return (
    <g>
      {c.base === 'plinth' && <rect x={x + 2} y={-c.y0} width={c.w - 4} height={c.y0} fill={DARK} />}
      {c.base === 'legs' && [4, c.w - 6].map((l) => <rect key={l} x={x + l} y={-c.y0} width={2} height={c.y0} fill={f.metal === 'black' ? '#26272a' : '#a8874f'} />)}
      <rect x={x} y={-c.y1} width={c.w} height={h} fill={f.body.hex} stroke={shade(f.body.hex, -0.2)} strokeWidth={0.5} />
      {c.bays.map(bay)}
    </g>
  )
}

function Mirror({ shape, w, h, y, x, frame, light, soft }: { shape: MirrorShape; w: number; h: number; x: number; y: number; frame: string; light: string; soft: string }) {
  const piece = (grow: number, p: Record<string, unknown>) => {
    const [W, H] = [w + 2 * grow, h + 2 * grow]
    if (shape === 'round' || shape === 'oval') return <ellipse cx={x} cy={-y} rx={W / 2} ry={H / 2} {...p} />
    if (shape === 'arch') return <path d={`M${x - W / 2},${-y + H / 2} V${-y - H / 2 + W / 2} A${W / 2},${W / 2} 0 0 1 ${x + W / 2},${-y - H / 2 + W / 2} V${-y + H / 2} Z`} {...p} />
    if (shape === 'cut') {
      const c = mirrorCut(w, h) + grow * (2 - Math.SQRT2)
      const [l, r, a, b] = [x - W / 2, x + W / 2, -y - H / 2, -y + H / 2]
      return <path d={`M${l + c},${a} H${r - c} L${r},${a + c} V${b - c} L${r - c},${b} H${l + c} L${l},${b - c} V${a + c} Z`} {...p} />
    }
    return <rect x={x - W / 2} y={-y - H / 2} width={W} height={H} rx={shape === 'pill' ? W / 2 : shape === 'rounded' ? 9 : 1} {...p} />
  }
  const n = 5
  return (
    <g>
      {light === 'behind' && piece(9, { fill: LIGHT, filter: `url(#${soft})` })}
      {piece(0, { fill: '#c9d6dd', stroke: frame, strokeWidth: light === 'bulbs' ? 8 : 3 })}
      {light === 'bulbs' && [-1, 1].flatMap((s) => Array.from({ length: n }, (_, i) => <circle key={`${s}${i}`} cx={x + (s * w) / 2} cy={-y - h / 2 + 6 + ((h - 12) * i) / (n - 1)} r={2.8} fill="#fff3cf" stroke="#e8c98a" strokeWidth={0.6} />))}
      {light === 'in' && piece(-5, { fill: 'none', stroke: '#fff3cf', strokeWidth: 2 })}
    </g>
  )
}

const DRESSING_FROM = 38

/**
 * One of these from the front, as it's built. A corner dressing table opened out flat: its dressing side on the left, its
 * drawers on the right.
 */
export function FittedPicture({ sym }: { sym: PlanSymbol }) {
  const soft = useId()
  const b: Fitted = useMemo(() => (sym.type === DRESSING ? dressingBuilt(sym) : mediaBuilt(sym)), [sym])
  const f = b.finish
  const dressing = sym.type === DRESSING
  // Across the picture: along the dressing side from its free end to the corner, then along the drawer side.
  const [w, d, h] = [sym.width, sym.depth, sym.height]
  const across = dressing ? w + d - DRESSING_FROM : w
  const H = dressing ? 178 : 175
  const pad = 14
  const from = (c: Cabinet) => (c.turn ? d / 2 - c.at.z - c.w / 2 : dressing ? d - DRESSING_FROM + c.at.x + w / 2 - c.w / 2 : c.at.x + w / 2 - c.w / 2)
  const lights = new Set(b.lines.map((l) => l.id))
  const rects = dressing ? [{ x0: 0, x1: across, y: h }] : b.tops.map((t) => ({ x0: Math.min(...t.pts.map((p) => p.x)) + w / 2, x1: Math.max(...t.pts.map((p) => p.x)) + w / 2, y: t.y }))
  const t = b.tops[0].t
  return (
    <svg viewBox={`${-pad} ${-H} ${across + 2 * pad} ${H + 10}`} className="block w-full" aria-hidden>
      <defs>
        <filter id={soft} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <rect x={-pad} y={-H} width={across + 2 * pad} height={H} fill="#dcd2c1" />
      {b.back?.map((q) => (
        <g key={q.x0}>
          {lights.has('back') && <rect x={q.x0 + w / 2} y={-q.y1 - 10} width={q.x1 - q.x0} height={22} fill={LIGHT} filter={`url(#${soft})`} />}
          <rect x={q.x0 + w / 2} y={-q.y1} width={q.x1 - q.x0} height={q.y1 - q.y0} fill={shade(f.boards.hex, -0.06)} />
        </g>
      ))}
      {lights.has('under') && <rect x={4} y={-BASE_H[f.base] - 2} width={across - 8} height={BASE_H[f.base] + 2} fill={LIGHT} filter={`url(#${soft})`} />}
      {b.mirror && (
        <Mirror
          {...b.mirror}
          x={b.mirror.turn ? d / 2 - b.mirror.at.z : d - DRESSING_FROM + b.mirror.at.x + w / 2}
          frame={b.mirror.frame ? (b.mirror.frame.id === 'black' ? '#26272a' : b.mirror.frame.hex) : '#d9e1e6'}
          soft={soft}
        />
      )}
      {!dressing && (
        <g>
          <rect x={14} y={-168} width={Math.min(150, w * 0.52)} height={78} rx={1} fill="#141416" />
          {b.desk?.monitor && <rect x={b.desk.x + w / 2 - 27} y={-h - 44} width={54} height={31} rx={1} fill="#1f1f22" />}
        </g>
      )}
      {b.cabinets.map((c) => (
        <Box key={c.id} c={c} x={from(c)} f={f} lit={lights.has('bays')} />
      ))}
      {dressing
        ? b.boards.map((s, i) => <rect key={i} x={0.6} y={-s.y1} width={SIDE} height={s.y1} fill={f.boards.hex} />)
        : b.boards.map((s, i) => <rect key={i} x={s.x0 + w / 2} y={-s.y1} width={s.x1 - s.x0} height={s.y1} fill={f.boards.hex} />)}
      {b.legs.length > 0 && <rect x={5} y={-h} width={2.2} height={h} fill={f.metal === 'black' ? '#26272a' : '#a8874f'} />}
      {b.stool && (
        <g>
          <rect x={d / 2 - b.stool.z - 19} y={-46} width={38} height={10} rx={4} fill="#f3ede2" stroke="#d9d0c0" strokeWidth={0.6} />
          {b.stool.kind === 'round' ? <rect x={d / 2 - b.stool.z - 17} y={-36} width={34} height={36} fill={f.boards.hex} /> : [-14, 12].map((x) => <rect key={x} x={d / 2 - b.stool!.z + x} y={-36} width={2} height={36} fill={f.metal === 'black' ? '#26272a' : '#a8874f'} />)}
        </g>
      )}
      {rects.map((r, i) => (
        <rect key={i} x={r.x0} y={-r.y} width={r.x1 - r.x0} height={Math.max(t, 3)} rx={0.6} fill={f.top.hex} stroke={shade(f.top.hex, -0.2)} strokeWidth={0.5} />
      ))}
      <rect x={-pad} y={0} width={across + 2 * pad} height={10} fill="#c9b395" />
    </svg>
  )
}
