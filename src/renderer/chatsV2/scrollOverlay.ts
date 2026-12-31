// Оверлейные бегунки колонок чата: полоса рисуется поверх сегмента и не сжимает отступ 8px.
import { uiZoom } from '../ui-zoom';

const BAR = 'cv2-sb';
const THUMB = 'cv2-sb__thumb';

type Rec = {
  host: HTMLElement;
  scroll: HTMLElement;
  bar: HTMLElement;
  thumb: HTMLElement;
  ro: ResizeObserver;
  child: Element | null;
};

const recs = new WeakMap<HTMLElement, Rec>();
const liveRecs = new Set<Rec>();

function metrics(scroll: HTMLElement): { max: number; thumbH: number; top: number; track: number } {
  const view = scroll.clientHeight;
  const total = scroll.scrollHeight;
  const max = Math.max(0, total - view);
  const track = view;
  const thumbH = max <= 0 ? 0 : Math.max(24, Math.round((view / total) * track));
  const top = max <= 0 ? 0 : Math.round((scroll.scrollTop / max) * (track - thumbH));
  return { max, thumbH, top, track };
}

function drop(rec: Rec): void {
  rec.ro.disconnect();
  rec.bar.remove();
  recs.delete(rec.scroll);
  liveRecs.delete(rec);
}

function place(rec: Rec): void {
  const { host, scroll, bar, thumb } = rec;
  if (!scroll.isConnected || !host.isConnected) {
    drop(rec);
    return;
  }
  const z = uiZoom();
  const hostBox = host.getBoundingClientRect();
  const box = scroll.getBoundingClientRect();
  bar.style.top = `${(box.top - hostBox.top) / z}px`;
  bar.style.height = `${box.height / z}px`;
  bar.style.right = `${(hostBox.right - box.right) / z}px`;
  const m = metrics(scroll);
  bar.hidden = m.max <= 1;
  thumb.style.height = `${m.thumbH}px`;
  thumb.style.transform = `translateY(${m.top}px)`;
}

function bindDrag(rec: Rec): void {
  rec.thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startScroll = rec.scroll.scrollTop;
    const start = metrics(rec.scroll);
    const span = Math.max(1, start.track - start.thumbH);
    rec.thumb.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      rec.scroll.scrollTop = startScroll + ((ev.clientY - startY) / uiZoom() / span) * start.max;
      place(rec);
    };
    const up = () => {
      rec.thumb.removeEventListener('pointermove', move);
      rec.thumb.removeEventListener('pointerup', up);
      rec.thumb.removeEventListener('pointercancel', up);
    };
    rec.thumb.addEventListener('pointermove', move);
    rec.thumb.addEventListener('pointerup', up);
    rec.thumb.addEventListener('pointercancel', up);
  });
  rec.bar.addEventListener('pointerdown', (e) => {
    if (e.target !== rec.bar) return;
    const rect = rec.bar.getBoundingClientRect();
    const m = metrics(rec.scroll);
    const y = (e.clientY - rect.top) / uiZoom() - m.thumbH / 2;
    const span = Math.max(1, m.track - m.thumbH);
    rec.scroll.scrollTop = (y / span) * m.max;
    place(rec);
  });
}

function watchChild(rec: Rec): void {
  const next = rec.scroll.firstElementChild;
  if (rec.child === next) return;
  if (rec.child) rec.ro.unobserve(rec.child);
  rec.child = next;
  if (next) rec.ro.observe(next);
}

function ensure(host: HTMLElement, scroll: HTMLElement): void {
  const prev = recs.get(scroll);
  if (prev && prev.host === host && prev.bar.isConnected) {
    watchChild(prev);
    place(prev);
    return;
  }
  if (prev) drop(prev);
  host.querySelectorAll(`:scope > .${BAR}`).forEach((n) => n.remove());
  const bar = document.createElement('div');
  bar.className = BAR;
  bar.hidden = true;
  const thumb = document.createElement('div');
  thumb.className = THUMB;
  bar.appendChild(thumb);
  host.appendChild(bar);
  const rec: Rec = {
    host,
    scroll,
    bar,
    thumb,
    child: null,
    ro: new ResizeObserver(() => place(rec)),
  };
  recs.set(scroll, rec);
  liveRecs.add(rec);
  rec.ro.observe(scroll);
  rec.ro.observe(host);
  watchChild(rec);
  scroll.addEventListener('scroll', () => place(rec), { passive: true });
  bindDrag(rec);
  place(rec);
}

function pairs(root: HTMLElement): Array<{ host: HTMLElement; scroll: HTMLElement }> {
  const out: Array<{ host: HTMLElement; scroll: HTMLElement }> = [];
  const side = root.querySelector<HTMLElement>('.cv2-side');
  const sideScroll = root.querySelector<HTMLElement>('.cv2-side__scroll');
  if (side && sideScroll) out.push({ host: side, scroll: sideScroll });
  const feed = root.querySelector<HTMLElement>('.cv2-feed');
  const feedHost = feed?.closest<HTMLElement>('.cv2-chat__col') || feed?.parentElement;
  if (feed && feedHost) out.push({ host: feedHost, scroll: feed });
  const aside = root.querySelector<HTMLElement>('.cv2-aside');
  const asideScroll = aside?.querySelector<HTMLElement>('.cv2-aside__scroll') || null;
  if (aside && asideScroll) out.push({ host: aside, scroll: asideScroll });
  return out;
}

/** Обновляет оверлейные бегунки после перерисовки колонок. */
export function syncChatScrollbars(root: HTMLElement): void {
  const scrolls = new Set<HTMLElement>();
  for (const pair of pairs(root)) {
    scrolls.add(pair.scroll);
    ensure(pair.host, pair.scroll);
  }
  for (const rec of [...liveRecs]) {
    if (!scrolls.has(rec.scroll) || !rec.scroll.isConnected) drop(rec);
  }
}

/** Вешает синхронизацию бегунков на корень чата. */
export function bindChatScrollbars(root: HTMLElement): void {
  window.addEventListener('resize', () => syncChatScrollbars(root));
  syncChatScrollbars(root);
}
