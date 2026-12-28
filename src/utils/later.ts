/**
 * Something done in a while, by a clock that keeps time in a hidden tab: the page's own timers are slowed there to
 * once a second (later, once a minute), a worker's aren't, so a render (or what an AI agent's doing) goes on at its pace
 * while the user's elsewhere. Returns what calls it off.
 */
let clock: { worker: Worker; waiting: Map<number, () => void>; last: number } | null = null
export function later(ms: number, fn: () => void): () => void {
  try {
    if (!clock) {
      const src = 'onmessage = (e) => setTimeout(() => postMessage(e.data[0]), e.data[1])'
      const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
      const waiting = new Map<number, () => void>()
      worker.onmessage = (e: MessageEvent<number>) => {
        const f = waiting.get(e.data)
        waiting.delete(e.data)
        f?.()
      }
      clock = { worker, waiting, last: 0 }
    }
    const c = clock
    const id = ++c.last
    c.waiting.set(id, fn)
    c.worker.postMessage([id, ms])
    return () => c.waiting.delete(id)
  } catch {
    const t = setTimeout(fn, ms)
    return () => clearTimeout(t)
  }
}

export const pause = (ms: number) => new Promise<void>((r) => later(ms, r))
