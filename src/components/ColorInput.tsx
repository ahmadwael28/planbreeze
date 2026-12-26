import { useEffect, useRef, useState } from 'react'

/**
 * The browser's own color picker. Dragging about in it gives a color for every move of the pointer, far more than there
 * are pictures drawn, and each would be a change to the plan with everything redrawn for it, one after another long after
 * the drag: so the plan's given only the latest, once a frame. (The input itself follows at once.)
 *
 * `onChange` gets each, `first` true for the first of a pick (one undo step for all of it); `onPicked` the one it's left at.
 */
export function ColorInput({
  value,
  onChange,
  onPicked,
  className,
  'aria-label': label,
}: {
  value: string
  onChange: (color: string, first: boolean) => void
  onPicked?: (color: string) => void
  className?: string
  'aria-label': string
}) {
  const input = useRef<HTMLInputElement>(null)
  const started = useRef(false)
  /** What the picker's at, until the plan has it. */
  const [at, setAt] = useState<string | null>(null)
  const told = useRef({ onChange, onPicked })
  useEffect(() => {
    told.current = { onChange, onPicked }
  })
  const waiting = useRef<{ color: string; frame: number } | null>(null)
  const hand = useRef(() => {
    const w = waiting.current
    if (!w) return
    cancelAnimationFrame(w.frame)
    waiting.current = null
    const first = !started.current
    started.current = true
    setAt(null)
    told.current.onChange(w.color, first)
  })
  // React's onChange is every move in the picker; the input's own change event is the color it's left at.
  useEffect(() => {
    const el = input.current
    const give = hand.current
    if (!el) return
    const done = () => {
      give()
      told.current.onPicked?.(el.value)
    }
    el.addEventListener('change', done)
    return () => {
      el.removeEventListener('change', done)
      // Closed by picking something else: the last color still counts.
      give()
    }
  }, [])
  return (
    <input
      ref={input}
      type="color"
      aria-label={label}
      className={className}
      value={at ?? value}
      onFocus={() => (started.current = false)}
      onPointerDown={() => (started.current = false)}
      onChange={(e) => {
        const color = e.target.value
        setAt(color)
        if (waiting.current) waiting.current.color = color
        else waiting.current = { color, frame: requestAnimationFrame(hand.current) }
      }}
    />
  )
}
