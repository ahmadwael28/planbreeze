import { useId } from 'react'
import { frameOf } from '@/model/symbols'
import { grown, insideOf, spotBuilt } from '@/model/spots'
import type { Outline } from '@/model/spots'
import type { PlanSymbol } from '@/model/types'
import { shade } from './shade'

const box = (o: Outline) => ({ x: o.x - o.a, y: o.y - o.b, width: o.a * 2, height: o.b * 2, rx: Math.min(o.r, o.a, o.b) })

/** A spotlight lit, from right under it: drawn from what it's made of (`spotBuilt`). A surface-mounted one's seen from the side. */
export function SpotPicture({ sym }: { sym: PlanSymbol }) {
  const id = useId()
  const b = spotBuilt(sym)
  const frame = frameOf(sym)?.hex ?? '#fafafa'
  const inside = insideOf(sym, frame)
  const wide = Math.max(13, b.whole.a * 2 + 5)
  const high = wide * 0.75
  const metal = (hex: string, k: string) => (
    <linearGradient id={`${id}${k}`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor={shade(hex, 0.25)} />
      <stop offset="0.55" stopColor={hex} />
      <stop offset="1" stopColor={shade(hex, -0.22)} />
    </linearGradient>
  )
  if (b.kind === 'surface') {
    const [w, h] = [b.whole.a * 2, Math.min(sym.height, high * 0.6)]
    const top = -high / 2 + 1.6
    return (
      <svg viewBox={`${-wide / 2} ${-high / 2} ${wide} ${high}`} className="block w-full" aria-hidden>
        <defs>
          <linearGradient id={`${id}f`}>
            <stop offset="0" stopColor={shade(frame, -0.25)} />
            <stop offset="0.35" stopColor={shade(frame, 0.2)} />
            <stop offset="1" stopColor={shade(frame, -0.3)} />
          </linearGradient>
          <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffdf9e" stopOpacity="0.95" />
            <stop offset="1" stopColor="#ffdf9e" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x={-wide / 2} y={-high / 2} width={wide} height={high} fill="#c9c5bd" />
        <rect x={-wide / 2} y={-high / 2} width={wide} height={1.6} fill="#f4f2ee" />
        {b.lamps.map((l, i) => (
          <path key={i} d={`M${l.mouth.x - l.mouth.a},${top + h} l${-w * 0.25},${high} h${l.mouth.a * 2 + w * 0.5} l${-w * 0.25},${-high} z`} fill={`url(#${id}l)`} />
        ))}
        <rect x={-w / 2} y={top} width={w} height={h} fill={`url(#${id}f)`} stroke={shade(frame, -0.4)} strokeWidth={0.12} />
      </svg>
    )
  }
  return (
    <svg viewBox={`${-wide / 2} ${-high / 2} ${wide} ${high}`} className="block w-full" aria-hidden>
      <defs>
        {metal(frame, 'f')}
        {metal(inside, 'i')}
        <radialGradient id={`${id}l`}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#fff1cf" />
          <stop offset="1" stopColor="#ffd98f" />
        </radialGradient>
        <radialGradient id={`${id}d`}>
          <stop offset="0.45" stopColor="#000" stopOpacity={b.kind === 'deep' || b.kind === 'pinhole' ? 0.5 : 0.22} />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={-wide / 2} y={-high / 2} width={wide} height={high} fill="#dedbd4" />
      {b.frame ? (
        <>
          <rect {...box({ ...b.whole, x: 0.25, y: 0.35 })} fill="#000" opacity={0.18} />
          <rect {...box(b.whole)} fill={`url(#${id}f)`} stroke={shade(frame, -0.35)} strokeWidth={0.12} />
        </>
      ) : (
        // Plastered in: its hole's edge, and nothing round it.
        b.cuts.map((c, i) => <rect key={i} {...box(grown(c, 0.16))} fill="#f7f5f1" />)
      )}
      {b.plate && <rect {...box(b.plate.outer)} fill={`url(#${id}i)`} stroke="#000" strokeOpacity={0.35} strokeWidth={0.15} />}
      {b.lamps.map(({ mouth, face }, i) => {
        // An adjustable one's lamp, turned: narrower, and off to the front.
        const lean = b.kind === 'tilting' ? Math.max(0.35, b.tilt / 35) : 0
        const lamp = lean ? { ...face, y: face.y + mouth.b * 0.16 * lean, b: face.b * (1 - 0.3 * lean), r: Math.min(face.r, face.b) } : face
        return (
          <g key={i}>
            <rect {...box(mouth)} fill={lean ? '#2a2927' : `url(#${id}i)`} stroke="#000" strokeOpacity={0.35} strokeWidth={0.12} />
            {lean > 0 && <rect {...box({ ...lamp, a: mouth.a * 0.94, b: mouth.b * (0.96 - 0.22 * lean), r: mouth.r })} fill={`url(#${id}i)`} />}
            <rect {...box(mouth)} fill={`url(#${id}d)`} />
            {lamp.r > lamp.b * 0.5 ? <ellipse cx={lamp.x} cy={lamp.y} rx={lamp.a} ry={lamp.b} fill={`url(#${id}l)`} /> : <rect {...box(lamp)} fill={`url(#${id}l)`} />}
            {b.lid !== null && (
              <clipPath id={`${id}c`}>
                <rect x={mouth.x - mouth.a} y={mouth.y - mouth.b} width={mouth.a * 2} height={mouth.b + b.lid} />
              </clipPath>
            )}
            {b.lid !== null && <rect {...box(mouth)} fill={`url(#${id}${b.frame ? 'f' : 'i'})`} stroke={shade(frame, -0.35)} strokeWidth={0.15} clipPath={`url(#${id}c)`} />}
          </g>
        )
      })}
    </svg>
  )
}
