/**
 * How long the graphics chip takes over things, found out without waiting for it: it's asked to time a piece of work,
 * and its answer's read some frames later. (Waiting for an answer at once would hold everything up.) Not every browser
 * says: see `works`.
 */
import type * as THREE from 'three'

interface Timer {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

/** Answers waited for at most: no more are asked for meanwhile. */
const MOST = 6

export class ChipClock {
  private gl: WebGL2RenderingContext
  private timer: Timer | null
  private asked: { query: WebGLQuery; what: string; share: number }[] = []
  private found = new Map<string, { ms: number; times: number }>()
  private timing = false
  /** Leave everything untimed. */
  paused = false

  constructor(renderer: THREE.WebGLRenderer) {
    this.gl = renderer.getContext() as WebGL2RenderingContext
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null
  }

  get works() {
    return !!this.timer
  }

  /** Do `work`, timing it as so many (`count`) of `what`. */
  time(what: string, count: number, work: () => void) {
    const query = this.timer && !this.timing && !this.paused && this.asked.length < MOST ? this.gl.createQuery() : null
    if (!query) return work()
    this.timing = true
    this.gl.beginQuery(this.timer!.TIME_ELAPSED_EXT, query)
    try {
      work()
    } finally {
      this.gl.endQuery(this.timer!.TIME_ELAPSED_EXT)
      this.timing = false
      this.asked.push({ query, what, share: 1 / Math.max(1, count) })
    }
  }

  /** Read the answers that are in. */
  read() {
    const gl = this.gl
    while (this.asked.length && gl.getQueryParameter(this.asked[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const { query, what, share } = this.asked.shift()!
      const ms = ((gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6) * share
      gl.deleteQuery(query)
      // The chip changed speed or was taken away meanwhile: it means nothing.
      if (gl.getParameter(this.timer!.GPU_DISJOINT_EXT)) continue
      const f = this.found.get(what)
      if (f) {
        f.ms = f.ms * 0.85 + ms * 0.15
        f.times++
      } else this.found.set(what, { ms, times: 1 })
    }
  }

  /** How long one of these takes (ms), lately; null until enough have been timed. */
  of(what: string, enough = 4): number | null {
    const f = this.found.get(what)
    return f && f.times >= enough ? f.ms : null
  }

  /** Things are drawn differently now: start over. */
  forget(what: string) {
    this.found.delete(what)
  }
}
