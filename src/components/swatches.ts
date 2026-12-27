import type { Worktop } from '@/model/symbols'

/** How a slab of stone (or wood, or concrete) looks on a small swatch. */
export function worktopSwatch(w: Worktop) {
  switch (w.kind) {
    case 'marble':
      return `linear-gradient(125deg, ${w.color} 30%, ${w.vein} 36%, ${w.color} 41%, ${w.color} 62%, ${w.vein} 66%, ${w.color} 70%)`
    case 'wood':
      return `repeating-linear-gradient(90deg, ${w.color} 0 5px, color-mix(in srgb, ${w.color} 80%, black) 5px 6px)`
    case 'concrete':
      return `radial-gradient(circle at 30% 35%, color-mix(in srgb, ${w.color} 80%, white), ${w.color} 70%)`
    default:
      return `radial-gradient(circle, color-mix(in srgb, ${w.color} 40%, white) 1px, transparent 1.4px) 0 0 / 5px 5px, radial-gradient(circle, color-mix(in srgb, ${w.color} 60%, black) 1px, transparent 1.4px) 2px 3px / 6px 6px, ${w.color}`
  }
}

/** A metal's shine on a small swatch. */
export const metalSwatch = (hex: string) => `linear-gradient(135deg, ${hex} 20%, #ffffff 50%, ${hex} 80%)`
