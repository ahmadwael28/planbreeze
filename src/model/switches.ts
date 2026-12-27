/** Light switches: which room they're in, and naming them after it; and the lights with none. */
import { pointInPolygon } from './geometry'
import { symbolPose } from './project'
import { givesLight } from './symbols'
import type { Floor, PlanSymbol, Room } from './types'

/** The room a switch is in: it's against a wall, facing into the room (so just in front of it). */
export function switchRoom(sym: PlanSymbol, rooms: Room[]): Room | undefined {
  const p = symbolPose(sym, rooms)
  const r = (p.rotation * Math.PI) / 180
  const f = sym.flipY ? -1 : 1
  const front = { x: p.x - Math.sin(r) * f * 10, y: p.y + Math.cos(r) * f * 10 }
  return rooms.find((room) => pointInPolygon(front, room.points)) ?? rooms.find((room) => pointInPolygon(p, room.points))
}

/** A new switch's name: its room's, then a number (Kitchen S1, Kitchen S2…); just the number outside any room. */
export function newSwitchLabel(floor: Floor, room: Room | undefined): string {
  const prefix = room?.name.trim() ? `${room.name.trim()} ` : ''
  const used = new Set(floor.symbols.filter((s) => s.type === 'switch').map((s) => s.label))
  let n = 1
  while (used.has(`${prefix}S${n}`)) n++
  return `${prefix}S${n}`
}

/** A switch's name with its room's in front (Living room Spots). */
export function roomSwitchLabel(room: Room | undefined, label: string): string {
  const name = room?.name.trim()
  return name ? `${name} ${label}` : label
}

/**
 * Name a floor's switches after their rooms, as new ones are (an older plan's, once): the room's name in front of
 * theirs (Spots in the living room: Living room Spots). One with no name, or one only repeating its room's (Bath in the
 * Bathroom), is numbered: Bathroom S1. Several in a room each naming part of it (Kitchen and Dining in the Kitchen &
 * dining) keep theirs after it, to tell them apart. Ones already named so, or outside any room, stay as they are.
 */
export function nameSwitchesAfterRooms(floor: Floor) {
  const byRoom = new Map<string, { room: Room; sws: PlanSymbol[] }>()
  for (const s of floor.symbols) {
    if (s.type !== 'switch') continue
    const room = switchRoom(s, floor.rooms)
    const name = room?.name.trim()
    if (!room || !name || s.label?.startsWith(`${name} `)) continue
    const at = byRoom.get(room.id)
    if (at) at.sws.push(s)
    else byRoom.set(room.id, { room, sws: [s] })
  }
  for (const { room, sws } of byRoom.values()) {
    const name = room.name.trim().toLowerCase()
    const repeats = sws.filter((s) => s.label?.trim() && name.includes(s.label.trim().toLowerCase()))
    for (const s of sws) {
      const label = s.label?.trim()
      if (label && (repeats.length > 1 || !repeats.includes(s))) s.label = roomSwitchLabel(room, label)
      else s.label = newSwitchLabel(floor, room)
    }
  }
}

/** A switch's name without its room's in front (on the plan, where the room goes without saying). */
export function shortSwitchLabel(sym: PlanSymbol, room: Room | undefined): string | undefined {
  const prefix = room?.name.trim()
  return prefix && sym.label?.startsWith(`${prefix} `) && sym.label.length > prefix.length + 1 ? sym.label.slice(prefix.length + 1) : sym.label
}

/** A switch as the 3D view's lighting panel lists it, under its room. */
export interface ListedSwitch {
  sym: PlanSymbol
  /** Which of the floor's switches it is (from 0): its wire's color goes by it. */
  n: number
  /** Its name, without its room's. */
  name?: string
}

/** A floor's switches room by room, in the order of the rooms; those in no room last. Two alike in a room are numbered. */
export function switchesByRoom(floor: Floor): { room: Room | null; switches: ListedSwitch[] }[] {
  const groups = new Map<Room | null, ListedSwitch[]>([...floor.rooms.map((r): [Room, ListedSwitch[]] => [r, []]), [null, []]])
  floor.symbols
    .filter((s) => s.type === 'switch')
    .forEach((sym, n) => {
      const room = switchRoom(sym, floor.rooms)
      const name = shortSwitchLabel(sym, room)?.trim()
      groups.get(room ?? null)!.push({ sym, n, ...(name && { name }) })
    })
  for (const switches of groups.values()) numbered(switches, (s) => s.name, (s, name) => (s.name = name))
  return [...groups].filter(([, switches]) => switches.length).map(([room, switches]) => ({ room, switches }))
}

/** Number those with the same name as another in the list: Spot 1, Spot 2. */
function numbered<T>(list: T[], nameOf: (x: T) => string | undefined, rename: (x: T, name: string) => void) {
  const alike = new Map<string, T[]>()
  for (const x of list) {
    const name = nameOf(x)
    if (name) alike.set(name, [...(alike.get(name) ?? []), x])
  }
  for (const [name, xs] of alike) if (xs.length > 1) xs.forEach((x, i) => rename(x, /\d$/.test(name) ? `${name} (${i + 1})` : `${name} ${i + 1}`))
}

/** The room a light's in: the one whose ceiling it runs round, that it stands in, or that it faces from its wall. */
export function lightRoom(sym: PlanSymbol, rooms: Room[]): Room | undefined {
  if (sym.room) return rooms.find((r) => r.id === sym.room)
  const p = symbolPose(sym, rooms)
  return rooms.find((r) => pointInPolygon(p, r.points)) ?? switchRoom(sym, rooms)
}

/** A light in a list of those in its room. */
export interface ListedLight {
  sym: PlanSymbol
  name: string
}

/** Lights room by room, in the order of the rooms (those in none last), called what `nameOf` says, numbered where alike. */
export function lightsByRoom(floor: Floor, lights: PlanSymbol[], nameOf: (sym: PlanSymbol) => string): { room: Room | null; lights: ListedLight[] }[] {
  const groups = new Map<Room | null, ListedLight[]>([...floor.rooms.map((r): [Room, ListedLight[]] => [r, []]), [null, []]])
  for (const sym of lights) groups.get(lightRoom(sym, floor.rooms) ?? null)!.push({ sym, name: nameOf(sym) })
  for (const list of groups.values()) numbered(list, (l) => l.name, (l, name) => (l.name = name))
  return [...groups].filter(([, list]) => list.length).map(([room, list]) => ({ room, lights: list }))
}

/** The lights no switch turns on or off. */
export function unswitchedLights(floor: Floor): PlanSymbol[] {
  const switched = new Set(floor.symbols.flatMap((s) => (s.type === 'switch' ? (s.controls ?? []) : [])))
  return floor.symbols.filter((s) => givesLight(s) && !switched.has(s.id))
}
