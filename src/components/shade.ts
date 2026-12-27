/** A color darker (by below 0, to black at -1) or lighter (to white at 1). */
export function shade(hex: string, by: number) {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.max(0, Math.min(255, by < 0 ? v * (1 + by) : v + (255 - v) * by))))
  return `rgb(${c.join()})`
}
