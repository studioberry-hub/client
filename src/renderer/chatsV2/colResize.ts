// Ручки ширины колонок чата: левый список каналов и правая панель участников или закрепов.
import { lsSet } from './store';
import { uiZoom } from '../ui-zoom';

const LS_SIDE = 'cv2.sideW';
const LS_ASIDE = 'cv2.asideW';

const SIDE_MIN = 180;
const SIDE_MAX = 420;
const ASIDE_MIN = 180;
const ASIDE_MAX = 440;
const CHAT_MIN = 240;
const GAP = 10;
/** Ниже этой ширины корня список каналов уходит в оверлей. Порог 920 срабатывал уже в обычном окне. */
const SIDE_OVERLAY_MAX = 640;

type SplitKind = 'side' | 'aside';

let drag: { kind: SplitKind; startX: number; startW: number } | null = null;

function readSaved(key: string): number | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return null;
    const n = Number(JSON.parse(raw));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function cssVarPx(root: HTMLElement, name: string, fallback: number): number {
  const raw = getComputedStyle(root).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function railWidth(root: HTMLElement): number {
  const rail = root.querySelector<HTMLElement>('.cv2-rail');
  if (!rail || getComputedStyle(rail).display === 'none') return 0;
  return rail.getBoundingClientRect().width / uiZoom();
}

function asideOpen(root: HTMLElement): boolean {
  return Boolean(root.querySelector('.cv2-aside.is-open'));
}

function overlaySide(root: HTMLElement): boolean {
  return root.clientWidth > 0 && root.clientWidth <= SIDE_OVERLAY_MAX;
}

function maxSide(root: HTMLElement): number {
  const aside = asideOpen(root) ? Math.min(cssVarPx(root, '--cv2-aside-w', 240), ASIDE_MIN) + GAP : 0;
  const room = root.clientWidth - GAP * 2 - railWidth(root) - GAP - CHAT_MIN - aside;
  return Math.max(SIDE_MIN, Math.min(SIDE_MAX, room));
}

function maxAside(root: HTMLElement): number {
  const side = root.querySelector<HTMLElement>('.cv2-side');
  const sideW = side && !overlaySide(root) && getComputedStyle(side).position !== 'absolute'
    ? Math.max(SIDE_MIN, cssVarPx(root, '--cv2-side-w', 240))
    : 0;
  const room = root.clientWidth - GAP * 2 - railWidth(root) - (sideW ? sideW + GAP : 0) - GAP - CHAT_MIN;
  return Math.max(ASIDE_MIN, Math.min(ASIDE_MAX, room));
}

function clamp(n: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, n)));
}

function setSide(root: HTMLElement, width: number): void {
  root.style.setProperty('--cv2-side-w', `${clamp(width, SIDE_MIN, maxSide(root))}px`);
}

function setAside(root: HTMLElement, width: number): void {
  root.style.setProperty('--cv2-aside-w', `${clamp(width, ASIDE_MIN, maxAside(root))}px`);
}

/** Подгоняет колонки под текущую ширину корня и не затирает сохранённые значения. */
export function applyColWidths(root: HTMLElement): void {
  if (!root.clientWidth) return;
  const side = readSaved(LS_SIDE) ?? cssVarPx(root, '--cv2-side-w', 248);
  const aside = readSaved(LS_ASIDE) ?? cssVarPx(root, '--cv2-aside-w', 240);
  // Сначала правая панель: иначе сохранённая ширина каналов съедает место у ленты.
  if (asideOpen(root)) setAside(root, aside);
  setSide(root, side);
  if (asideOpen(root)) setAside(root, aside);
}

function handle(root: HTMLElement, kind: SplitKind): HTMLElement | null {
  return root.querySelector<HTMLElement>(`.cv2-split[data-split="${kind}"]`);
}

function ensureHandles(root: HTMLElement): void {
  if (!handle(root, 'side')) {
    const side = document.createElement('div');
    side.className = 'cv2-split';
    side.dataset.split = 'side';
    side.setAttribute('role', 'separator');
    side.setAttribute('aria-orientation', 'vertical');
    side.setAttribute('aria-label', 'Ширина списка каналов');
    root.appendChild(side);
  }
  if (!handle(root, 'aside')) {
    const aside = document.createElement('div');
    aside.className = 'cv2-split';
    aside.dataset.split = 'aside';
    aside.setAttribute('role', 'separator');
    aside.setAttribute('aria-orientation', 'vertical');
    aside.setAttribute('aria-label', 'Ширина правой панели');
    root.appendChild(aside);
  }
}

/** Ставит тонкие ручки в зазоры между сегментами. */
export function syncColResize(root: HTMLElement | null): void {
  if (!root?.isConnected) return;
  ensureHandles(root);
  const z = uiZoom();
  const rootBox = root.getBoundingClientRect();
  const sideEl = root.querySelector<HTMLElement>('.cv2-side');
  const asideEl = root.querySelector<HTMLElement>('.cv2-aside');
  const sideHandle = handle(root, 'side');
  const asideHandle = handle(root, 'aside');
  const narrow = overlaySide(root);
  const sideHidden = !sideEl || getComputedStyle(sideEl).display === 'none' || getComputedStyle(sideEl).position === 'absolute' || narrow;

  if (sideHandle) {
    sideHandle.hidden = sideHidden;
    if (!sideHidden && sideEl) {
      const box = sideEl.getBoundingClientRect();
      sideHandle.style.left = `${(box.right - rootBox.left) / z}px`;
    }
  }

  if (asideHandle) {
    const box = asideEl?.getBoundingClientRect();
    const visible = Boolean(box && box.width / z > 2);
    asideHandle.hidden = !visible;
    if (visible && box) {
      asideHandle.style.left = `${(box.left - rootBox.left) / z - GAP}px`;
    }
  }
}

function onMove(root: HTMLElement, e: PointerEvent): void {
  if (!drag) return;
  const dx = (e.clientX - drag.startX) / uiZoom();
  if (drag.kind === 'side') setSide(root, drag.startW + dx);
  else setAside(root, drag.startW - dx);
  syncColResize(root);
}

function onUp(root: HTMLElement): void {
  if (!drag) return;
  const kind = drag.kind;
  drag = null;
  root.classList.remove('is-resizing');
  document.body.style.removeProperty('cursor');
  document.body.style.removeProperty('user-select');
  if (kind === 'side') lsSet(LS_SIDE, cssVarPx(root, '--cv2-side-w', 240));
  else lsSet(LS_ASIDE, cssVarPx(root, '--cv2-aside-w', 240));
}

/** Вешает перетаскивание границ сегментов и следит за раскладкой. */
export function bindColResize(root: HTMLElement): void {
  ensureHandles(root);
  applyColWidths(root);
  syncColResize(root);

  root.addEventListener('pointerdown', (e) => {
    const split = (e.target as HTMLElement | null)?.closest?.('.cv2-split') as HTMLElement | null;
    if (!split || split.hidden) return;
    const kind = split.dataset.split === 'aside' ? 'aside' : 'side';
    e.preventDefault();
    drag = {
      kind,
      startX: e.clientX,
      startW: cssVarPx(root, kind === 'side' ? '--cv2-side-w' : '--cv2-aside-w', 240),
    };
    root.classList.add('is-resizing');
    split.classList.add('is-drag');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    split.setPointerCapture(e.pointerId);
  });

  root.addEventListener('pointermove', (e) => onMove(root, e));
  const stop = (e: PointerEvent) => {
    root.querySelectorAll('.cv2-split.is-drag').forEach((n) => n.classList.remove('is-drag'));
    if (drag) onUp(root);
    const split = (e.target as HTMLElement | null)?.closest?.('.cv2-split') as HTMLElement | null;
    if (split?.hasPointerCapture?.(e.pointerId)) split.releasePointerCapture(e.pointerId);
  };
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);

  const reclamp = () => {
    if (!root.isConnected) return;
    if (root.classList.contains('is-resizing')) {
      syncColResize(root);
      return;
    }
    applyColWidths(root);
    syncColResize(root);
  };
  const ro = new ResizeObserver(reclamp);
  ro.observe(root);
  const host = root.parentElement;
  if (host) ro.observe(host);
  const views = document.getElementById('tab-views');
  if (views) ro.observe(views);
  const asideEl = root.querySelector('.cv2-aside');
  if (asideEl) ro.observe(asideEl);
  window.addEventListener('resize', reclamp);
  window.addEventListener('uclient-sidebar-toggle', reclamp);
  document.getElementById('tab-panel')?.addEventListener('transitionend', (e) => {
    if (e.propertyName === 'width') reclamp();
  });
}
