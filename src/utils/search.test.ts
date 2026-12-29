import { expect, it } from 'vitest'
import { plain } from './search'

it('finds words however their letters are marked', () => {
  expect(plain('سرير بجوانب منجّدة')).toContain(plain('منجد'))
  expect(plain('أباجورة')).toContain(plain('اباجوره'.slice(0, 6)))
  expect(plain('Café Table')).toBe('cafe table')
})
