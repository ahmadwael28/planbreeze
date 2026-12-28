import { getLayout } from '@/hooks/use-layout'
import type { Selection } from '@/model/types'
import { currentFloor, useEditor } from '@/store/editor'
import { useUi } from '@/store/ui'

/** What the 3D view would go to for what's picked (see `pendingView`); null where there's nothing of it to see there. */
export function viewOf(selection: Selection | null): string | null {
  if (selection?.kind === 'room') return `room:${selection.id}`
  if (selection?.kind === 'view') return `saved:${selection.id}`
  if (selection?.kind !== 'symbol') return null
  const sym = currentFloor(useEditor.getState()).symbols.find((s) => s.id === selection.id)
  return sym && sym.type !== 'label' ? `item:${sym.id}` : null
}

/** Show what's picked in 3D, from where it's seen well. It stays picked, its properties put away where they'd cover it. */
export function viewIn3D(ifUnseen = false) {
  const st = useEditor.getState()
  const view = viewOf(st.selection)
  if (!view) return
  useUi.getState().setPendingView(view, ifUnseen)
  if (getLayout().panel !== 'docked') useUi.getState().setSidebarOpen(false)
  st.setViewMode('3d')
}

/**
 * What the 2D / 3D switch does: over to 3D, to what's picked on the plan (or as the view was left, with nothing picked,
 * or that picked and still in the picture). In 3D already, 3D again goes to what's picked now.
 */
export function switchView(to: '2d' | '3d' | '') {
  const st = useEditor.getState()
  if (to === '2d') st.setViewMode('2d')
  else if (viewOf(st.selection)) viewIn3D(st.viewMode === '2d')
  else if (to) st.setViewMode('3d')
}
