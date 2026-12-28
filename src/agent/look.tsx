/**
 * Pictures for an AI agent of what it's designing: the plan (with its coordinates along the edges, to place things by)
 * or the 3D view, from the best place in a room. The user's own view is put back as it was after each.
 */
import { drawPlan } from '@/utils/plan-snapshot'
import { photographer3d } from '@/utils/snapshot'
import type { Shot } from '@/utils/snapshot'
import { later, pause } from '@/utils/later'
import { bbox } from '@/model/geometry'
import { floorBounds } from '@/model/project'
import { LIGHT_THEME } from '@/model/theme'
import type { Floor } from '@/model/types'
import { useEditor } from '@/store/editor'
import type { Picture } from './run'
import type { Args } from './tools'
import { findItem, findRoom, Trouble } from './where'

/** The most a picture's sides are (px), and it weighs (base64): agents' apps turn away what's bigger. */
const MOST = { w: 1400, h: 1100, bytes: 700_000 }

async function encoded(canvas: HTMLCanvasElement, says: string): Promise<Picture> {
  for (const quality of [0.86, 0.7, 0.5, 0.3]) {
    const url = canvas.toDataURL('image/jpeg', quality)
    const data = url.slice(url.indexOf(',') + 1)
    if (data.length <= MOST.bytes || quality === 0.3) return { data, mimeType: 'image/jpeg', says }
  }
  throw new Trouble('The picture couldn’t be made.')
}

/** Coordinates along the top and the left, a tick each metre (or each few, over a big plan), to say where things are by. */
function Rulers({ x, y, w, h, scale }: { x: number; y: number; w: number; h: number; scale: number }) {
  const every = [50, 100, 200, 500, 1000].find((e) => e * scale >= 45) ?? 2000
  const ticks = (from: number, size: number) => Array.from({ length: Math.floor(size / every) + 2 }, (_, i) => (Math.ceil(from / every) + i) * every).filter((v) => v < from + size)
  const [px, strip] = [1 / scale, 20 / scale]
  return (
    <g fontFamily="sans-serif" fontSize={11 * px} fill="#444">
      <rect x={x} y={y} width={w} height={strip} fill="#f1f1f1" />
      <rect x={x} y={y} width={strip * 1.9} height={h} fill="#f1f1f1" />
      {ticks(x, w).map((v) => (
        <g key={`x${v}`}>
          <line x1={v} x2={v} y1={y + strip * 0.75} y2={y + strip} stroke="#888" strokeWidth={px} />
          {v > x + strip * 2.5 && (
            <text x={v} y={y + strip * 0.65} textAnchor="middle">
              {v}
            </text>
          )}
        </g>
      ))}
      {ticks(y, h).map((v) => (
        <g key={`y${v}`}>
          <line x1={x + strip * 1.65} x2={x + strip * 1.9} y1={v} y2={v} stroke="#888" strokeWidth={px} />
          {v > y + strip * 1.5 && (
            <text x={x + strip * 1.55} y={v + 4 * px} textAnchor="end">
              {v}
            </text>
          )}
        </g>
      ))}
    </g>
  )
}

async function plan(a: Args<'look'>, floor: Floor): Promise<Picture> {
  const room = a.room === undefined ? undefined : findRoom(floor, a.room)
  const pts = room ? room.points : floorBounds(floor)
  if (!pts.length) throw new Trouble('There’s nothing on this floor to see yet: draw its rooms with add_rooms.')
  const b = bbox(pts)
  const [w0, h0] = [b.maxX - b.minX, b.maxY - b.minY]
  const around = room ? 60 : 90
  const scale = Math.min(4, MOST.w / (w0 + 2 * around + 40), MOST.h / (h0 + 2 * around + 20))
  // (Room for the rulers, whatever the scale.)
  const [left, top] = [around + 38 / scale, around + 20 / scale]
  const part = { x: b.minX - left, y: b.minY - top, w: w0 + left + around, h: h0 + top + around }
  const canvas = await drawPlan({ floor, layer: a.view === 'lighting' ? 'lighting' : 'plan', ...part, scale, ratio: 1, theme: LIGHT_THEME, over: <Rulers {...part} scale={scale} /> })
  return encoded(canvas, `${a.view === 'lighting' ? 'The ceilings and lights' : 'The plan'} of ${room ? JSON.stringify(room.name) : JSON.stringify(floor.name)}, north up. The numbers along the edges are the plan's coordinates, in cm.`)
}

/** How long to wait for the 3D view to be ready, short of the minute agents' apps wait for a tool (ms). */
const PATIENCE = 50_000

/** Only one at a time: each turns the view about. */
async function inThreeD(a: Args<'look'>, floor: Floor): Promise<Picture> {
  const item = a.item === undefined ? undefined : findItem(floor, a.item)
  const room = item || a.room === undefined ? undefined : findRoom(floor, a.room)
  const night = a.time === 'night'
  const was = useEditor.getState()
  // As a visitor sees it: ceilings on, by full day or at night with the lights on. (Not kept as the user's settings.)
  useEditor.setState({ settings: { ...was.settings, daylight: night ? 0 : 1, showCeilings: true }, ...(night && { lightStates: {} }), floorId: floor.id })
  if (was.viewMode !== '3d') was.setViewMode('3d')
  try {
    const until = performance.now() + PATIENCE
    await pause(60)
    while (!photographer3d()?.ready()) {
      if (performance.now() > until) throw new Trouble('The 3D view is still being made ready (the first time takes longest). Ask again in a moment.')
      await pause(60)
    }
    // (What the time of day and the lights changed is taken in as it's next drawn.)
    await pause(30)
    const canvas = document.createElement('canvas')
    const shot: Shot = {
      ...(item && { item: item.id }),
      ...(room && { room: room.id, angle: a.angle }),
      ...(a.from && { from: { x: a.from.endsWith('east') ? 1 : -1, y: a.from.startsWith('south') ? 1 : -1 } }),
    }
    const taken = photographer3d()!.take(shot, (seen) => {
      const k = Math.min(1, MOST.w / seen.width, MOST.h / seen.height)
      canvas.width = Math.round(seen.width * k)
      canvas.height = Math.round(seen.height * k)
      canvas.getContext('2d')!.drawImage(seen, 0, 0, canvas.width, canvas.height)
    })
    if (!taken) throw new Trouble(item ? `There’s nowhere to see ${item.type} ${item.id} from.` : 'There’s nowhere to see that from.')
    const what = item ? `${item.type} ${item.id}` : room ? `${JSON.stringify(room.name)}, from inside` : `${JSON.stringify(floor.name)} from above its ${a.from ?? 'southeast'} corner, roofs off`
    return await encoded(canvas, `In 3D, ${night ? 'at night with the lights on' : 'by day'}: ${what}.`)
  } finally {
    const { settings } = useEditor.getState()
    useEditor.setState({
      settings: { ...settings, daylight: was.settings.daylight, showCeilings: was.settings.showCeilings },
      ...(night && { lightStates: was.lightStates }),
      // (As it was, unless the user's gone elsewhere meanwhile.)
      ...(useEditor.getState().project.id === was.project.id && { floorId: was.floorId, selection: was.selection }),
      viewMode: was.viewMode,
      tool: was.tool,
    })
  }
}

export function look(a: Args<'look'>, floor: Floor): Promise<Picture> {
  return a.view === '3d' || a.item !== undefined ? inThreeD(a, floor) : plan(a, floor)
}

/** Let the page draw, before going on. */
export const breathe = () => new Promise<void>((r) => void later(0, r))
