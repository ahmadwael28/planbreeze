import { useId, useMemo } from 'react'
import { STRIP } from '@/model/joinery'
import { CORNICE, facePieces, LIP, panelBuilt } from '@/model/panelling'
import type { PanelBuilt, PanelPart } from '@/model/panelling'
import { newFloor, newRoom } from '@/model/project'
import type { Floor, PlanSymbol } from '@/model/types'
import { shade } from './shade'

/** The wall a picture's panelling is on: this wide, this high (cm). */
const [W, H] = [320, 240]

/** A wall of its own for an item to be pictured on. */
function onAWall(sym: PlanSymbol): { floor: Floor; sym: PlanSymbol } {
  const floor = newFloor('')
  floor.height = H
  const room = newRoom(floor, [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: 300 }, { x: 0, y: 300 }], 10)
  const at = { ...sym, id: 'picture', x: W / 2, y: sym.depth / 2, rotation: 0, wall: undefined, flipX: false, flipY: false }
  return { floor: { ...floor, rooms: [room], symbols: [at] }, sym: at }
}

/** One part of a panelling, seen from the front. */
function Part({ part, built }: { part: PanelPart; built: PanelBuilt }) {
  const f = part.face
  const hex = f.stuff.hex
  // (Slats this small would only be a blur: every other one's drawn, twice as wide.)
  const fine = !!f.slats && f.slats.slat + f.slats.gap < 5
  const pieces = facePieces(part, built.lines).filter((_, i) => !fine || i % 2 === 0)
  return (
    <>
      {part.pieces.map((p, i) => (
        <rect key={i} x={p.x0} y={-p.y1} width={p.x1 - p.x0} height={p.y1 - p.y0} fill={f.slats ? shade(hex, f.slats.round ? -0.18 : -0.62) : f.look === 'strips' ? f.metal.hex : shade(hex, -0.3)} />
      ))}
      {pieces.map((p, i) => {
        const soft = f.look === 'channels' || f.look === 'squares'
        const [w, h] = [Math.max(0.4, p.x1 - p.x0 - (f.slats || f.look === 'strips' ? 0 : 0.8)) * (fine && !f.across ? 2 : 1), Math.max(0.4, p.y1 - p.y0) * (fine && f.across ? 2 : 1)]
        return (
          <g key={i}>
            <rect x={p.x0} y={-p.y0 - h} width={w} height={h} rx={soft ? 3 : 0} fill={f.slats ? hex : shade(hex, (i % 2) * 0.03)} />
            {f.look === 'frames' && w > 20 && h > 20 && <rect x={p.x0 + 8} y={-p.y0 - h + 8} width={w - 16} height={h - 16} fill="none" stroke={shade(hex, -0.24)} strokeWidth={1.6} />}
            {f.look === 'stone' && <path d={`M${p.x0 + w * 0.2},${-p.y1} q${w * 0.2},${h * 0.4} ${w * 0.05},${h * 0.62} t${w * 0.3},${h * 0.38}`} fill="none" stroke={shade(hex, -0.2)} strokeWidth={1} opacity={0.6} />}
          </g>
        )
      })}
    </>
  )
}

/** A panelling seen from the front: its parts, ledge, headboard and lights, as built. */
export function PanelPicture({ sym }: { sym: PlanSymbol }) {
  const id = useId()
  const b = useMemo(() => {
    const on = onAWall(sym)
    return panelBuilt(on.sym, on.floor)
  }, [sym])
  const head = b.head
  return (
    <svg viewBox={`${-W / 2} ${-H} ${W} ${H + 8}`} className="block w-full" aria-hidden>
      <defs>
        <linearGradient id={`${id}up`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#fff1cf" stopOpacity="0.95" />
          <stop offset="0.3" stopColor="#ffdf9e" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffd98f" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}down`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff1cf" stopOpacity="0.95" />
          <stop offset="0.3" stopColor="#ffdf9e" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffd98f" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}soft`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <rect x={-W / 2} y={-H} width={W} height={H} fill="#e9e2d6" />
      {b.glows.filter((g) => g.id === 'edges').map((g, i) => (
        <rect key={i} x={g.of.x0 - 9} y={-g.of.y1 - 9} width={g.of.x1 - g.of.x0 + 18} height={g.of.y1 - g.of.y0 + 9} fill="#ffe2a4" filter={`url(#${id}soft)`} />
      ))}
      {b.parts.map((p, i) => (
        <Part key={i} part={p} built={b} />
      ))}
      {b.boards.map((q, i) => (
        <rect key={i} x={q.x0} y={-q.y - (q.lip ? LIP : 0)} width={q.x1 - q.x0} height={q.lip ? LIP + 2 : 2.4} fill={shade(b.trim.hex, 0.08)} />
      ))}
      {b.lines.map((l, i) =>
        l.axis === 'y' ? (
          <g key={i}>
            <rect x={l.x - 7} y={-l.y - l.len / 2} width={14} height={l.len} fill="#ffe2a4" opacity={0.4} filter={`url(#${id}soft)`} />
            <rect x={l.x - STRIP} y={-l.y - l.len / 2} width={STRIP * 2} height={l.len} fill="#fff6df" />
          </g>
        ) : l.way[1] > 0 ? (
          <rect key={i} x={l.x - l.len / 2} y={-l.y - 62} width={l.len} height={60} fill={`url(#${id}up)`} />
        ) : (
          <rect key={i} x={l.x - l.len / 2} y={-l.y + 1} width={l.len} height={60} fill={`url(#${id}down)`} />
        ),
      )}
      {b.cornice.map((c, i) => (
        <rect key={i} x={c.x0} y={-c.y} width={c.x1 - c.x0} height={CORNICE.h} fill={shade(b.trim.hex, 0.05)} />
      ))}
      {head && (
        <g>
          {b.glows.some((g) => g.id === 'head') && <rect x={head.x0 - 6} y={-head.y1 - 6} width={head.x1 - head.x0 + 12} height={head.y1 - head.y0} fill="#ffe2a4" filter={`url(#${id}soft)`} />}
          {Array.from({ length: head.n }, (_, i) => {
            const w = (head.x1 - head.x0) / head.n
            return <rect key={i} x={head.x0 + i * w + 0.5} y={-head.y1} width={w - 1} height={head.y1 - head.y0} rx={head.stuff.kind === 'wood' ? 1 : 4} fill={shade(head.stuff.hex, (i % 2) * 0.05)} />
          })}
          {/* The bed, so it's seen how high it all is. */}
          <rect x={head.x0 + 4} y={-52} width={head.x1 - head.x0 - 8} height={40} rx={7} fill="#f6f3ee" />
          <rect x={head.x0 + 4} y={-20} width={head.x1 - head.x0 - 8} height={14} rx={2} fill="#cdbfa9" />
        </g>
      )}
      <rect x={-W / 2} y={0} width={W} height={8} fill="#c9b395" />
    </svg>
  )
}

