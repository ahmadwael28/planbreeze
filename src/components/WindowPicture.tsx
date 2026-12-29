import { frameOf } from '@/model/symbols'
import type { PlanSymbol } from '@/model/types'
import { WINDOW_BAR, WINDOW_FRAME, windowPanes } from '@/model/windows'
import type { WindowPane } from '@/model/windows'
import { shade } from './shade'

const SASH = 3.5
const METAL = '#8b8f94'

/** A pane, in the picture's own frame (y down): its sash round its glass, and its fan, or the handle that opens it. */
function Pane({ p, frame, glass }: { p: WindowPane; frame: string; glass: string }) {
  const [w, h] = [p.x1 - p.x0, p.y1 - p.y0]
  const [x, y] = [(p.x0 + p.x1) / 2, -(p.y0 + p.y1) / 2]
  const fan = Math.min(w, h) / 2 - SASH - 0.8
  return (
    <g>
      <rect x={p.x0} y={-p.y1} width={w} height={h} fill={frame} stroke={shade(frame, -0.3)} strokeWidth={0.5} />
      <rect x={p.x0 + SASH} y={-p.y1 + SASH} width={w - 2 * SASH} height={h - 2 * SASH} fill={glass} stroke={shade(frame, -0.3)} strokeWidth={0.4} />
      {p.fan && (
        <g fill="none" stroke="#f2f2ef" strokeWidth={0.7}>
          <circle cx={x} cy={y} r={fan} fill="#2c2d2f" strokeWidth={1.4} />
          <circle cx={x} cy={y} r={fan * 0.55} />
          {[45, 135].map((a) => (
            <line key={a} x1={x - fan} y1={y} x2={x + fan} y2={y} transform={`rotate(${a} ${x} ${y})`} />
          ))}
        </g>
      )}
      {p.hinge === 'bottom' && <rect x={x - 5.5} y={-p.y1 + SASH / 2 - 0.8} width={11} height={1.6} rx={0.8} fill={METAL} />}
      {(p.hinge === 'left' || p.hinge === 'right') && p.meets !== 'under' && <rect x={(p.hinge === 'left' ? p.x1 - SASH / 2 : p.x0 + SASH / 2) - 0.8} y={y - 5.5} width={1.6} height={11} rx={0.8} fill={METAL} />}
    </g>
  )
}

/** A hinged window from inside: its frame, the rail and posts in it, and its panes, drawn from the model (see model/windows). */
export function WindowPicture({ sym }: { sym: PlanSymbol }) {
  const [w, h] = [sym.width, sym.height]
  const frame = frameOf(sym)?.hex ?? '#f5f5f4'
  const panes = windowPanes(sym)
  const glass = sym.frosted ? '#d5dde0' : '#bcd6e6'
  return (
    <svg viewBox={`${-w / 2 - 6} ${-h - 2} ${w + 12} ${h + 8}`} className="h-32 w-full rounded-md bg-muted/60 p-1" aria-hidden="true">
      <g transform={sym.flipX ? 'scale(-1 1)' : undefined}>
        <rect x={-w / 2} y={-h} width={w} height={h} fill={frame} stroke={shade(frame, -0.35)} strokeWidth={0.8} />
        {sym.divided && <rect x={-w / 2 + WINDOW_FRAME} y={-panes[0].y1 - WINDOW_BAR} width={w - 2 * WINDOW_FRAME} height={WINDOW_BAR} fill={shade(frame, -0.06)} />}
        {panes.map((p, i) => (
          <Pane key={i} p={p} frame={frame} glass={glass} />
        ))}
        <rect x={-w / 2 - 4} y={0} width={w + 8} height={3} rx={0.6} fill="#eceae6" stroke="#b9b6b0" strokeWidth={0.5} />
      </g>
    </svg>
  )
}
