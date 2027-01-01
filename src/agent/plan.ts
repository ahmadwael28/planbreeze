/**
 * The plan in words, for an AI agent to read: its rooms with their walls and what's in them, and the items with their
 * ids and places. One line for each thing, short, since a whole home is read at once.
 */
import { FINISHES, finishOf, FLOOR_GROUPS, WALL_GROUPS } from '@/model/finishes'
import { area, bbox, dot, pointInPolygon, sub } from '@/model/geometry'
import { thresholdOf, hasThreshold } from '@/model/thresholds'
import { isCovered, symbolPose } from '@/model/project'
import { isMasonry, railingOf } from '@/model/railing'
import { styleOf, SYMBOL_MAP, SYMBOLS } from '@/model/symbols'
import { finishTotals, panelTotals, roomSurfaces, SHELF_STONE, skirtingTotals, stoneTotals, stripTotals, takeoff } from '@/model/takeoff'
import type { Floor, PlanSymbol, Project, Room, Surface, WallSurface } from '@/model/types'
import { sizeRule } from '@/model/sizes'
import { chosen, COMMON_OPTIONS, materials, optionGuide, readyLooks, stylesOf } from './options'
import { beyond, faces, inWall, isOverhead, r1, roomWalls, Trouble } from './where'

const n = (v: number) => String(Math.round(v))
const m2 = (cm2: number) => `${(cm2 / 1e4).toFixed(1)} m²`
/** A name that's the user's own words, kept to one line. */
const quoted = (s: string) => JSON.stringify(s.replace(/\s+/g, ' ').slice(0, 80))

function surfaceSaid(s: Surface | WallSurface, place: 'floor' | 'wall') {
  const f = finishOf(s, place)
  const color = f.def.colors.find((c) => c.hex.toLowerCase() === f.color.toLowerCase())?.name ?? f.color
  const w = s as WallSurface
  return [
    s.finish,
    s.image ? 'from a photo' : color,
    f.def.kind !== 'paint' && f.size && `${f.size[0]}×${f.size[1]}`,
    f.patterns.length > 1 && f.pattern,
    f.design?.id,
    s.turned && 'turned',
    w.height && `up to ${w.height} cm, ${w.above ?? 'white'} above`,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Where a door opens, and which way. */
function swingSaid(sym: PlanSymbol, floor: Floor) {
  if (!/^door(-double|-alu|-alu-double)?$/.test(sym.type)) return ''
  const pose = symbolPose(sym, floor.rooms)
  const a = (pose.rotation * Math.PI) / 180
  const way = sym.flipY ? -1 : 1
  const off = (pose.wallThickness ?? sym.depth) / 2 + 15
  const into = floor.rooms.find((r) => pointInPolygon({ x: pose.x - Math.sin(a) * off * way, y: pose.y + Math.cos(a) * off * way }, r.points))
  return `, opens into ${into ? quoted(into.name) : 'outside'}`
}

function wallSaid(room: Room, floor: Floor) {
  return roomWalls(room).map((w) => {
    const next = beyond(room, w, floor)
    const inIt = inWall(room, w, floor).map(({ sym, from, to }) => `${sym.type} ${sym.id} at ${n((from + to) / 2)} (${n(sym.width)} wide${swingSaid(sym, floor)})`)
    const other = next.length ? next.map((r) => quoted(r.name)).join(', ') : 'outside'
    const extra = [room.shadowGaps?.includes(w.index) && 'shadow gap', room.curtainPockets?.includes(w.index) && 'curtain pocket', room.wallFinishes?.[w.index] && surfaceSaid(room.wallFinishes[w.index]!, 'wall')].filter(Boolean)
    return `  wall ${w.index} ${w.side}, ${n(w.length)} cm, ${w.open ? `open to ${other} (no wall)` : `then ${other}`}${extra.length ? `; ${extra.join('; ')}` : ''}${inIt.length ? `; in it: ${inIt.join(', ')}` : ''}`
  })
}

/** An item in a line: what and which, where, how big, which way it faces. */
export function itemSaid(s: PlanSymbol, floor: Floor, full = false): string {
  const pose = symbolPose(s, floor.rooms)
  const style = stylesOf(s.type).length ? styleOf(s) : undefined
  const def = SYMBOL_MAP.get(s.type)
  const room = s.room && floor.rooms.find((r) => r.id === s.room)
  const parts = [
    `${s.type} ${s.id}${s.label ? ` ${quoted(s.label)}` : ''}`,
    room ? `runs round ${quoted(room.name)}` : `at ${n(pose.x)}, ${n(pose.y)}`,
    !room && `${r1(s.width)}×${r1(s.depth)}×${r1(s.height)}`,
    !room && !isOverhead(s) && `faces ${faces(pose.rotation)}${pose.rotation % 45 ? ` (${n(pose.rotation)}°)` : ''}`,
    style && `style ${style}`,
    s.elevation !== undefined && s.elevation !== (def?.elevation ?? def?.sill) && `${n(s.elevation)} up`,
    s.controls?.length && `switches ${s.controls.join(', ')}`,
  ]
  if (full) {
    const { style: _s, elevation: _e, label: _l, controls: _c, ...rest } = chosen(s)
    if (Object.keys(rest).length) parts.push(JSON.stringify(rest))
    if (hasThreshold(s)) parts.push(`floor in the doorway: ${thresholdOf(s, floor).kind}`)
  }
  return parts.filter(Boolean).join(' · ')
}

/** Many alike (ceiling spots): in one line. */
function itemLines(items: PlanSymbol[], floor: Floor, full: boolean): string[] {
  const out: string[] = []
  const groups = new Map<string, PlanSymbol[]>()
  for (const s of items) {
    const key = !full && isOverhead(s) && !s.room ? `${s.type} ${s.width}×${s.depth} ${s.style ?? ''}` : s.id
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  for (const list of groups.values()) {
    if (list.length < 3) out.push(...list.map((s) => itemSaid(s, floor, full)))
    else out.push(`${list[0].type} ×${list.length} · ${r1(list[0].width)}×${r1(list[0].depth)} · ${list.map((s) => `${s.id} at ${n(s.x)}, ${n(s.y)}`).join('; ')}`)
  }
  return out
}

const inside = (s: PlanSymbol, r: Room) => (s.room ? s.room === r.id : !s.wall && pointInPolygon(s, r.points))

/** A balcony's railing, in words: what about it isn't as usual too. */
function railingWords(room: Room) {
  const r = railingOf(room)
  return [
    `railing ${r.style}`,
    r.style !== 'none' && `${n(r.height)} cm high`,
    isMasonry(r.style) && `${n(r.thick)} thick, its coping ${n(r.coping)} wide`,
    r.posts > 0 && `posts ${n(r.posts)} wide`,
    r.scrolls && 'iron scrolls',
    room.railing?.color && r.color,
  ]
    .filter(Boolean)
    .join(', ')
}

export function roomSaid(room: Room, floor: Floor, full: boolean): string {
  const b = bbox(room.points)
  const square = room.points.length === 4 && Math.abs(area(room.points) - (b.maxX - b.minX) * (b.maxY - b.minY)) < 1
  const lines = [
    `### ${quoted(room.name)} (id ${room.id})${room.use ? ` · ${room.use}` : ''}${room.kind ? ` · ${room.kind}, ${isCovered(room) ? 'covered' : 'open to the sky'}` : ''} · ${m2(area(room.points))} · ${square ? `${n(b.maxX - b.minX)} × ${n(b.maxY - b.minY)}` : 'not a rectangle'} · x ${n(b.minX)} to ${n(b.maxX)}, y ${n(b.minY)} to ${n(b.maxY)}`,
  ]
  if (!square) lines.push(`  corners: ${room.points.map((p) => `${n(p.x)},${n(p.y)}`).join(' ')}`)
  lines.push(...wallSaid(room, floor))
  const look = [
    room.floor && `floor ${surfaceSaid(room.floor, 'floor')}`,
    room.walls && `walls ${surfaceSaid(room.walls, 'wall')}`,
    room.ceiling && `ceiling ${room.ceiling.style}, ${room.ceiling.drop} cm down${room.ceiling.band ? `, band ${room.ceiling.band}` : ''}`,
    room.ceilingColor && `ceiling paint ${room.ceilingColor}`,
    room.railing && railingWords(room),
    room.outerWall && `the building’s wall there ${surfaceSaid(room.outerWall, 'wall')}`,
  ].filter(Boolean)
  if (look.length) lines.push(`  finishes: ${look.join('; ')}`)
  const items = floor.symbols.filter((s) => inside(s, room))
  lines.push(...itemLines(items, floor, full).map((l) => `  - ${l}`))
  return lines.join('\n')
}

/** The whole plan, or one floor or room of it. */
export function planSaid(p: Project, floor: Floor, openFloor: string, room: Room | undefined, full: boolean): string {
  const lines = [`Plan ${quoted(p.name)} (id ${p.id})${p.access?.role === 'viewer' ? ' · shared to view only: it can’t be changed' : ''} · walls ${p.defaultWallThickness} cm thick`]
  lines.push(`Floors, lowest first: ${p.floors.map((f) => `${quoted(f.name)} (id ${f.id}, ${f.height} cm high, ${f.rooms.length} ${f.rooms.length === 1 ? 'room' : 'rooms'}${f.id === openFloor ? ', open' : ''})`).join('; ')}`)
  if (room) return [...lines, '', `On ${quoted(floor.name)}:`, roomSaid(room, floor, true)].join('\n')
  lines.push('', `## ${quoted(floor.name)}`)
  if (!floor.rooms.length) lines.push('No rooms yet: draw them with add_rooms.')
  for (const r of floor.rooms) lines.push(roomSaid(r, floor, full))
  const loose = floor.symbols.filter((s) => !s.wall && !floor.rooms.some((r) => inside(s, r)))
  if (loose.length) lines.push('### Outside every room', ...itemLines(loose, floor, full).map((l) => `  - ${l}`))
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// The library

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** What can be placed (a ceiling's a room's, and what's hidden is added from elsewhere). */
const LIBRARY = SYMBOLS.filter((d) => !d.ceilingStyle)

export function librarySaid(query?: string, category?: string): string {
  const cats = [...new Set(LIBRARY.map((d) => d.category as string))]
  const cat = category && cats.find((c) => c.toLowerCase().startsWith(category.trim().toLowerCase().slice(0, 5)))
  if (category && !cat) throw new Trouble(`There's no category "${category}". They are: ${cats.join(', ')}.`)
  let found = LIBRARY.filter((d) => !cat || d.category === cat || d.alsoIn?.includes(d.category))
  if (query?.trim()) {
    const asked = words(query)
    const score = (d: (typeof LIBRARY)[number]) => {
      const name = words(`${d.type} ${d.name}`)
      const more = words(`${d.keywords ?? ''} ${d.category} ${stylesOf(d.type).map((s) => s.name).join(' ')}`)
      // (By the start of a word, or its end: a spotlight's a light. A plural's s aside.)
      const like = (list: string[], word: string) => {
        const w = word.replace(/s$/, '')
        return list.some((x) => x.startsWith(w) || (w.length > 3 && x.endsWith(w)) || (x.length > 3 && w.startsWith(x)))
      }
      return asked.reduce((t, w) => t + (like(name, w) ? 3 : like(more, w) ? 1 : 0), 0)
    }
    const scored = found.map((d) => [d, score(d)] as const).filter(([, s]) => s > 0)
    const best = Math.max(0, ...scored.map(([, s]) => s))
    found = scored.filter(([, s]) => s >= best / 2).sort((a, b) => b[1] - a[1]).map(([d]) => d)
    if (!found.length) return `Nothing in the library is like "${query}". Try another word, or search_library with no query for everything there is.`
  }
  const lines: string[] = []
  let last = ''
  for (const d of query ? found : [...found].sort((a, b) => cats.indexOf(a.category) - cats.indexOf(b.category))) {
    if (d.category !== last) lines.push(`${(last = d.category)}:`)
    const styles = stylesOf(d.type)
    const where = d.wall ? ' · in a wall' : d.wallMount ? ' · hangs on a wall' : isOverhead(d) ? ' · on the ceiling' : ''
    lines.push(`- ${d.type}: ${d.name} · ${d.width}×${d.depth}×${d.height}${where}${styles.length ? ` · styles: ${styles.map((s) => s.id).join(', ')}` : ''}`)
  }
  return `${lines.join('\n')}\n(Sizes: width × depth × height, cm. Gypsum ceilings are set with edit_rooms.)`
}

export function kindOf(type: string) {
  const def = SYMBOL_MAP.get(type)
  if (def && !def.ceilingStyle) return def
  if (def?.ceilingStyle) throw new Trouble(`A gypsum ceiling is a room's: set it with edit_rooms, ceiling {"style": "${def.ceilingStyle}"}.`)
  const w = words(type)
  const like = LIBRARY.filter((d) => w.some((x) => x.length > 2 && `${d.type} ${d.name} ${d.keywords ?? ''}`.toLowerCase().includes(x)))
  throw new Trouble(`There's no "${type}" in the library.${like.length ? ` Did you mean: ${like.slice(0, 8).map((d) => d.type).join(', ')}?` : ''} search_library finds types.`)
}

export function kindSaid(type: string): string {
  const def = kindOf(type)
  // (Some are another piece, made a particular way.)
  const real = def.preset?.of ?? type
  const range = (dim: 'width' | 'depth' | 'height') => {
    const r = sizeRule({ ...def.preset?.set, type: real }, dim)
    return r && !r.fixed ? `${n(def[dim])} (${r.min}–${r.max})` : `${r1(def[dim])}${r?.fixed ? ' (fixed)' : ''}`
  }
  const lines = [`${type}: ${def.name} (${def.category})${real === type ? '' : `, placed as a ${real}`}`, `Size, cm: width ${range('width')}, depth ${range('depth')}, height ${range('height')}`]
  if (def.wall) lines.push(`Goes in a wall${def.sill ? `, its bottom ${def.sill} cm up` : ''}.`)
  else if (def.wallMount) lines.push(`Hangs on a wall${def.elevation ? `, its bottom ${def.elevation} cm up` : ''}.`)
  if (def.fixture === 'cove' || def.fixture === 'gap') lines.push('Runs round a whole room: placed with only its room.')
  const styles = stylesOf(real)
  if (styles.length) lines.push(`Styles: ${styles.map((s) => `${s.id} (${s.name})`).join(', ')}`)
  const looks = readyLooks(real)
  if (looks.length) lines.push(`Ready-made looks: ${looks.map((l) => `${l.id} (${l.name})`).join(', ')}`)
  const guide = Object.entries(optionGuide(real))
  if (guide.length) lines.push('Options:', ...guide.map(([k, v]) => `- ${k}: ${v}`))
  // (What each material can be, where it's asked for one.)
  const said = lines.join('\n')
  for (const [kind, names] of Object.entries(materials())) if (said.includes(`"${kind}:…"`)) lines.push(`Materials, ${kind}: ${names.join(', ')}`)
  lines.push(`Every item also has: ${Object.entries(COMMON_OPTIONS).map(([k, v]) => `${k} (${v})`).join('; ')}.`)
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// Quantities

export function measured(p: Project, floor: Floor, room?: Room): string {
  const at = p.floors.findIndex((f) => f.id === floor.id)
  const parts = takeoff(floor, p.floors[at - 1], at < p.floors.length - 1)
  const lines: string[] = []
  for (const r of room ? [room] : floor.rooms) {
    const s = roomSurfaces(parts, r.id)
    lines.push(`${quoted(r.name)}: area ${m2(area(r.points))}; to finish: floor ${m2(s.floor)}, walls ${m2(s.walls)}, ceiling ${m2(s.ceiling)}${s.board ? `, gypsum board ${m2(s.board)}` : ''}${s.stone ? `, stone ${m2(s.stone)}` : ''}${s.panel ? `, panelling ${m2(s.panel)}` : ''}`)
  }
  const mine = room ? parts.filter((x) => x.room === room.id) : parts
  const list = (title: string, rows: string[]) => rows.length && lines.push(`${title}:`, ...rows.map((r) => `- ${r}`))
  list('Floors by finish', finishTotals(mine, 'floor').map((f) => `${surfaceSaid(f.surface, 'floor')}: ${m2(f.area)}`))
  list('Walls by finish', finishTotals(mine, 'wall').map((f) => `${surfaceSaid(f.surface, 'wall')}: ${m2(f.area)}`))
  list('Stone', stoneTotals(mine).map((s) => `${s.stone === SHELF_STONE ? 'light stone shelves' : s.stone}: ${m2(s.area)}, ${(s.length / 100).toFixed(1)} m of front edge`))
  list('Panelling', panelTotals(mine).map((s) => `${s.look ?? 'boards'} in ${s.stuff}: ${m2(s.area)}`))
  if (!room) {
    list('Skirting', skirtingTotals(floor).map((s) => `${s.look.of}, ${s.look.height} cm high: ${(s.length / 100).toFixed(1)} m`))
    list('Metal strips in doorways', stripTotals(floor).map((s) => `${s.metal.id}, ${s.kind === 'cover' ? `over the tiles, ${s.wide} cm wide` : 'between the tiles'}: ${(s.length / 100).toFixed(1)} m in ${s.count}`))
  }
  lines.push('(Exact, with nothing added for waste.)')
  return lines.join('\n')
}

export const FLOOR_FINISHES = FLOOR_GROUPS.flatMap(([, f]) => f) as string[]
export const WALL_FINISHES = WALL_GROUPS.flatMap(([, f]) => f) as string[]
/** The colors a finish is sold in. */
export const colorsOf = (finish: string) => FINISHES[finish as keyof typeof FINISHES].colors

/** How far something in a wall is from its west (or north) end: where it is, said the way it's asked for. */
export const alongSaid = (s: PlanSymbol, floor: Floor) => {
  const room = floor.rooms.find((r) => r.id === s.wall?.roomId)
  const w = room && roomWalls(room)[s.wall!.edge]
  return w ? `in the ${w.side} wall of ${quoted(room.name)}, ${n(dot(sub(symbolPose(s, floor.rooms), w.from), w.dir))} cm along it` : ''
}
