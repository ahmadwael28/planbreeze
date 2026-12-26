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

/** Show what's picked in 3D, from where it's seen well. It stays picked, its properties at hand (put away where they'd cover it). */
export function viewIn3D() {
  const st = useEditor.getState()
  const view = viewOf(st.selection)
  if (!view) return
  useUi.getState().setPendingView(view)
  if (getLayout().panel !== 'docked') useUi.getState().setSidebarOpen(false)
  st.setViewMode('3d')
}
