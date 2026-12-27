import { newSymbol } from '@/model/project'
import type { PlanSymbol } from '@/model/types'

/** An item of a kind, made as `recipe` says: to picture a ready-made look with. */
export function sample(type: string, recipe: (s: PlanSymbol) => void): PlanSymbol {
  const s = newSymbol(type, 0, 0)
  recipe(s)
  return s
}
