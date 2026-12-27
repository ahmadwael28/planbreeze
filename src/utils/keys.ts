/**
 * The key a shortcut goes by, whatever the keyboard's set to: what's typed, in small letters, where that's a Latin
 * letter, a digit, a sign or a named key ("escape"); else the key's place on the keyboard. With Arabic on, the A key
 * types "ش", and Ctrl+A would never be heard as itself (and the browser would select all the text on the page).
 */
export function shortcutKey(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
  if (/^[\x20-\x7e]+$/.test(e.key)) return e.key.toLowerCase()
  const at = /^(?:Key([A-Z])|(?:Digit|Numpad)(\d))$/.exec(e.code)
  if (at) return (at[1] ?? at[2]).toLowerCase()
  return SIGNS[e.code] ?? e.key.toLowerCase()
}

const SIGNS: Record<string, string> = { Equal: '=', Minus: '-', NumpadAdd: '+', NumpadSubtract: '-' }
