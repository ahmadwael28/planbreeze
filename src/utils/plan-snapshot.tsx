import { t } from '@/i18n'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlanLayers } from '@/components/PlanLayers'
import { DARK_THEME, LIGHT_THEME } from '@/model/theme'
import type { PlanTheme } from '@/model/theme'
import type { Floor, PlanLayer } from '@/model/types'
import { currentFloor, useEditor } from '@/store/editor'

/**
 * The plan as it's seen now, without the editor round it: what's on screen (the same part of it, in the same colors and
 * layer, its labels the same size), drawn afresh with no handles, guides or selection, sharper than the screen.
 */
export async function planSnapshot(): Promise<Blob> {
  const st = useEditor.getState()
  const { zoom, panX, panY } = st.view
  const { w, h } = st.viewport
  const canvas = await drawPlan({
    floor: currentFloor(st),
    layer: st.layer,
    x: -panX / zoom,
    y: -panY / zoom,
    w: w / zoom,
    h: h / zoom,
    scale: zoom,
    ratio: Math.min(3, Math.max(2, window.devicePixelRatio)),
    theme: document.documentElement.classList.contains('dark') ? DARK_THEME : LIGHT_THEME,
    faded: st.settings.faded,
  })
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error(t('Could not make the picture'))
  return blob
}

/** A part of a floor's plan (its corner and size, cm) drawn at `scale` px to the cm (`ratio`: times finer), with `over` on top of it. */
export async function drawPlan({ floor, layer, x, y, w, h, scale, ratio, theme, faded, over }: {
  floor: Floor
  layer: PlanLayer
  x: number
  y: number
  w: number
  h: number
  scale: number
  ratio: number
  theme: PlanTheme
  faded?: string[]
  over?: ReactNode
}): Promise<HTMLCanvasElement> {
  const { project, settings } = useEditor.getState()
  const [width, height] = [Math.round(w * scale * ratio), Math.round(h * scale * ratio)]
  const markup = renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`${x} ${y} ${w} ${h}`}>
      <rect x={x} y={y} width={w} height={h} fill={theme.paper} />
      <PlanLayers
        floor={floor}
        units={project.units}
        theme={theme}
        layer={layer}
        showDimensions={settings.showDimensions}
        scale={scale}
        showWallLengths={settings.showWallLengths}
        showAreas={settings.showAreas}
        faded={faded}
        images={project.images}
      />
      {over}
    </svg>,
  )
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error(t('Could not draw the plan')))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}
