/**
 * How designing with an AI agent looks: its colors, always on the move (the styles are in index.css, under "AI").
 * They move by `transform` and `opacity` alone, so the browser's compositor does it all: nothing's laid out or painted
 * again, and the 3D view keeps its frames. (Not so `AiDemo`, which is only ever in a dialog.) They hold still in 3D,
 * behind a dialog, and for who'd rather have less motion.
 */
import { useEffect, useId, useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { t } from '@/i18n'
import { useAgent } from '@/agent/link'
import { cn } from '@/lib/utils'

const STAR = 'M12 1.5c.7 6.1 4.4 9.8 10.5 10.5-6.1.7-9.8 4.4-10.5 10.5C11.3 16.4 7.6 12.7 1.5 12 7.6 11.3 11.3 7.6 12 1.5z'

/** The mark: a star and a small one by it, twinkling in turn. `plain`: in the color of the text, on a colored button. */
export function AiMark({ className, plain }: { className?: string; plain?: boolean }) {
  const id = useId()
  const fill = plain ? 'currentColor' : `url(#${id})`
  return (
    <span className={cn('ai-mark relative inline-block size-4.5 shrink-0', className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="absolute bottom-0 left-0 size-[86%]!">
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.1" stopColor="var(--ai-blue)" />
          <stop offset="0.5" stopColor="var(--ai-violet)" />
          <stop offset="0.9" stopColor="var(--ai-pink)" />
        </linearGradient>
        <path d={STAR} fill={fill} />
      </svg>
      <svg viewBox="0 0 24 24" className="absolute top-0 right-0 size-[44%]!">
        <path d={STAR} fill={plain ? 'currentColor' : 'var(--ai-coral)'} />
      </svg>
    </span>
  )
}

/** The colors going round something's edge, with a soft glow behind it. In a box that's `relative isolate`. */
function Edge({ still }: { still?: boolean }) {
  return (
    <>
      <span className="ai-glow" aria-hidden />
      <span className={cn('ai-ring', still && 'ai-still')} aria-hidden>
        <span />
      </span>
    </>
  )
}

type AiButtonProps = {
  /** Filled with the colors, for what to press; or only edged with them. */
  filled?: boolean
  /** The edge doesn't turn; or it does wherever it is (`false`), as there's work going on. */
  still?: boolean
  href?: string
  download?: string
  children: ReactNode
} & Omit<ComponentProps<'button'>, 'children'>

/** A button in the AI's colors; a link, with an `href`. */
export function AiButton({ filled, still, className, children, ...props }: AiButtonProps) {
  const Tag = (props.href ? 'a' : 'button') as 'button'
  return (
    <Tag
      {...(!props.href && { type: 'button' as const })}
      {...props}
      data-live={still === false}
      className={cn(
        'ai-button relative isolate inline-flex h-9 shrink-0 items-center justify-center rounded-full p-[1.5px] text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <Edge still={still} />
      <span className={cn('ai-face flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-3 [&_svg:not([class*=size-])]:size-4', filled ? 'ai-filled' : 'bg-background')}>
        {children}
      </span>
    </Tag>
  )
}

/** Clouds of the colors drifting about, to lay behind something: in a box that's `relative isolate overflow-hidden`. */
export function AiAurora({ className }: { className?: string }) {
  return (
    <span className={cn('ai-aurora', className)} aria-hidden>
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}

/** A ball of the colors, turning on itself: an agent that's there, or on its way. */
export function AiOrb({ className }: { className?: string }) {
  return (
    <span className={cn('relative isolate grid size-12 shrink-0 place-items-center rounded-full', className)} aria-hidden>
      <span className="ai-glow" />
      <span className="ai-orb">
        <span />
        <span />
      </span>
      <AiMark plain className="size-[46%] text-white" />
    </span>
  )
}

// ---------------------------------------------------------------------------
// Asked for in words, and there on the plan

/** A piece of a small plan: a room, or something in one (`tint`: which of the colors). */
interface Piece {
  x: number
  y: number
  w: number
  h: number
  room?: boolean
  round?: boolean
  tint: 'blue' | 'violet' | 'pink' | 'coral' | 'cyan'
}

const FLAT: Piece[] = [
  { x: 4, y: 4, w: 52, h: 42, room: true, tint: 'blue' },
  { x: 56, y: 4, w: 32, h: 27, room: true, tint: 'coral' },
  { x: 88, y: 4, w: 28, h: 27, room: true, tint: 'cyan' },
  { x: 56, y: 31, w: 60, h: 15, room: true, tint: 'violet' },
  { x: 4, y: 46, w: 54, h: 30, room: true, tint: 'pink' },
  { x: 58, y: 46, w: 58, h: 30, room: true, tint: 'violet' },
  { x: 8, y: 8, w: 9, h: 28, tint: 'blue' },
  { x: 24, y: 16, w: 12, h: 12, round: true, tint: 'blue' },
  { x: 59, y: 7, w: 26, h: 6, tint: 'coral' },
  { x: 92, y: 7, w: 9, h: 9, tint: 'cyan' },
  { x: 7, y: 52, w: 20, h: 18, tint: 'pink' },
  { x: 92, y: 52, w: 20, h: 18, tint: 'violet' },
]
const BEDROOM: Piece[] = [
  { x: 14, y: 4, w: 92, h: 72, room: true, tint: 'violet' },
  { x: 42, y: 8, w: 36, h: 40, tint: 'violet' },
  { x: 45, y: 10, w: 13, h: 8, tint: 'pink' },
  { x: 62, y: 10, w: 13, h: 8, tint: 'pink' },
  { x: 31, y: 8, w: 9, h: 9, tint: 'coral' },
  { x: 80, y: 8, w: 9, h: 9, tint: 'coral' },
  { x: 18, y: 62, w: 44, h: 10, tint: 'blue' },
  { x: 86, y: 54, w: 15, h: 15, round: true, tint: 'cyan' },
]
const KITCHEN: Piece[] = [
  { x: 14, y: 4, w: 92, h: 72, room: true, tint: 'coral' },
  { x: 18, y: 8, w: 84, h: 11, tint: 'coral' },
  { x: 18, y: 19, w: 11, h: 40, tint: 'coral' },
  { x: 42, y: 34, w: 44, h: 16, tint: 'pink' },
  { x: 46, y: 54, w: 8, h: 8, round: true, tint: 'violet' },
  { x: 60, y: 54, w: 8, h: 8, round: true, tint: 'violet' },
  { x: 74, y: 54, w: 8, h: 8, round: true, tint: 'violet' },
  { x: 62, y: 10, w: 12, h: 7, tint: 'cyan' },
]

const examples = () => [
  { says: t('Design a two-bedroom flat, 90 m²'), plan: FLAT },
  { says: t('Furnish the bedroom in oak'), plan: BEDROOM },
  { says: t('Add an island to the kitchen'), plan: KITCHEN },
]

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const TYPING = 48
const RESTING = 2600

/** Something's asked for, letter by letter, and drawn as it's asked: what an agent does here, at a glance. */
export function AiDemo({ className }: { className?: string }) {
  const [list] = useState(examples)
  const [still] = useState(calm)
  const [now, setNow] = useState({ which: 0, typed: still ? Infinity : 0 })
  const { says, plan } = list[now.which]
  const letters = Array.from(says)
  const done = now.typed >= letters.length
  useEffect(() => {
    if (still) return
    const id = setTimeout(
      () => setNow(({ which, typed }) => (done ? { which: (which + 1) % list.length, typed: 0 } : { which, typed: typed + 1 })),
      done ? RESTING : TYPING,
    )
    return () => clearTimeout(id)
  }, [now, done, still, list])
  const drawn = done ? plan.length : Math.floor((now.typed / letters.length) * plan.length)
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)} aria-hidden>
      <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-foreground/10 bg-background/80 px-3.5 text-[13px] shadow-sm">
        <AiMark className="size-4" />
        <span className="min-w-0 truncate">
          {letters.slice(0, now.typed).join('')}
          <span className={cn('ms-0.5 inline-block h-3.5 w-0.5 translate-y-0.5 rounded-full bg-[var(--ai-violet)]', done && 'ai-caret')} />
        </span>
      </div>
      <svg viewBox="0 0 120 80" className="h-20 w-30 shrink-0">
        {plan.map((p, i) => (
          <rect
            key={`${now.which}-${i}`}
            x={p.x}
            y={p.y}
            width={p.w}
            height={p.h}
            rx={p.room ? 1 : p.round ? p.w / 2 : 1.8}
            className="ai-piece"
            data-shown={i < drawn}
            style={{
              fill: `color-mix(in oklch, var(--ai-${p.tint}) ${p.room ? 16 : 55}%, var(--background))`,
              stroke: p.room ? 'color-mix(in oklch, var(--foreground) 72%, transparent)' : `color-mix(in oklch, var(--ai-${p.tint}) 80%, var(--foreground))`,
              strokeWidth: p.room ? 2.2 : 0.8,
            }}
          />
        ))}
      </svg>
    </div>
  )
}

// ---------------------------------------------------------------------------
// At work

/** An agent's at work: from its first call until a little after the last, as many take no time at all. */
export function useWorking() {
  const [working, setWorking] = useState(false)
  useEffect(() => {
    let ends = 0
    const stop = useAgent.subscribe(({ doing, phase }) => {
      if (doing) {
        clearTimeout(ends)
        ends = 0
        setWorking(true)
      } else if (phase === 'off') setWorking(false)
      else ends ||= window.setTimeout(() => ((ends = 0), setWorking(false)), 2500)
    })
    return () => {
      stop()
      clearTimeout(ends)
    }
  }, [])
  return working
}

/** The colors running round the plan (or the 3D view) while an agent works in it. */
export function AiWorking() {
  const working = useWorking()
  const [there, setThere] = useState(false)
  if (working && !there) setThere(true)
  if (!there) return null
  return (
    <div className="ai-working" data-on={working} onTransitionEnd={() => !working && setThere(false)} aria-hidden>
      <span>
        <i />
      </span>
      <span>
        <i />
      </span>
      <span>
        <i />
      </span>
      <span>
        <i />
      </span>
    </div>
  )
}
