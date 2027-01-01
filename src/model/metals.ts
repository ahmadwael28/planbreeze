/** Metals that strips between floors, and skirting, come in. */
export interface Metal {
  id: string
  name: string
  hex: string
  /** How it's finished: brushed, polished like a mirror, or satin. */
  look: 'brushed' | 'chrome' | 'metal'
}

export const METALS: Metal[] = [
  { id: 'steel', name: 'Brushed stainless steel', hex: '#b4b6b9', look: 'brushed' },
  { id: 'steel-polished', name: 'Polished stainless steel', hex: '#dddfe2', look: 'chrome' },
  { id: 'aluminium', name: 'Aluminium', hex: '#c4c7cc', look: 'metal' },
  { id: 'brass', name: 'Brass (gold)', hex: '#c9a45c', look: 'metal' },
  { id: 'champagne', name: 'Champagne', hex: '#c3a577', look: 'metal' },
  { id: 'rose-gold', name: 'Rose gold', hex: '#c48c78', look: 'metal' },
  { id: 'bronze', name: 'Bronze', hex: '#7a5a3a', look: 'metal' },
  { id: 'black', name: 'Matt black', hex: '#26272a', look: 'metal' },
]

export const metalOf = (id: string | undefined, usual = 'steel') => METALS.find((m) => m.id === id) ?? METALS.find((m) => m.id === usual)!
