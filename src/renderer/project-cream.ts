// Настройки Project Cream: DevTools по умолчанию выключены, приветствие играет один раз на версию.

const DEVTOOLS_KEY = 'Undefined Client-project-cream-devtools';
const WELCOME_KEY = 'Undefined Client-project-cream-welcome';
const WELCOME_VERSION = '2.0.0-release';
const WELCOME_MS = 5500;

type CreamApi = {
  creamDevtools?: (on: boolean) => void;
};

function creamApi(): CreamApi | undefined {
  return (window as unknown as { electronAPI?: CreamApi }).electronAPI;
}

function animationsOff(): boolean {
  return document.documentElement.classList.contains('animations-off');
}

function creamDevtoolsEnabled(): boolean {
  return localStorage.getItem(DEVTOOLS_KEY) === 'true';
}

function syncDevtools(on: boolean): void {
  creamApi()?.creamDevtools?.(on);
}

function welcomeSeen(): boolean {
  return localStorage.getItem(WELCOME_KEY) === WELCOME_VERSION;
}

function markWelcomeSeen(): void {
  localStorage.setItem(WELCOME_KEY, WELCOME_VERSION);
}

let hideTimer = 0;
let rafId = 0;
let playStarted = 0;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smooth(v: number): number {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Мягкое свечение по краю окна: без тонкой обводки, как у Phoenix. */
function drawEdgeGlow(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number, time: number): void {
  if (alpha <= 0) return;
  const pulse = 0.92 + Math.sin(time * 2.2) * 0.08;
  const a = alpha * pulse;
  const bands: Array<[number, number, number, number, string]> = [
    [0, 0, w, h * 0.22, 'top'],
    [0, h * 0.78, w, h * 0.22, 'bottom'],
    [0, 0, w * 0.2, h, 'left'],
    [w * 0.8, 0, w * 0.2, h, 'right'],
  ];
  for (const [x, y, bw, bh, side] of bands) {
    const g = side === 'top'
      ? ctx.createLinearGradient(0, 0, 0, bh)
      : side === 'bottom'
        ? ctx.createLinearGradient(0, y + bh, 0, y)
        : side === 'left'
          ? ctx.createLinearGradient(0, 0, bw, 0)
          : ctx.createLinearGradient(x + bw, 0, x, 0);
    g.addColorStop(0, `rgba(255, 89, 39, ${0.92 * a})`);
    g.addColorStop(0.18, `rgba(255, 110, 48, ${0.55 * a})`);
    g.addColorStop(0.55, `rgba(180, 28, 10, ${0.22 * a})`);
    g.addColorStop(1, 'rgba(80, 8, 4, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, bw, bh);
  }

  // Горячая кромка по скруглённому контуру окна.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  roundRectPath(ctx, 1.5, 1.5, w - 3, h - 3, 12);
  ctx.strokeStyle = `rgba(255, 168, 96, ${0.55 * a})`;
  ctx.lineWidth = 10;
  ctx.shadowColor = `rgba(255, 89, 39, ${0.85 * a})`;
  ctx.shadowBlur = 28;
  ctx.stroke();
  ctx.restore();
}


function resizeCanvas(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function renderWelcome(canvas: HTMLCanvasElement, now: number): void {
  const ctx = resizeCanvas(canvas);
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const t = (now - playStarted) / WELCOME_MS;
  ctx.clearRect(0, 0, w, h);

  const glowIn = smooth((t - 0.04) / 0.12);
  const glowOut = 1 - smooth((t - 0.82) / 0.16);
  drawEdgeGlow(ctx, w, h, glowIn * glowOut, now / 1000);
}

function stopCanvas(): void {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

function startCanvas(overlay: HTMLElement): void {
  const canvas = overlay.querySelector('.cream-welcome__canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  stopCanvas();
  playStarted = performance.now();
  const tick = (now: number) => {
    renderWelcome(canvas, now);
    if (now - playStarted < WELCOME_MS) rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

/** Показывает свечение по краям окна. Клики проходят сквозь слой. */
export function playCreamWelcome(force = false): void {
  if (animationsOff()) {
    // При выключенных анимациях ролик не показываем, но автозапуск больше не повторяем.
    if (!force) markWelcomeSeen();
    return;
  }
  if (!force && welcomeSeen()) return;
  const overlay = document.getElementById('cream-welcome');
  if (!overlay) return;
  overlay.hidden = false;
  overlay.classList.remove('is-playing');
  void overlay.offsetWidth;
  overlay.classList.add('is-playing');
  startCanvas(overlay);
  if (!force) markWelcomeSeen();
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    stopCanvas();
    overlay.classList.remove('is-playing');
    overlay.hidden = true;
  }, WELCOME_MS);
}

export function initProjectCream(): void {
  const toggle = document.getElementById('setting-cream-devtools') as HTMLInputElement | null;
  const replay = document.getElementById('setting-cream-replay');
  const on = creamDevtoolsEnabled();
  if (toggle) toggle.checked = on;
  syncDevtools(on);
  toggle?.addEventListener('change', () => {
    const enabled = toggle.checked;
    localStorage.setItem(DEVTOOLS_KEY, String(enabled));
    syncDevtools(enabled);
  });
  replay?.addEventListener('click', () => playCreamWelcome(true));
  playCreamWelcome(false);
}
