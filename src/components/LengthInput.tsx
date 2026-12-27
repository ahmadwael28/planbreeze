import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { t } from '@/i18n'
import { formatLength, formatSmall, isHuge, parseLength } from '@/model/units'
import type { Units } from '@/model/types'

/** How a length being typed reads (under the field while typing): the length, flagged if it's huge, or not a length. */
export function LengthReading({ text, units, near, className, small }: { text: string; units: Units; near?: number; className?: string; small?: boolean }) {
  if (!text.trim()) return null
  const v = parseLength(text, units, near)
  return (
    <span
      dir="ltr"
      className={cn(
        'pointer-events-none rounded-md px-1.5 py-0.5 text-[11px] whitespace-nowrap tabular-nums shadow-sm',
        v === null ? 'bg-destructive text-white' : v > 0 && isHuge(v) ? 'bg-amber-500 text-black' : 'bg-foreground text-background',
        className,
      )}
    >
      {v === null ? t('Not a length') : `= ${small && v < 100 ? formatSmall(v, units) : formatLength(v, units)}`}
    </span>
  )
}

interface Props {
  value: number
  units: Units
  onChange: (cm: number) => void
  min?: number
  className?: string
  id?: string
  /** Something small: shown in centimeters, to the millimeter (a spotlight's hole). */
  small?: boolean
}

/**
 * Text field that shows a formatted length and accepts "3.4", "340 cm", "11' 2\"", Arabic digits and units, etc. A plain
 * number is read by the length there now (metres or centimetres, whichever's nearer it), and how it reads shows below
 * as it's typed.
 */
export function LengthInput({ value, units, onChange, min = 0.5, className, id, small }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    setDraft(null)
    setInvalid(false)
  }, [value, units])

  // What a plain number's read by: the length there now (a field at 0, a metre).
  const near = value > 0 ? value : 100
  const commit = () => {
    if (draft === null) return
    const v = parseLength(draft, units, near)
    if (v === null || v < min) {
      setInvalid(true)
      return
    }
    setDraft(null)
    setInvalid(false)
    if (Math.abs(v - value) > 1e-6) onChange(v)
  }

  return (
    <div className="relative min-w-0">
      <Input dir="ltr"
        id={id}
        className={cn('h-8 tabular-nums', className)}
        aria-invalid={invalid || undefined}
        value={draft ?? (small ? formatSmall(value, units) : formatLength(value, units))}
        title={units === 'metric' ? t('e.g. 3.45 m, 345 cm') : t('e.g. {examples}', { examples: `11' 4", 11.5', 136"` })}
        onChange={(e) => {
          setDraft(e.target.value)
          setInvalid(false)
        }}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            ;(e.target as HTMLInputElement).blur() // commits via onBlur
          } else if (e.key === 'Escape') {
            setDraft(null)
            setInvalid(false)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      {draft !== null && <LengthReading text={draft} units={units} near={near} small={small} className="absolute top-full left-0 z-10 mt-1" />}
    </div>
  )
}

/** Text field that commits on blur/Enter, so one edit = one undo step. */
export function TextInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  useEffect(() => setDraft(null), [value])
  const commit = () => {
    if (draft !== null && draft !== value) onChange(draft)
    setDraft(null)
  }
  return (
    <Input dir="ltr"
      id={id}
      className="h-8"
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        else if (e.key === 'Escape') {
          setDraft(null)
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}

export function NumberInput({
  value,
  onChange,
  step = 1,
  suffix,
  id,
}: {
  value: number
  onChange: (v: number) => void
  step?: number
  suffix?: string
  id?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  useEffect(() => setDraft(null), [value])
  const commit = () => {
    if (draft === null) return
    const v = parseFloat(draft)
    setDraft(null)
    if (Number.isFinite(v) && v !== value) onChange(v)
  }
  return (
    <div className="relative">
      <Input dir="ltr"
        id={id}
        type="number"
        step={step}
        className={cn('h-8 tabular-nums', suffix && 'pr-7')}
        value={draft ?? String(Math.round(value * 100) / 100)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {suffix && (
        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">
          {suffix}
        </span>
      )}
    </div>
  )
}
