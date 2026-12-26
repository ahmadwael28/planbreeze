/** Draws textures off the page's own thread (see textureStore), one at a time. */
import { drawJob } from './drawTextures'
import type { Drawing, Job } from './drawTextures'

const page = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage: (d: Drawing, handOver: Transferable[]) => void }

page.onmessage = ({ data }) => {
  const d = drawJob(data)
  page.postMessage(d, [d.map, d.normal, d.shine].flatMap((x) => (x ? [x.buffer] : [])))
}
