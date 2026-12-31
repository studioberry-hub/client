// Кастомный выбор цвета для ролей и тега сервера: та же панель, что у акцента клиента.

import { fixedPx, uiZoom } from '../ui-zoom';

type Hsv = { h: number; s: number; v: number };

let pop: HTMLElement | null = null;
let anchor: HTMLElement | null = null;
let hsv: Hsv = { h: 210, s: 1, v: 1 };
let onChange: ((hex: string) => void) | null = null;
let dragging: 'sv' | 'hue' | null = null;
let bound = false;

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function normalize(raw: string): string {
  const m = /^#?([a-f\d]{6})$/i.exec(String(raw || '').trim());
  return m ? `#${m[1].toUpperCase()}` : '#99AAB5';
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
}

function rgbToHsv(r: number, g: number, b: number): Hsv {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s: max === 0 ? 0 : d / max, v: max };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hh = ((((h % 360) + 360) % 360) / 60);
  const c = v * s;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const m = v - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hh < 1) {
    rp = c;
    gp = x;
  } else if (hh < 2) {
    rp = x;
    gp = c;
  } else if (hh < 3) {
    gp = c;
    bp = x;
  } else if (hh < 4) {
    gp = x;
    bp = c;
  } else if (hh < 5) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

function currentHex(): string {
  const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

function paintButton(btn: HTMLElement, hex: string): void {
  const color = normalize(hex);
  btn.dataset.color = color;
  const swatch = btn.querySelector('i');
  const code = btn.querySelector('em');
  if (swatch) swatch.style.background = color;
  if (code) code.textContent = color;
}

/** Кнопка «Цвет»: образец, подпись и hex. Открывает нашу панель, а не системный диалог. */
export function colorFieldHtml(attr: string, color: string, disabled = false): string {
  const hex = normalize(color);
  return `<div class="cv2-field is-color"><span class="cv2-field__label">Цвет</span>
    <button type="button" class="cv2-colorbtn" ${attr} data-color="${hex}" ${disabled ? 'disabled' : ''} aria-haspopup="dialog" aria-label="Цвет">
      <i style="background:${hex}"></i><span>Цвет</span><em>${hex}</em>
    </button></div>`;
}

export function readColor(root: ParentNode, selector: string): string {
  const btn = root.querySelector<HTMLElement>(selector);
  return normalize(btn?.dataset.color || '');
}

function ensurePop(): HTMLElement {
  if (pop?.isConnected) return pop;
  pop = document.createElement('div');
  pop.className = 'accent-color-pop cv2-color-pop hidden';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Выбор цвета');
  pop.innerHTML = `<div class="accent-color-pop__sv" data-sv tabindex="0"><div class="accent-color-pop__sv-cursor" data-sv-cursor></div></div>
    <div class="accent-color-pop__hue" data-hue tabindex="0"><div class="accent-color-pop__hue-thumb" data-hue-thumb></div></div>
    <div class="accent-color-pop__meta">
      <span class="accent-color-pop__preview" data-preview aria-hidden="true"></span>
      <input type="text" class="accent-color-pop__hex" data-hex maxlength="7" spellcheck="false" aria-label="HEX">
    </div>
    <div class="accent-color-pop__rgb">
      <label class="accent-color-pop__chan"><span>R</span><input type="number" data-r min="0" max="255" step="1"></label>
      <label class="accent-color-pop__chan"><span>G</span><input type="number" data-g min="0" max="255" step="1"></label>
      <label class="accent-color-pop__chan"><span>B</span><input type="number" data-b min="0" max="255" step="1"></label>
    </div>`;
  document.body.appendChild(pop);
  bindPop(pop);
  return pop;
}

function syncPop(skipInputs = false): void {
  if (!pop) return;
  const hex = currentHex();
  const rgb = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const sv = pop.querySelector<HTMLElement>('[data-sv]');
  const cursor = pop.querySelector<HTMLElement>('[data-sv-cursor]');
  const thumb = pop.querySelector<HTMLElement>('[data-hue-thumb]');
  const preview = pop.querySelector<HTMLElement>('[data-preview]');
  if (sv) sv.style.backgroundColor = `hsl(${hsv.h}, 100%, 50%)`;
  if (cursor) {
    cursor.style.left = `${hsv.s * 100}%`;
    cursor.style.top = `${(1 - hsv.v) * 100}%`;
  }
  if (thumb) {
    thumb.style.left = `${(hsv.h / 360) * 100}%`;
    thumb.style.background = `hsl(${hsv.h}, 100%, 50%)`;
  }
  if (preview) preview.style.background = hex;
  if (skipInputs) return;
  const hexInput = pop.querySelector<HTMLInputElement>('[data-hex]');
  const rInput = pop.querySelector<HTMLInputElement>('[data-r]');
  const gInput = pop.querySelector<HTMLInputElement>('[data-g]');
  const bInput = pop.querySelector<HTMLInputElement>('[data-b]');
  if (hexInput && document.activeElement !== hexInput) hexInput.value = hex;
  if (rInput && document.activeElement !== rInput) rInput.value = String(rgb.r);
  if (gInput && document.activeElement !== gInput) gInput.value = String(rgb.g);
  if (bInput && document.activeElement !== bInput) bInput.value = String(rgb.b);
}

function emit(): void {
  const hex = currentHex();
  if (anchor) paintButton(anchor, hex);
  onChange?.(hex);
}

function placePop(): void {
  if (!pop || !anchor) return;
  // left/top у fixed внутри zoom body считаются в CSS px, а getBoundingClientRect — в пикселях окна.
  const z = uiZoom();
  const rect = anchor.getBoundingClientRect();
  const width = (pop.offsetWidth || 220) * z;
  const height = (pop.offsetHeight || 280) * z;
  const pad = 8 * z;
  let left = rect.right - width;
  let top = rect.bottom + pad;
  if (left < pad) left = pad;
  if (left + width > window.innerWidth - pad) left = window.innerWidth - width - pad;
  if (top + height > window.innerHeight - pad) top = Math.max(pad, rect.top - height - pad);
  pop.style.left = `${Math.round(fixedPx(left))}px`;
  pop.style.top = `${Math.round(fixedPx(top))}px`;
}

function pickSv(e: PointerEvent): void {
  const sv = pop?.querySelector<HTMLElement>('[data-sv]');
  if (!sv) return;
  const rect = sv.getBoundingClientRect();
  hsv.s = clamp01((e.clientX - rect.left) / rect.width);
  hsv.v = clamp01(1 - (e.clientY - rect.top) / rect.height);
  syncPop();
  emit();
}

function pickHue(e: PointerEvent): void {
  const hue = pop?.querySelector<HTMLElement>('[data-hue]');
  if (!hue) return;
  const rect = hue.getBoundingClientRect();
  hsv.h = clamp01((e.clientX - rect.left) / rect.width) * 360;
  syncPop();
  emit();
}

function setFromHex(hex: string): void {
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  syncPop();
  emit();
}

function bindPop(box: HTMLElement): void {
  box.addEventListener('pointerdown', (e) => e.stopPropagation());
  box.addEventListener('click', (e) => e.stopPropagation());
  const sv = box.querySelector<HTMLElement>('[data-sv]');
  const hue = box.querySelector<HTMLElement>('[data-hue]');
  const start = (el: HTMLElement | null, kind: 'sv' | 'hue') => {
    el?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = kind;
      el.setPointerCapture?.(e.pointerId);
      if (kind === 'sv') pickSv(e);
      else pickHue(e);
    });
  };
  start(sv, 'sv');
  start(hue, 'hue');
  box.querySelector<HTMLInputElement>('[data-hex]')?.addEventListener('input', (e) => {
    const value = (e.target as HTMLInputElement).value.trim();
    if (/^#?[a-f\d]{6}$/i.test(value)) setFromHex(value.startsWith('#') ? value : `#${value}`);
  });
  const onRgb = () => {
    const r = Number(box.querySelector<HTMLInputElement>('[data-r]')?.value);
    const g = Number(box.querySelector<HTMLInputElement>('[data-g]')?.value);
    const b = Number(box.querySelector<HTMLInputElement>('[data-b]')?.value);
    if (![r, g, b].every((n) => Number.isFinite(n))) return;
    hsv = rgbToHsv(r, g, b);
    syncPop(true);
    emit();
  };
  box.querySelector('[data-r]')?.addEventListener('input', onRgb);
  box.querySelector('[data-g]')?.addEventListener('input', onRgb);
  box.querySelector('[data-b]')?.addEventListener('input', onRgb);
}

function ensureDoc(): void {
  if (bound) return;
  bound = true;
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (dragging === 'sv') pickSv(e);
    else pickHue(e);
  });
  window.addEventListener('pointerup', () => {
    dragging = null;
  });
  document.addEventListener('pointerdown', (e) => {
    if (!pop || pop.classList.contains('hidden')) return;
    const t = e.target as Node | null;
    if (t && (pop.contains(t) || anchor?.contains(t))) return;
    closeColorPop();
  });
  window.addEventListener('resize', () => {
    if (pop && !pop.classList.contains('hidden')) placePop();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeColorPop();
  });
}

export function closeColorPop(): void {
  if (!pop) return;
  pop.classList.remove('is-open');
  pop.classList.add('hidden');
  anchor = null;
  onChange = null;
  dragging = null;
}

export function openColorPop(btn: HTMLElement, color: string, change: (hex: string) => void): void {
  ensureDoc();
  const box = ensurePop();
  if (anchor === btn && !box.classList.contains('hidden')) {
    closeColorPop();
    return;
  }
  anchor = btn;
  onChange = change;
  const rgb = hexToRgb(normalize(color));
  hsv = rgb ? rgbToHsv(rgb.r, rgb.g, rgb.b) : { h: 210, s: 1, v: 1 };
  box.classList.remove('hidden');
  syncPop();
  placePop();
  requestAnimationFrame(() => {
    box.classList.add('is-open');
    placePop();
  });
}

export function bindColorFields(root: HTMLElement, onPick?: (btn: HTMLElement, hex: string) => void): void {
  closeColorPop();
  root.querySelectorAll<HTMLButtonElement>('.cv2-colorbtn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;
      openColorPop(btn, btn.dataset.color || '#99AAB5', (hex) => onPick?.(btn, hex));
    });
  });
}
