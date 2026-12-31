// Масштаб интерфейса — CSS zoom на body. Координаты окна и left/top у position:fixed живут в разных пикселях.

/** Текущий zoom body. 1, если масштаб не задан. */
export function uiZoom(): number {
  const raw = parseFloat(document.body?.style.zoom || '');
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

/** Пиксели viewport (getBoundingClientRect, clientX) → CSS px для fixed внутри zoom body. */
export function fixedPx(viewportPx: number): number {
  return viewportPx / uiZoom();
}

/** Длина из layout CSS px → пиксели viewport. */
export function visualPx(layoutPx: number): number {
  return layoutPx * uiZoom();
}
