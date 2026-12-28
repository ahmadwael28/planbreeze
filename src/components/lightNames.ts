/** What lights are called, in the panels and lists they're in. */
import { t } from '@/i18n'
import { styleOf, SYMBOL_MAP, vanityLight, vanityUnderlit } from '@/model/symbols'
import { dressingOf } from '@/model/fitted'
import { hasToiletCabinet } from '@/model/toilet'
import type { PlanSymbol } from '@/model/types'

/** The light built into an item that can have one, or undefined for one that can't (a fixture is a light itself). */
export function builtInLight(sym: PlanSymbol): string | undefined {
  switch (sym.type) {
    case 'shower-niche':
    case 'wall-niche':
    case 'alcove-niche':
      return t('LED strip')
    case 'wall-cabinet':
      return t('Light under it')
    case 'toilet':
      return !hasToiletCabinet(sym) ? undefined : sym.toiletCabinet?.shelf ? t('Shelf light') : t('Light under it')
    case 'range-hood':
      return t('Hood lights')
    case 'dressing-table':
      return styleOf(sym) === 'hollywood' ? t('Bulbs lit') : t('Mirror light')
    case 'bath-vanity':
      return sym.led && vanityLight(sym) === 'none' && vanityUnderlit(sym) ? t('Light under the unit') : t('Mirror light')
    case 'wall-mirror':
      return t('Mirror light')
    case 'bath-shelf':
      return t('Light under each shelf')
    case 'dressing-corner': {
      const { mirror } = dressingOf(sym)
      return !mirror ? undefined : mirror.light === 'bulbs' ? t('Bulbs lit') : t('Mirror light')
    }
    case 'tv-desk':
      return t('Lines of light')
    case 'nightstand':
      return styleOf(sym) === 'pedestal' ? undefined : t('Light under it')
    case 'wall-panel':
      return t('Lines of light')
    case 'display-cabinet':
    case 'sideboard':
    case 'coffee-corner':
      return t('LED lighting inside')
  }
}

/** A light in a list: what it is; one built into something goes by that. */
export function lightName(sym: PlanSymbol): string {
  if (sym.room) return t(sym.type === 'gap-light' ? 'Shadow gap light' : sym.type === 'pocket-light' ? 'Curtain pocket light' : 'Hidden LED')
  return sym.label?.trim() || t(SYMBOL_MAP.get(sym.type)?.name ?? sym.type)
}
