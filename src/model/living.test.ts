import { describe, expect, it } from 'vitest'
import { finishLiving, livingOf, livingUsual, woodsHere } from './living'
import { newFloor, newSymbol } from './project'
import type { Floor, Joinery, PlanSymbol } from './types'

const OAK = 'wood:#c19a6b'
const item = (type: string, joinery?: Joinery, more: Partial<PlanSymbol> = {}): PlanSymbol => ({ ...newSymbol(type, 0, 0), ...(joinery && { joinery }), ...more })
const made = (s: PlanSymbol) => {
  const { body, front, top } = livingOf(s)
  return [body.hex, front.stuff.hex, top.hex]
}

describe('what living-room furniture is made of', () => {
  it('is as it’s always been, where nothing’s chosen', () => {
    expect(made(item('tv-unit'))).toEqual(['#6f4c36', '#d2b48c', '#6f4c36'])
    expect(made(item('tv-stand'))).toEqual(['#6f4c36', '#d2b48c', '#6f4c36'])
    expect(made(item('display-cabinet'))).toEqual(['#6f4c36', '#d2b48c', '#6f4c36'])
    expect(made(item('sideboard'))).toEqual(['#b08968', '#d2b48c', '#6f4c36'])
    expect(livingOf(item('sideboard'))).toMatchObject({ framed: false, front: { look: 'panels' } })
  })

  it('goes by its body, but for what’s given its own', () => {
    expect(made(item('sideboard', { body: OAK }))).toEqual(['#c19a6b', '#c19a6b', '#c19a6b'])
    expect(made(item('tv-unit', { body: OAK, front: { look: 'fine' }, top: 'paint:#f3f1ec' }))).toEqual(['#c19a6b', '#c19a6b', '#f3f1ec'])
    expect(made(item('tv-unit', { front: { look: 'panels', stuff: OAK } }))).toEqual(['#6f4c36', '#c19a6b', '#6f4c36'])
    // No marble up on a display cabinet: its top's as its body is.
    expect(made(item('display-cabinet', { body: OAK, top: 'stone:galala' }))).toEqual(['#c19a6b', '#c19a6b', '#c19a6b'])
    expect(livingOf(item('sideboard', { top: 'stone:galala' })).top).toMatchObject({ kind: 'stone', id: 'galala' })
  })

  it('leaves out of the item what’s as usual', () => {
    const finish = (type: string, j: Joinery, more: Partial<PlanSymbol> = {}) => {
      const s = item(type, { metal: 'brass' }, more)
      finishLiving(s, j)
      return s.joinery
    }
    expect(finish('tv-unit', {})).toBeUndefined()
    // Its handles' metal, taken back to the usual one.
    const back = item('sideboard', { body: OAK, metal: 'black' })
    finishLiving(back, { ...back.joinery, metal: undefined })
    expect(back.joinery).toEqual({ body: OAK })
    expect('joinery' in (() => { const s = item('tv-unit', { body: OAK }); finishLiving(s, {}); return s })()).toBe(false)
    expect(finish('tv-unit', { body: 'wood:#6f4c36', front: { look: 'panels', stuff: 'wood:#d2b48c' }, top: 'wood:#6F4C36', handle: 'bar' })).toBeUndefined()
    expect(finish('tv-unit', { body: OAK, front: { look: 'panels', stuff: OAK }, top: OAK })).toStrictEqual({ body: OAK })
    expect(finish('tv-unit', { body: OAK, front: { look: 'fine', stuff: OAK, across: undefined } })).toStrictEqual({ body: OAK, front: { look: 'fine' } })
    // The usual light fronts on a body of another wood are a choice.
    expect(finish('tv-unit', { body: OAK, front: { look: 'panels', stuff: 'wood:#d2b48c' } })).toStrictEqual({ body: OAK, front: { look: 'panels', stuff: 'wood:#d2b48c' } })
    // Knobs are usual on a glass display cabinet; one with solid doors has bars on its upper ones.
    expect(finish('display-cabinet', { handle: 'knob' })).toBeUndefined()
    expect(finish('display-cabinet', { handle: 'knob' }, { glass: false })).toStrictEqual({ handle: 'knob' })
    expect(livingUsual(item('sideboard', undefined, { glass: true })).handle).toBe('none')
  })
})

describe('woods to match', () => {
  const floor = (...items: [type: string, frame?: string][]): Floor => ({ ...newFloor('F'), symbols: items.map(([type, frame]) => ({ ...newSymbol(type, 0, 0), ...(frame && { frame }) })) })

  it('are what most doors and the kitchen are in', () => {
    const like = (f: Floor) => woodsHere(f).map((w) => [w.name, w.value])
    expect(like(floor(['door', '#c19a6b'], ['door', '#c19a6b'], ['door', '#6e4b33'], ['counter', '#6e4b33'], ['stove', '#f4f3ef']))).toEqual([['Like the doors', OAK], ['Like the kitchen', 'wood:#6e4b33']])
    expect(like(floor(['door', '#C19A6B'], ['counter', '#c19a6b']))).toEqual([['Like the doors and the kitchen', OAK]])
    expect(like(floor(['door', '#f4f3ef'], ['counter', '#8d8f91'], ['sofa']))).toEqual([])
  })
})
