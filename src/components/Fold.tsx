import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * What's in a fold, opening and closing smoothly to its own height. Put away, it isn't there at all (nor found by a
 * screen reader or the Tab key while it closes).
 */
export function Fold({ open, className, children }: { open: boolean; className?: string; children: ReactNode }) {
  // There (at no height) a moment before it opens, and until it's closed.
  const [there, setThere] = useState(open)
  const [wide, setWide] = useState(open)
  if (open && !there) setThere(true)
  if (!open && wide) setWide(false)
  useEffect(() => {
    if (!open) {
      // (In case its closing is never told of: motion turned off, or the panel out of sight.)
      const done = setTimeout(() => setThere(false), 320)
      return () => clearTimeout(done)
    }
    let next = requestAnimationFrame(() => (next = requestAnimationFrame(() => setWide(true))))
    return () => cancelAnimationFrame(next)
  }, [open])
  if (!there) return null
  return (
    <div
      inert={!open}
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-250 ease-out motion-reduce:transition-none',
        wide ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
