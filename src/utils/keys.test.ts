import { describe, expect, it } from 'vitest'
import { shortcutKey } from './keys'

describe('shortcuts, whatever the keyboard is set to', () => {
  it('goes by the letter typed on a Latin keyboard, wherever it is on it', () => {
    expect(shortcutKey({ key: 'a', code: 'KeyA' })).toBe('a')
    expect(shortcutKey({ key: 'Z', code: 'KeyZ' })).toBe('z')
    // French: A is where Q is on an English one.
    expect(shortcutKey({ key: 'a', code: 'KeyQ' })).toBe('a')
  })

  it('goes by the place of the key with Arabic on', () => {
    const arabic: [string, string, string][] = [
      ['ش', 'KeyA', 'a'],
      ['ؤ', 'KeyC', 'c'],
      ['ر', 'KeyV', 'v'],
      ['ء', 'KeyX', 'x'],
      ['ئ', 'KeyZ', 'z'],
      ['غ', 'KeyY', 'y'],
      ['ي', 'KeyD', 'd'],
      ['ل', 'KeyG', 'g'],
      // (One key, two letters.)
      ['لا', 'KeyB', 'b'],
      ['٣', 'Digit3', '3'],
    ]
    for (const [key, code, is] of arabic) expect(shortcutKey({ key, code })).toBe(is)
  })

  it('leaves named keys and signs as they are', () => {
    expect(shortcutKey({ key: 'Escape', code: 'Escape' })).toBe('escape')
    expect(shortcutKey({ key: 'ArrowLeft', code: 'ArrowLeft' })).toBe('arrowleft')
    expect(shortcutKey({ key: 'Backspace', code: 'Backspace' })).toBe('backspace')
    expect(shortcutKey({ key: '+', code: 'Equal' })).toBe('+')
    expect(shortcutKey({ key: '-', code: 'Minus' })).toBe('-')
  })
})
