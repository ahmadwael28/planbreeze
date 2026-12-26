/**
 * What something was made from: hand its maker `at` in place of the plan's own object, and everything it looks at there is
 * noted. `same` tells later, of the plan as it is then, whether all of that's still the same: it'd come out the same too.
 * So the walls aren't made again because a door in them was painted, and nobody has to say what walls are made from.
 *
 * The plan's never changed in place (immer): what's the same object is the same all through.
 */

type Any = Record<PropertyKey, unknown>

/** An object that was looked at: which of its things, and what they were. */
interface Note {
  of: Any
  /** Things looked at: what they were, or the note on them. */
  seen: Map<PropertyKey, { note: Note } | { value: unknown }>
  /** All of it was (copied, or gone through by name). */
  all: boolean
  proxy: object
}

const alike = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))

export class Looked<T extends object> {
  private note: Note

  /** `deep`: how far down things are noted one by one (1: only `of`'s own); further in, they're taken whole. */
  constructor(of: T, deep: number) {
    this.note = noteOn(of as Any, deep)
  }

  /** `of`, to look at. */
  get at(): T {
    return this.note.proxy as T
  }

  /** Whether anything was looked at. */
  get used() {
    return this.note.all || this.note.seen.size > 0
  }

  /** Is all that was looked at the same in `now`? */
  same(now: T): boolean {
    return same(this.note, now as Any)
  }
}

function noteOn(of: Any, deep: number): Note {
  // (Stands in for a plain one, not the plan's own: a frozen object's things can't be shown as others.)
  const note: Note = { of, seen: new Map(), all: false, proxy: {} }
  note.proxy = new Proxy(Array.isArray(of) ? [] : {}, {
    get(_, key) {
      const had = note.seen.get(key)
      if (had) return 'note' in had ? had.note.proxy : had.value
      const value = note.of[key]
      // (An array's own ways of going through it look at the rest themselves.)
      if (typeof value === 'function' || typeof key === 'symbol') return value
      if (deep > 1 && value && typeof value === 'object') {
        const inner = noteOn(value as Any, deep - 1)
        note.seen.set(key, { note: inner })
        return inner.proxy
      }
      note.seen.set(key, { value })
      return value
    },
    has(_, key) {
      // (Going through a list asks this of each before looking at it: how long it is has been noted.)
      if (!Array.isArray(note.of) && !note.seen.has(key)) note.seen.set(key, { value: note.of[key] })
      return key in note.of
    },
    ownKeys() {
      note.all = true
      return Reflect.ownKeys(note.of)
    },
    getOwnPropertyDescriptor(own, key) {
      note.all = true
      const d = Reflect.getOwnPropertyDescriptor(note.of, key)
      return d && (key === 'length' && Array.isArray(own) ? { ...d, writable: true } : { ...d, configurable: true, writable: true })
    },
    set() {
      throw new Error("What's looked at can't be changed")
    },
  })
  return note
}

function same(note: Note, now: Any | null | undefined): boolean {
  if (now === note.of) return true
  if (!now || typeof now !== 'object' || (note.all && !alike(note.of, now))) return false
  for (const [key, had] of note.seen) if (!('note' in had ? same(had.note, now[key] as Any) : alike(had.value, now[key]))) return false
  // (Quicker the next time: most of it will be the very same.)
  note.of = now
  return true
}
