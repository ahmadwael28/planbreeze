import { useId } from 'react'
import { bladeAt, BLADES, fanBuilt, hubOf, OPENING } from '@/model/fans'
import type { FanBuilt, Fanned, FanKind } from '@/model/fans'

const [WHITE, SHADE, LINE, DARK] = ['#f6f6f3', '#d2d2cd', '#9a9b98', '#303134']

/** A blade's outline, its fan's blades reaching `reach`, turned `turn`. */
function blade(kind: FanKind, reach: number, turn: number) {
  const at = (u: number, s: number) => {
    const { r, a } = bladeAt(kind, u, s)
    return `${(Math.cos(a + turn) * r * reach).toFixed(2)},${(-Math.sin(a + turn) * r * reach).toFixed(2)}`
  }
  const steps = Array.from({ length: 9 }, (_, i) => i / 8)
  return `M${[...steps.map((u) => at(u, -1)), ...steps.map((u) => at(1, u * 2 - 1)), ...steps.map((u) => at(1 - u, 1))].join(' L')} Z`
}

/** An extractor fan from inside, in a picture whose y goes down: drawn from what it is (see model/fans), its middle at (x, y). */
export function FanFace({ fan, x, y }: { fan: FanBuilt; x: number; y: number }) {
  const id = useId()
  const half = fan.across / 2
  const reach = (fan.size / 2) * fan.scale
  const open = reach * OPENING
  const hub = reach * hubOf(fan.kind)
  const line = { stroke: LINE, strokeWidth: 0.25 }
  const turns = Array.from({ length: BLADES }, (_, i) => (i / BLADES) * Math.PI * 2 + Math.PI / 2)
  const inside = (
    <>
      <circle r={open} fill={DARK} />
      {turns.map((a) => (
        <path key={a} d={blade(fan.kind, reach, a)} fill={`url(#${id}b)`} {...line} strokeWidth={0.15} />
      ))}
      <circle r={hub} fill={`url(#${id}h)`} {...line} strokeWidth={0.15} />
    </>
  )
  const rim = 1.95 * fan.scale
  const grille = half - rim
  const bars = 11
  return (
    <g transform={`translate(${x} ${y})`} data-fan={fan.kind}>
      <defs>
        {/* (Lit from over its left.) */}
        <radialGradient id={`${id}h`} cx="0.36" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c4c5c2" />
        </radialGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f1f1ef" />
          <stop offset="1" stopColor="#bcbdbd" />
        </linearGradient>
        <radialGradient id={`${id}r`} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={half}>
          <stop offset={open / half} stopColor="#c2c2bd" />
          <stop offset={(open / half) * 0.45 + 0.55} stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9c9c4" />
        </radialGradient>
      </defs>
      {fan.kind === 'round' ? (
        <>
          <line y1={half - 0.5} y2={half + fan.cord} stroke={LINE} strokeWidth={0.35} />
          <circle cy={half + fan.cord} r={0.6 * fan.scale} fill={LINE} />
          <circle r={half} fill={`url(#${id}r)`} {...line} />
          {inside}
        </>
      ) : (
        <>
          <rect x={-half} y={-half} width={2 * half} height={2 * half} rx={1.4 * fan.scale} fill={WHITE} {...line} strokeWidth={0.4} />
          <rect x={-grille} y={-grille} width={2 * grille} height={2 * grille} fill={SHADE} />
          {inside}
          {Array.from({ length: bars }, (_, i) => (
            <rect key={i} x={-grille} y={-grille + ((i + 0.3) * 2 * grille) / bars} width={2 * grille} height={(0.42 * 2 * grille) / bars} fill={WHITE} stroke={LINE} strokeWidth={0.08} />
          ))}
          {[-0.62, 0, 0.62].map((q) => (
            <rect key={q} x={q * grille - 0.3 * fan.scale} y={-grille} width={0.6 * fan.scale} height={2 * grille} fill={WHITE} stroke={LINE} strokeWidth={0.08} />
          ))}
          {[-1, 1].flatMap((a) => [-1, 1].map((b) => <circle key={`${a}${b}`} cx={a * (half - 1.15 * fan.scale)} cy={b * (half - 1.15 * fan.scale)} r={0.55 * fan.scale} fill="#85878a" />))}
        </>
      )}
    </g>
  )
}

/** Each kind of fan, to choose between them: a 20 cm one, in a bit of the window it's in. */
export function FanPicture({ kind }: { kind: FanKind }) {
  const sym: Fanned = { type: 'window', width: 100, height: 52, fan: 'left', ...(kind === 'square' && { fanOf: { kind } }) }
  const fan = fanBuilt(sym)!
  return (
    <svg viewBox={`${fan.x - 27} ${-fan.y - 18} 54 40`} className="block w-full rounded-md" aria-hidden>
      <rect x={fan.x - 27} y={-fan.y - 18} width={54} height={40} fill="#c3dae7" />
      {kind === 'square' && <rect x={fan.x - 16.5} y={-fan.y - 16.5} width={33} height={33} fill="#f0f0ee" stroke="#a9aaa8" strokeWidth={0.4} />}
      <FanFace fan={fan} x={fan.x} y={-fan.y} />
    </svg>
  )
}
