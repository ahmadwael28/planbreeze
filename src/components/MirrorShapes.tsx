import { t } from '@/i18n'
import type { MirrorShape } from '@/model/types'
import { cn } from '@/lib/utils'

/** A mirror's shape as a small icon, for choosing it. */
function MirrorIcon({ shape }: { shape: MirrorShape }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 }
  return (
    <svg viewBox="0 0 20 20" className="size-5">
      {shape === 'rect' && <rect x={4} y={3} width={12} height={14} rx={0.5} {...p} />}
      {shape === 'rounded' && <rect x={4} y={3} width={12} height={14} rx={3} {...p} />}
      {shape === 'round' && <circle cx={10} cy={10} r={7} {...p} />}
      {shape === 'oval' && <ellipse cx={10} cy={10} rx={5.5} ry={7.5} {...p} />}
      {shape === 'arch' && <path d="M4.5 17.5 V9 A5.5 5.5 0 0 1 15.5 9 V17.5 Z" {...p} />}
      {shape === 'cut' && <path d="M7 3 H13 L16 6 V14 L13 17 H7 L4 14 V6 Z" {...p} />}
      {shape === 'pill' && <rect x={5.5} y={2.5} width={9} height={15} rx={4.5} {...p} />}
    </svg>
  )
}

const MIRROR_SHAPES: [MirrorShape, string][] = [
  ['rect', 'Rectangle'],
  ['rounded', 'Rounded'],
  ['cut', 'Cut corners'],
  ['round', 'Round'],
  ['oval', 'Oval'],
  ['arch', 'Arch'],
  ['pill', 'Pill'],
]

/** What a mirror's shape is called (for `t`). */
export const mirrorName = (shape: MirrorShape) => MIRROR_SHAPES.find(([s]) => s === shape)?.[1] ?? 'Rectangle'

/** A mirror's shape, chosen by its picture. */
export function MirrorShapes({ id, value, onChange }: { id?: string; value: MirrorShape; onChange: (shape: MirrorShape) => void }) {
  return (
    <div id={id} role="radiogroup" className="flex flex-wrap gap-1.5">
      {MIRROR_SHAPES.map(([shape, name]) => {
        const on = value === shape
        return (
          <button
            key={shape}
            type="button"
            role="radio"
            aria-checked={on}
            title={t(name)}
            aria-label={t(name)}
            onClick={() => onChange(shape)}
            className={cn('grid size-8 place-items-center rounded-md border text-muted-foreground transition-colors hover:text-foreground', on && 'border-primary bg-primary/10 text-primary hover:text-primary')}
          >
            <MirrorIcon shape={shape} />
          </button>
        )
      })}
    </div>
  )
}
