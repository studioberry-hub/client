// Демонстрация экрана: модалка выбора источника, настройки качества и захват кадров без JPEG.
import { IC } from './icons';
import { hasPrimePlan } from './social';

type ScreenSource = { id: string; name: string; kind?: 'screen' | 'window'; thumb: string; icon?: string };
type ScreenPick = { kind: 'display'; id: string } | { kind: 'camera'; deviceId: string };
type PickTab = 'window' | 'screen' | 'device';
type ScreenMode = 'games' | 'text' | 'custom';

const LS_SCREEN_RES = 'cv2.screenRes';
const LS_SCREEN_FPS = 'cv2.screenFps';
const LS_SCREEN_BITRATE = 'cv2.screenBitrate';
const LS_SCREEN_MODE = 'cv2.screenMode';
const SCREEN_FPS_MAX = 60;
const SCREEN_BITRATE_MAX = 64;
const SCREEN_RES: Record<string, { width: number; height: number }> = {
  '480p': { width: 854, height: 480 },
  '540p': { width: 960, height: 540 },
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '2k': { width: 2560, height: 1440 },
  '4k': { width: 3840, height: 2160 },
};

const STREAM_ICON = {
  window: '../../assets/newStream/AppIcon.svg',
  screen: '../../assets/newStream/DisplayIcon.svg',
  device: '../../assets/newStream/CameraIcon.svg',
  // Исходная шестерёнка модалки демонстрации из newStream, как в electron-v2.5.
  gear: '../../assets/newStream/StreamConfig.svg',
};

function loadScreenFps(): number {
  const n = Number(localStorage.getItem(LS_SCREEN_FPS));
  return Math.max(5, Math.min(SCREEN_FPS_MAX, Number.isFinite(n) && n > 0 ? n : 30));
}

function loadScreenBitrate(): number {
  const n = Number(localStorage.getItem(LS_SCREEN_BITRATE));
  return Math.max(1, Math.min(SCREEN_BITRATE_MAX, Number.isFinite(n) && n > 0 ? n : 8));
}

const PRIME_MARK = '../../assets/badges/uclient/prime_subscribtion.svg';
const FREE_MAX_H = 720;
const FREE_MAX_FPS = 30;

function primeStreams(): boolean {
  return hasPrimePlan();
}

function resHeight(res: string): number {
  if (res === 'source') return 2160;
  return SCREEN_RES[res]?.height || 720;
}

function optionLocked(kind: 'res' | 'fps' | 'rate', value: string): boolean {
  if (primeStreams() || kind === 'rate') return false;
  if (kind === 'fps') return Number(value) > FREE_MAX_FPS;
  return resHeight(value) > FREE_MAX_H;
}

export function clampScreenSettings(): void {
  if (primeStreams()) return;
  if (SCREEN.fps > FREE_MAX_FPS) SCREEN.fps = FREE_MAX_FPS;
  if (resHeight(SCREEN.res) > FREE_MAX_H) SCREEN.res = '720p';
  localStorage.setItem(LS_SCREEN_RES, SCREEN.res);
  localStorage.setItem(LS_SCREEN_FPS, String(SCREEN.fps));
}

export function screenCaptureBox(): { width: number; height: number } | null {
  clampScreenSettings();
  if (SCREEN.res !== 'source') return SCREEN_RES[SCREEN.res] || { width: 1280, height: 720 };
  if (!primeStreams()) return { width: 1280, height: 720 };
  return null;
}

function suggestedMbps(): number {
  const height = screenCaptureBox()?.height || 1080;
  const fps = currentScreenFps();
  // Экран с текстом нельзя жать как камеру: низкий битрейт сразу даёт мыло.
  if (height <= 480) return fps > 30 ? 4 : 3;
  if (height <= 720) return fps > 30 ? 8 : 6;
  if (height <= 1080) return fps > 30 ? 16 : 10;
  if (height <= 1440) return fps > 30 ? 20 : 14;
  return fps > 30 ? 24 : 16;
}

export const SCREEN = {
  res: localStorage.getItem(LS_SCREEN_RES) || 'source',
  fps: loadScreenFps(),
  bitrate: loadScreenBitrate(),
};

type ScreenApi = {
  listScreenSources?: () => Promise<ScreenSource[]>;
  armScreenShare?: (id: string) => Promise<unknown>;
  startScreenCapture?: (fps: number, width?: number, height?: number) => Promise<unknown>;
  selfScreenSource?: () => Promise<string>;
  tuneScreenCapture?: (fps: number, width?: number, height?: number) => Promise<unknown>;
  stopScreenCapture?: () => Promise<unknown>;
};

function screenApi(): ScreenApi | null {
  return (window as unknown as { electronAPI?: ScreenApi }).electronAPI || null;
}

async function listCameras(): Promise<MediaDeviceInfo[]> {
  const devices = navigator.mediaDevices;
  if (!devices?.enumerateDevices) return [];
  // Без короткого запроса доступа WebView часто отдаёт камеры с пустым deviceId.
  try {
    const warm = await devices.getUserMedia({ video: true, audio: false });
    warm.getTracks().forEach((track) => track.stop());
  } catch {
    /* список всё равно читаем: имена могут быть пустыми */
  }
  try {
    const list = await devices.enumerateDevices();
    const cams = list.filter((d) => d.kind === 'videoinput' && d.deviceId);
    const real = cams.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
    return real.length ? real : cams;
  } catch {
    return [];
  }
}

function normalizeSources(raw: unknown): ScreenSource[] {
  if (Array.isArray(raw)) return raw as ScreenSource[];
  if (raw && typeof raw === 'object' && Array.isArray((raw as { sources?: unknown }).sources)) {
    return (raw as { sources: ScreenSource[] }).sources;
  }
  return [];
}

export function screenMode(): ScreenMode {
  const raw = localStorage.getItem(LS_SCREEN_MODE);
  if (raw === 'games' || raw === 'text' || raw === 'custom') return raw;
  return 'games';
}

function applyScreenMode(mode: 'games' | 'text'): void {
  localStorage.setItem(LS_SCREEN_MODE, mode);
  const prime = primeStreams();
  if (mode === 'games') {
    SCREEN.res = prime ? 'source' : '720p';
    SCREEN.fps = prime ? 60 : 30;
  } else {
    SCREEN.res = prime ? 'source' : '720p';
    SCREEN.fps = 15;
  }
  SCREEN.bitrate = suggestedMbps();
  localStorage.setItem(LS_SCREEN_RES, SCREEN.res);
  localStorage.setItem(LS_SCREEN_FPS, String(SCREEN.fps));
  localStorage.setItem(LS_SCREEN_BITRATE, String(SCREEN.bitrate));
}

export function screenResolution(): { width: number; height: number } | null {
  return screenCaptureBox();
}

export function currentScreenFps(): number {
  clampScreenSettings();
  const cap = primeStreams() ? SCREEN_FPS_MAX : FREE_MAX_FPS;
  return Math.max(5, Math.min(cap, SCREEN.fps || 30));
}

export function currentScreenMbps(): number {
  if (screenMode() === 'custom') return Math.max(1, Math.min(SCREEN_BITRATE_MAX, SCREEN.bitrate || 8));
  return suggestedMbps();
}

export function sharedScreenSource(): string {
  return sharedSourceId;
}

export async function rememberSelfScreenSource(): Promise<void> {
  if (selfSourceId) return;
  try {
    selfSourceId = String((await screenApi()?.selfScreenSource?.()) || '');
  } catch {
    selfSourceId = '';
  }
}

export function streamQualityLabel(): string {
  clampScreenSettings();
  const settings = liveTrack?.getSettings();
  const height = settings?.height || screenCaptureBox()?.height || 0;
  const fps = Math.round(settings?.frameRate || currentScreenFps());
  const res = height >= 2000 ? '4K' : height >= 1400 ? '1440p' : height >= 1000 ? '1080p' : height >= 700 ? '720p' : SCREEN.res === 'source' ? 'Источник' : SCREEN.res;
  return `${res} ${fps} кадров в секунду`;
}

function screenModeTitle(mode: ScreenMode): string {
  if (mode === 'text') return 'Демонстрация экрана';
  if (mode === 'custom') return 'Пользовательские';
  return 'Игры';
}

function screenModeDetail(mode: ScreenMode): string {
  const prime = primeStreams();
  if (mode === 'text') return prime ? 'Более чёткий текст (Источник, 15 к/сек.)' : 'Более чёткий текст (720p, 15 к/сек.)';
  if (mode === 'custom') return `${SCREEN.res === 'source' ? 'Источник' : SCREEN.res === '2k' ? '1440p' : SCREEN.res}, ${SCREEN.fps} к/сек.`;
  return prime ? 'Более плавное видео (Источник, 60 к/сек.)' : 'Более плавное видео (720p, 30 к/сек.)';
}

function escPick(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

const SELECT_CHEVRON = `<svg class="stngs-select-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2 4L6 8L10 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function selectRows(kind: 'res' | 'fps' | 'rate'): Array<[string, string]> {
  if (kind === 'res') {
    return [
      ['source', 'Источник'],
      ['1080p', '1080p'],
      ['2k', '1440p'],
      ['4k', '4K'],
      ['720p', '720p'],
      ['540p', '540p'],
      ['480p', '480p'],
    ];
  }
  if (kind === 'fps') return [15, 30, 60].map((n) => [String(n), String(n)]);
  return [8, 12, 20, 50, 64].map((n) => [String(n), `${n} Мбит/с`]);
}

function streamField(label: string, kind: 'res' | 'fps' | 'rate', current: string): string {
  const rows = selectRows(kind);
  const value = rows.some(([v]) => v === current) ? current : rows[0]![0];
  const text = rows.find(([v]) => v === value)?.[1] ?? value;
  const opts = rows
    .map(([v, name]) => {
      const locked = optionLocked(kind, v);
      const mark = locked ? `<img class="cv2-streamode__lock" src="${PRIME_MARK}" width="14" height="14" alt="">` : '';
      return `<div class="stngs-select-opt${v === value ? ' selected' : ''}${locked ? ' is-locked' : ''}" data-value="${escPick(v)}"${locked ? ' data-locked="1"' : ''}><span>${escPick(name)}</span>${mark}</div>`;
    })
    .join('');
  return `<div class="cv2-streamode__field"><span>${label}</span><div class="stngs-select-wrap" data-field="${kind}">
    <button type="button" class="stngs-select-btn"><span class="stngs-select-value">${escPick(text)}</span>${SELECT_CHEVRON}</button>
    <div class="stngs-select-menu" role="listbox">${opts}</div>
  </div></div>`;
}

let streamMenu: HTMLElement | null = null;
let streamMenuOff: (() => void) | null = null;
let streamMenuGen = 0;
let streamSelect: { wrap: HTMLElement; menu: HTMLElement } | null = null;
let streamSelectClosing: { wrap: HTMLElement; menu: HTMLElement } | null = null;
let streamSelectGen = 0;

function eventElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}

function restoreStreamSelectMenu(cur: { wrap: HTMLElement; menu: HTMLElement }): void {
  cur.menu.classList.remove('cv2-streamode-select', 'open', 'is-closing');
  cur.menu.removeAttribute('style');
  if (cur.menu.parentElement !== cur.wrap) cur.wrap.appendChild(cur.menu);
}

function finishStreamSelectClose(): void {
  const cur = streamSelectClosing;
  if (!cur) return;
  streamSelectClosing = null;
  restoreStreamSelectMenu(cur);
}

function closeStreamSelect(immediate = false): void {
  finishStreamSelectClose();
  const cur = streamSelect;
  if (!cur) return;
  streamSelect = null;
  const gen = ++streamSelectGen;
  cur.wrap.classList.remove('open');
  cur.menu.classList.remove('open');
  if (immediate) {
    restoreStreamSelectMenu(cur);
    return;
  }
  // Закрытие списка тоже с анимацией: меню остаётся на body, пока не погаснет.
  cur.menu.classList.add('is-closing');
  streamSelectClosing = cur;
  window.setTimeout(() => {
    if (gen !== streamSelectGen) return;
    finishStreamSelectClose();
  }, 160);
}

function openStreamSelect(wrap: HTMLElement): void {
  const btn = wrap.querySelector<HTMLElement>('.stngs-select-btn');
  // После прошлого открытия меню могло остаться на body, поэтому ищем и там.
  const menu =
    wrap.querySelector<HTMLElement>('.stngs-select-menu') ||
    (streamSelect?.wrap === wrap ? streamSelect.menu : null) ||
    (streamSelectClosing?.wrap === wrap ? streamSelectClosing.menu : null);
  if (!btn || !menu) return;
  if (streamSelect?.wrap === wrap) {
    closeStreamSelect();
    return;
  }
  closeStreamSelect(true);
  const rect = btn.getBoundingClientRect();
  const width = Math.round(rect.width);
  const gap = 6;
  const spaceBelow = window.innerHeight - rect.bottom - gap - 8;
  const spaceAbove = rect.top - gap - 8;
  const openDown = spaceBelow >= spaceAbove;
  document.body.appendChild(menu);
  menu.classList.add('cv2-streamode-select');
  menu.classList.remove('open', 'is-closing');
  menu.style.display = 'block';
  menu.style.left = `${Math.round(rect.left)}px`;
  menu.style.width = `${width}px`;
  menu.style.minWidth = `${width}px`;
  menu.style.maxHeight = `${Math.max(120, Math.floor(openDown ? spaceBelow : spaceAbove))}px`;
  if (openDown) {
    menu.style.top = `${Math.round(rect.bottom + gap)}px`;
    menu.style.bottom = 'auto';
    menu.style.transformOrigin = 'top center';
  } else {
    menu.style.top = 'auto';
    menu.style.bottom = `${Math.round(window.innerHeight - rect.top + gap)}px`;
    menu.style.transformOrigin = 'bottom center';
  }
  wrap.classList.add('open');
  streamSelect = { wrap, menu };
  requestAnimationFrame(() => {
    if (streamSelect?.menu === menu) menu.classList.add('open');
  });
}

function closeStreamMenu(): void {
  closeStreamSelect(true);
  streamMenuGen += 1;
  streamMenuOff?.();
  streamMenuOff = null;
  const el = streamMenu;
  if (!el) return;
  streamMenu = null;
  el.classList.remove('is-on');
  window.setTimeout(() => el.remove(), 180);
}

function placeStreamMenu(el: HTMLElement, anchor: HTMLElement, height = el.offsetHeight): void {
  const r = anchor.getBoundingClientRect();
  const width = el.offsetWidth;
  const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
  const top = Math.max(8, r.top - height - 8);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

export function openScreenQualityMenu(anchor: HTMLElement, onChange: () => void): void {
  openStreamMenu(anchor, onChange);
}

function openStreamMenu(anchor: HTMLElement, onChange: () => void): void {
  if (streamMenu) {
    closeStreamMenu();
    return;
  }
  clampScreenSettings();
  const modeBtn = (id: ScreenMode, title: string, sub: string) =>
    `<button type="button" class="cv2-menu__item has-hint${screenMode() === id ? ' is-on' : ''}" data-mode="${id}"><span class="cv2-menu__text"><span class="cv2-menu__label">${title}</span><span class="cv2-menu__hint">${sub}</span></span><i class="cv2-streamode__radio"></i></button>`;
  const el = document.createElement('div');
  el.className = 'cv2-menu cv2-streamode';
  el.setAttribute('role', 'menu');
  el.style.transformOrigin = 'bottom right';
  const primeBanner = primeStreams()
    ? ''
    : `<div class="cv2-streamode__prime"><img src="${PRIME_MARK}" width="18" height="18" alt=""><span>Без Prime максимум 720p и 30 кадров в секунду</span></div>`;
  el.innerHTML = `
    <div class="cv2-menu__head">Режим стрима</div>
    ${modeBtn('games', 'Игры', screenModeDetail('games'))}
    ${modeBtn('text', 'Демонстрация экрана', screenModeDetail('text'))}
    ${modeBtn('custom', 'Пользовательские', 'Своё разрешение и частота')}
    ${primeBanner}
    <div class="cv2-menu__sep"></div>
    <button type="button" class="cv2-menu__item cv2-streamode__more" data-adv>
      <span class="cv2-menu__text"><span class="cv2-menu__label">Расширенные</span></span>
      <span class="cv2-menu__chev">${IC.chevronDown(12)}</span>
    </button>
    <div class="cv2-streamode__adv" data-adv-panel>
      <div class="cv2-streamode__adv-in">
        ${streamField('Разрешение', 'res', SCREEN.res)}
        ${streamField('Кадры', 'fps', String(SCREEN.fps))}
        ${streamField('Битрейт', 'rate', String(SCREEN.bitrate))}
      </div>
    </div>`;
  document.body.appendChild(el);
  placeStreamMenu(el, anchor);
  streamMenu = el;
  requestAnimationFrame(() => el.classList.add('is-on'));

  const paintOpts = () => {
    el.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.classList.toggle('is-on', btn.dataset.mode === screenMode());
    });
  };
  el.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode as ScreenMode;
      if (next === 'games' || next === 'text') applyScreenMode(next);
      else localStorage.setItem(LS_SCREEN_MODE, 'custom');
      paintOpts();
      void retuneLiveCapture().then(onChange);
    });
  });
  const advBtn = el.querySelector<HTMLButtonElement>('[data-adv]');
  const adv = el.querySelector<HTMLElement>('[data-adv-panel]');
  advBtn?.addEventListener('click', () => {
    if (!adv) return;
    const open = !advBtn.classList.contains('is-open');
    advBtn.classList.toggle('is-open', open);
    if (open) {
      const target = adv.scrollHeight;
      const collapsed = el.offsetHeight;
      adv.style.height = `${target}px`;
      // Меню растёт вверх: позицию считаем по итоговой высоте, top анимируется в CSS.
      placeStreamMenu(el, anchor, collapsed + target);
      return;
    }
    const current = adv.getBoundingClientRect().height;
    const collapsed = el.offsetHeight - current;
    adv.style.height = `${current}px`;
    void adv.offsetHeight;
    adv.style.height = '0px';
    placeStreamMenu(el, anchor, collapsed);
  });
  const markCustom = () => {
    localStorage.setItem(LS_SCREEN_MODE, 'custom');
    paintOpts();
    onChange();
  };
  el.querySelectorAll<HTMLElement>('[data-field]').forEach((wrap) => {
    wrap.querySelector('.stngs-select-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openStreamSelect(wrap);
    });
    wrap.querySelector('.stngs-select-menu')?.addEventListener('click', (e) => {
      const opt = eventElement(e.target)?.closest<HTMLElement>('.stngs-select-opt');
      if (!opt || opt.dataset.locked === '1') return;
      const value = opt.dataset.value || '';
      wrap.querySelectorAll('.stngs-select-opt').forEach((node) => node.classList.toggle('selected', node === opt));
      const valueEl = wrap.querySelector('.stngs-select-value');
      if (valueEl) valueEl.textContent = opt.querySelector('span')?.textContent || opt.textContent || '';
      closeStreamSelect();
      const kind = wrap.dataset.field;
      if (kind === 'res') {
        SCREEN.res = value;
        localStorage.setItem(LS_SCREEN_RES, value);
      } else if (kind === 'fps') {
        SCREEN.fps = Math.max(5, Math.min(SCREEN_FPS_MAX, Number(value) || 30));
        localStorage.setItem(LS_SCREEN_FPS, String(SCREEN.fps));
      } else if (kind === 'rate') {
        SCREEN.bitrate = Math.max(1, Math.min(SCREEN_BITRATE_MAX, Number(value) || 8));
        localStorage.setItem(LS_SCREEN_BITRATE, String(SCREEN.bitrate));
      }
      clampScreenSettings();
      markCustom();
      void retuneLiveCapture();
    });
  });
  const gen = streamMenuGen;
  const onDown = (e: MouseEvent) => {
    const target = eventElement(e.target);
    if (!target || anchor.contains(target)) return;
    if (!target.closest('.cv2-streamode') && !target.closest('.stngs-select-menu')) closeStreamMenu();
  };
  window.setTimeout(() => {
    if (gen !== streamMenuGen) return;
    document.addEventListener('mousedown', onDown, true);
    streamMenuOff = () => document.removeEventListener('mousedown', onDown, true);
  }, 0);
}

export function chooseScreenSource(): Promise<ScreenPick | null> {
  const api = screenApi();
  // Сначала читаем устройства без камеры: доступ запросим на вкладке «Устройства».
  const camerasPromise = navigator.mediaDevices
    ? navigator.mediaDevices
        .enumerateDevices()
        .then((list) => list.filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications'))
        .catch(() => [] as MediaDeviceInfo[])
    : Promise.resolve([] as MediaDeviceInfo[]);
  // Модалку открываем сразу: список окон с превью может собираться несколько секунд.
  return new Promise<ScreenPick | null>((resolve) => {
        if (!localStorage.getItem(LS_SCREEN_MODE)) applyScreenMode('games');
        else clampScreenSettings();
        let tab: PickTab = 'window';
        let windows: ScreenSource[] = [];
        let screens: ScreenSource[] = [];
        let cameras: MediaDeviceInfo[] = [];
        let loading = true;
        let camerasReady = false;
        let loadError = '';
        const previewStreams: MediaStream[] = [];
        let previewGen = 0;
        const root = document.createElement('div');
        root.className = 'cv2-srcpick';
        const card = document.createElement('div');
        card.className = 'cv2-srcpick__card';
        root.appendChild(card);

        const stopPreviewStreams = () => {
          previewGen += 1;
          while (previewStreams.length) {
            previewStreams.pop()?.getTracks().forEach((track) => track.stop());
          }
        };

        let onKey: (e: KeyboardEvent) => void = () => undefined;
        const close = (pick: ScreenPick | null) => {
          stopPreviewStreams();
          closeStreamMenu();
          document.removeEventListener('keydown', onKey);
          root.remove();
          resolve(pick);
        };

        const attachCameraPreviews = async () => {
          const gen = ++previewGen;
          while (previewStreams.length) {
            previewStreams.pop()?.getTracks().forEach((track) => track.stop());
          }
          const videos = [...card.querySelectorAll<HTMLVideoElement>('video[data-cam-preview]')];
          for (const video of videos) {
            const deviceId = video.dataset.camPreview || '';
            if (!deviceId) continue;
            try {
              const stream = await navigator.mediaDevices.getUserMedia({
                video: { deviceId: { exact: deviceId }, width: { ideal: 320 }, height: { ideal: 180 } },
                audio: false,
              });
              if (gen !== previewGen || !root.isConnected) {
                stream.getTracks().forEach((track) => track.stop());
                return;
              }
              previewStreams.push(stream);
              video.srcObject = stream;
              video.parentElement?.classList.add('is-live');
            } catch {
              /* без доступа остаётся значок камеры */
            }
          }
        };

        const tabBtn = (id: PickTab, icon: string, label: string) =>
          `<button type="button" class="cv2-srcpick__tab${tab === id ? ' is-on' : ''}" data-tab="${id}"><img src="${icon}" width="16" height="16" alt="" draggable="false">${label}</button>`;
        const tabOrder: Record<PickTab, number> = { window: 0, screen: 1, device: 2 };
        let shownTab: PickTab = tab;

        const ensureCameras = async () => {
          cameras = await listCameras();
          camerasReady = true;
          if (root.isConnected && tab === 'device') paintGrid(false);
        };

        const gridHtml = () => {
          if (loading && tab !== 'device') return `<div class="cv2-srcpick__empty">Загружаем экраны и окна…</div>`;
          if (tab === 'device' && !camerasReady) return `<div class="cv2-srcpick__empty">Загружаем камеры…</div>`;
          const list = tab === 'window' ? windows : tab === 'screen' ? screens : [];
          const cards =
            tab === 'device'
              ? cameras
                  .map(
                    (cam) => `<button type="button" class="cv2-srcpick__item" data-cam="${escPick(cam.deviceId)}">
                      <span class="cv2-srcpick__thumb is-device"><video class="cv2-srcpick__cam" data-cam-preview="${escPick(cam.deviceId)}" autoplay muted playsinline></video><img class="cv2-srcpick__cam-fallback" src="${STREAM_ICON.device}" width="28" height="28" alt="" draggable="false"></span>
                      <span class="cv2-srcpick__meta"><img src="${STREAM_ICON.device}" width="16" height="16" alt="" draggable="false"><span>${escPick(cam.label || 'Камера')}</span></span>
                    </button>`,
                  )
                  .join('')
              : list
                  .map((src) => {
                    const icon = src.icon
                      ? `<img src="${src.icon}" width="16" height="16" alt="" draggable="false">`
                      : `<img src="${tab === 'screen' ? STREAM_ICON.screen : STREAM_ICON.window}" width="16" height="16" alt="" draggable="false">`;
                    const thumb = src.thumb ? `<img src="${src.thumb}" alt="" draggable="false">` : '';
                    return `<button type="button" class="cv2-srcpick__item" data-id="${escPick(src.id)}">
                      <span class="cv2-srcpick__thumb">${thumb}</span>
                      <span class="cv2-srcpick__meta">${icon}<span>${escPick(src.name)}</span></span>
                    </button>`;
                  })
                  .join('');
          const empty = tab === 'device' ? 'Камеры не найдены' : tab === 'screen' ? 'Экраны не найдены' : 'Открытых окон нет';
          const fallback = tab === 'device' ? '' : `<button type="button" class="cv2-srcpick__sys" data-sys>Выбрать экран или окно</button>`;
          const hint = loadError ? `<div class="cv2-srcpick__empty">${escPick(loadError)}</div>` : '';
          return cards || `${hint}<div class="cv2-srcpick__empty">${empty}</div>${fallback}`;
        };

        const paintGrid = (animate: boolean) => {
          const grid = card.querySelector<HTMLElement>('.cv2-srcpick__grid');
          if (!grid) return;
          const dir = tabOrder[tab] - tabOrder[shownTab];
          grid.innerHTML = gridHtml();
          grid.classList.remove('is-next', 'is-prev');
          if (animate && dir !== 0) {
            void grid.offsetWidth;
            grid.classList.add(dir > 0 ? 'is-next' : 'is-prev');
          }
          shownTab = tab;
          if (tab === 'device' && camerasReady) void attachCameraPreviews();
          else stopPreviewStreams();
        };

        const paintTabs = () => {
          card.querySelector<HTMLElement>('.cv2-srcpick__pill')?.setAttribute('data-pill', tab);
          card.querySelectorAll<HTMLButtonElement>('.cv2-srcpick__tab').forEach((btn) => {
            btn.classList.toggle('is-on', btn.dataset.tab === tab);
          });
        };

        const mode = screenMode();
        card.innerHTML = `
          <div class="cv2-srcpick__tabs">
            <i class="cv2-srcpick__pill" data-pill="${tab}"></i>
            ${tabBtn('window', STREAM_ICON.window, 'Приложения')}
            ${tabBtn('screen', STREAM_ICON.screen, 'Весь экран')}
            ${tabBtn('device', STREAM_ICON.device, 'Устройства')}
          </div>
          <div class="cv2-srcpick__list"><div class="cv2-srcpick__grid"></div></div>
          <div class="cv2-srcpick__foot">
            <div class="cv2-srcpick__mode"><b>${screenModeTitle(mode)}</b><span>${screenModeDetail(mode)}</span></div>
            <button type="button" class="cv2-srcpick__gear" data-gear aria-label="Режим стрима"><img src="${STREAM_ICON.gear}" width="20" height="20" alt="" draggable="false"></button>
          </div>`;
        paintGrid(false);
        const sourcesPromise = api?.listScreenSources
          ? api.listScreenSources().then((raw) => normalizeSources(raw))
          : Promise.resolve([] as ScreenSource[]);
        void Promise.all([sourcesPromise, camerasPromise]).then(
          ([sources, cams]) => {
            if (!root.isConnected) return;
            windows = sources.filter((s) => (s.kind || (s.id.startsWith('screen:') ? 'screen' : 'window')) === 'window');
            screens = sources.filter((s) => (s.kind || (s.id.startsWith('screen:') ? 'screen' : 'window')) === 'screen');
            if (!camerasReady) cameras = cams;
            loading = false;
            if (!api?.listScreenSources) loadError = 'Нативный список источников недоступен: нужен клиент с командами захвата';
            else if (!windows.length && !screens.length) loadError = 'Нативный список экранов пуст';
            paintGrid(false);
          },
          (err) => {
            if (!root.isConnected) return;
            loading = false;
            const detail = err instanceof Error && err.message ? `: ${err.message}` : '';
            loadError = `Не удалось получить список экранов и окон${detail}`;
            paintGrid(false);
          },
        );
        card.querySelectorAll<HTMLButtonElement>('.cv2-srcpick__tab').forEach((btn) => {
          btn.addEventListener('click', () => {
            const next = (btn.dataset.tab as PickTab) || 'window';
            if (next === tab) return;
            tab = next;
            paintTabs();
            paintGrid(true);
            if (tab === 'device' && !camerasReady) void ensureCameras();
          });
        });
        card.querySelector('.cv2-srcpick__grid')?.addEventListener('click', (e) => {
          const sys = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sys]');
          if (sys) {
            close({ kind: 'display', id: 'system' });
            return;
          }
          const item = (e.target as HTMLElement).closest<HTMLButtonElement>('.cv2-srcpick__item');
          if (!item) return;
          if (item.dataset.cam) close({ kind: 'camera', deviceId: item.dataset.cam });
          else if (item.dataset.id) close({ kind: 'display', id: item.dataset.id });
        });
        card.querySelector('[data-gear]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          openStreamMenu(e.currentTarget as HTMLElement, () => {
            const title = card.querySelector('.cv2-srcpick__mode b');
            const sub = card.querySelector('.cv2-srcpick__mode span');
            const modeNow = screenMode();
            if (title) title.textContent = screenModeTitle(modeNow);
            if (sub) sub.textContent = screenModeDetail(modeNow);
          });
        });
        onKey = (e: KeyboardEvent) => {
          if (e.key !== 'Escape') return;
          if (streamSelect) {
            closeStreamSelect();
            return;
          }
          if (streamMenu) {
            closeStreamMenu();
            return;
          }
          close(null);
        };
        document.addEventListener('keydown', onKey);
        root.addEventListener('click', (e) => {
          if (e.target === root) close(null);
        });
        document.body.appendChild(root);
        requestAnimationFrame(() => root.classList.add('is-on'));
  });
}

let nativePump = 0;
let nativeLive = false;
let nativeCanvas: HTMLCanvasElement | null = null;
let nativeScratch: HTMLCanvasElement | null = null;
let liveTrack: MediaStreamTrack | null = null;
let liveNative = false;
let sharedSourceId = '';
let selfSourceId = '';
let frameWriter: WritableStreamDefaultWriter<VideoFrame> | null = null;
let frameWriteBusy = false;

type TrackGeneratorCtor = new (init: { kind: 'video' }) => MediaStreamTrack & {
  writable: WritableStream<VideoFrame>;
};

function stopNativePump(): void {
  if (nativePump) window.clearTimeout(nativePump);
  nativePump = 0;
  nativeLive = false;
  nativeCanvas = null;
  nativeScratch = null;
  liveNative = false;
  frameWriteBusy = false;
  const writer = frameWriter;
  frameWriter = null;
  void writer?.close().catch(() => undefined);
  void screenApi()?.stopScreenCapture?.();
}

function rememberLiveTrack(track: MediaStreamTrack | undefined, native: boolean): void {
  liveTrack = track || null;
  liveNative = native;
  if (!track) return;
  const stop = track.stop.bind(track);
  track.stop = () => {
    if (liveTrack === track) liveTrack = null;
    stop();
  };
}

export async function retuneLiveCapture(): Promise<void> {
  clampScreenSettings();
  const fps = currentScreenFps();
  const box = screenCaptureBox();
  const track = liveTrack;
  if (track) track.contentHint = 'detail';
  if (liveNative) {
    await screenApi()?.tuneScreenCapture?.(fps, box?.width || 0, box?.height || 0);
    return;
  }
  if (!track) return;
  const video: MediaTrackConstraints = { frameRate: { ideal: fps, max: fps } };
  if (box) {
    // ideal и max вместе, иначе браузер может выбрать слишком мелкий кадр.
    video.width = { ideal: box.width, max: box.width };
    video.height = { ideal: box.height, max: box.height };
  }
  await track.applyConstraints(video).catch(() => undefined);
}

type NativeFrame = { width: number; height: number; pixels: Uint8ClampedArray<ArrayBuffer> };

function decodeNativeFrame(buf: ArrayBuffer | null): NativeFrame | null {
  if (!buf || buf.byteLength < 8) return null;
  const view = new DataView(buf);
  const width = view.getUint32(0, true);
  const height = view.getUint32(4, true);
  const need = width * height * 4;
  if (width <= 0 || height <= 0 || buf.byteLength < 8 + need) return null;
  return { width, height, pixels: new Uint8ClampedArray(buf, 8, need) as Uint8ClampedArray<ArrayBuffer> };
}

let nativeFrameSeq = 0;

function nativeFrameUrl(): string {
  const port = Number((window as unknown as { __UC_SCREEN_PORT?: number }).__UC_SCREEN_PORT || 0);
  // Отдельный локальный порт не гоняет мегабайтный кадр через поток интерфейса WebView.
  if (port > 0) return `http://127.0.0.1:${port}/frame?seq=${nativeFrameSeq}`;
  return `/__screen/frame?t=${Date.now()}`;
}

async function readNativeFrame(): Promise<NativeFrame | null> {
  const api = screenApi() as ScreenApi & { readScreenFrame?: () => Promise<ArrayBuffer | null> };
  if (api?.readScreenFrame) return decodeNativeFrame(await api.readScreenFrame());
  const res = await fetch(nativeFrameUrl(), { cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) return null;
  const seq = Number(res.headers.get('X-Frame-Seq') || 0);
  if (seq > 0) nativeFrameSeq = seq;
  return decodeNativeFrame(await res.arrayBuffer());
}

function paintNativeFrame(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  frame: NativeFrame,
  target: { width: number; height: number } | null,
): void {
  // Кадр кладём без JPEG: холст держит исходные пиксели, масштаб только если выбран лимит.
  const outW = target ? Math.min(frame.width, target.width) : frame.width;
  const outH = target ? Math.min(frame.height, target.height) : frame.height;
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }
  if (outW === frame.width && outH === frame.height) ctx.putImageData(new ImageData(bgraToRgba(frame.pixels), frame.width, frame.height), 0, 0);
  else {
    if (!nativeScratch) nativeScratch = document.createElement('canvas');
    if (nativeScratch.width !== frame.width || nativeScratch.height !== frame.height) {
      nativeScratch.width = frame.width;
      nativeScratch.height = frame.height;
    }
    nativeScratch.getContext('2d')?.putImageData(new ImageData(bgraToRgba(frame.pixels), frame.width, frame.height), 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(nativeScratch, 0, 0, outW, outH);
  }
}

function bgraToRgba(pixels: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    out[i] = pixels[i + 2];
    out[i + 1] = pixels[i + 1];
    out[i + 2] = pixels[i];
    out[i + 3] = 255;
  }
  return out;
}

function fitNativeSize(frame: NativeFrame, target: { width: number; height: number } | null): { width: number; height: number } {
  if (!target) return { width: frame.width, height: frame.height };
  if (frame.width <= target.width && frame.height <= target.height) return { width: frame.width, height: frame.height };
  const scale = Math.min(target.width / frame.width, target.height / frame.height);
  return {
    width: Math.max(2, Math.round(frame.width * scale)) & ~1,
    height: Math.max(2, Math.round(frame.height * scale)) & ~1,
  };
}

function nativeVideoFrame(frame: NativeFrame, target: { width: number; height: number } | null): VideoFrame | null {
  const size = fitNativeSize(frame, target);
  const timestamp = Math.round(performance.now() * 1000);
  if (size.width === frame.width && size.height === frame.height) {
    return new VideoFrame(frame.pixels, {
      format: 'BGRA',
      codedWidth: frame.width,
      codedHeight: frame.height,
      timestamp,
    });
  }
  if (!nativeScratch) nativeScratch = document.createElement('canvas');
  if (!nativeCanvas) nativeCanvas = document.createElement('canvas');
  if (nativeScratch.width !== frame.width || nativeScratch.height !== frame.height) {
    nativeScratch.width = frame.width;
    nativeScratch.height = frame.height;
  }
  if (nativeCanvas.width !== size.width || nativeCanvas.height !== size.height) {
    nativeCanvas.width = size.width;
    nativeCanvas.height = size.height;
  }
  nativeScratch.getContext('2d')?.putImageData(new ImageData(bgraToRgba(frame.pixels), frame.width, frame.height), 0, 0);
  const ctx = nativeCanvas.getContext('2d', { alpha: false, desynchronized: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(nativeScratch, 0, 0, size.width, size.height);
  return new VideoFrame(nativeCanvas, { timestamp });
}

async function captureNative(): Promise<MediaStream> {
  const api = screenApi();
  if (!api?.startScreenCapture) throw new Error('Захват экрана недоступен');
  const fps = currentScreenFps();
  const box = screenCaptureBox();
  await api.startScreenCapture(fps, box?.width || 0, box?.height || 0);
  nativeLive = true;
  liveNative = true;
  nativeFrameSeq = 0;

  // Первый кадр ждём до старта дорожки, иначе кодировщик получает пустой размер.
  let first: NativeFrame | null = null;
  for (let i = 0; i < 80 && nativeLive; i += 1) {
    first = await readNativeFrame().catch(() => null);
    if (first) break;
    await new Promise((r) => window.setTimeout(r, 40));
  }
  if (!first || !nativeLive) {
    stopNativePump();
    throw new Error('Нет кадров выбранного источника');
  }

  const Generator = (window as unknown as { MediaStreamTrackGenerator?: TrackGeneratorCtor }).MediaStreamTrackGenerator;
  let track: MediaStreamTrack | null = null;
  let stream: MediaStream | null = null;
  if (Generator && typeof VideoFrame === 'function') {
    try {
      const generated = new Generator({ kind: 'video' });
      frameWriter = generated.writable.getWriter();
      const firstFrame = nativeVideoFrame(first, box);
      if (!firstFrame) throw new Error('Нет кадра');
      await frameWriter.write(firstFrame);
      firstFrame.close();
      track = generated;
      stream = new MediaStream([generated]);
    } catch {
      frameWriter = null;
      track = null;
      stream = null;
    }
  }

  // Запасной путь через холст, если генератор кадров недоступен.
  let canvasCtx: CanvasRenderingContext2D | null = null;
  if (!track) {
    const canvas = document.createElement('canvas');
    nativeCanvas = canvas;
    canvasCtx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!canvasCtx) {
      stopNativePump();
      throw new Error('Нет холста захвата');
    }
    paintNativeFrame(canvas, canvasCtx, first, box);
    stream = canvas.captureStream(fps);
    track = stream.getVideoTracks()[0] || null;
  }

  const pump = async () => {
    if (!nativeLive) return;
    const started = performance.now();
    try {
      if (!frameWriteBusy) {
        const frame = await readNativeFrame();
        if (frame && nativeLive) {
          if (frameWriter) {
            const video = nativeVideoFrame(frame, screenCaptureBox());
            if (video) {
              frameWriteBusy = true;
              void frameWriter.write(video).finally(() => {
                video.close();
                frameWriteBusy = false;
              });
            }
          } else if (nativeCanvas && canvasCtx) {
            paintNativeFrame(nativeCanvas, canvasCtx, frame, screenCaptureBox());
          }
        }
      }
    } catch {
      /* следующий кадр */
    }
    if (!nativeLive) return;
    // Сервер кадра сам ждёт следующий снимок, поэтому здесь не копим лишнюю задержку.
    const wait = Math.max(0, Math.min(4, Math.round(1000 / currentScreenFps()) - (performance.now() - started)));
    nativePump = window.setTimeout(() => void pump(), wait);
  };
  nativePump = window.setTimeout(() => void pump(), 0);

  if (track && stream) {
    track.contentHint = 'detail';
    rememberLiveTrack(track, true);
    const stop = track.stop.bind(track);
    track.stop = () => {
      stopNativePump();
      stop();
    };
    return stream;
  }
  stopNativePump();
  throw new Error('Не удалось создать дорожку демонстрации');
}

async function captureDisplayMedia(): Promise<MediaStream> {
  const resolution = screenResolution();
  const fps = currentScreenFps();
  const video: MediaTrackConstraints = { frameRate: { ideal: fps, max: fps } };
  if (resolution) {
    video.width = { ideal: resolution.width, max: resolution.width };
    video.height = { ideal: resolution.height, max: resolution.height };
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { ...video, cursor: 'always' } as MediaTrackConstraints,
    audio: false,
  });
  const track = stream.getVideoTracks()[0];
  if (track) {
    track.contentHint = 'detail';
    rememberLiveTrack(track, false);
  }
  return stream;
}

export async function capturePicked(pick: ScreenPick): Promise<MediaStream> {
  clampScreenSettings();
  if (pick.kind === 'camera') {
    const resolution = screenResolution();
    const fps = currentScreenFps();
    const video: MediaTrackConstraints = { frameRate: { ideal: fps, max: fps } };
    if (resolution) {
      video.width = { ideal: resolution.width, max: resolution.width };
      video.height = { ideal: resolution.height, max: resolution.height };
    }
    if (pick.deviceId) video.deviceId = { exact: pick.deviceId };
    const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    sharedSourceId = '';
    rememberLiveTrack(stream.getVideoTracks()[0], false);
    return stream;
  }
  sharedSourceId = pick.id;
  await rememberSelfScreenSource();
  await screenApi()?.armScreenShare?.(pick.id === 'system' ? '' : pick.id);
  const electronCapture = Boolean((window as unknown as { electronAPI?: { readScreenFrame?: unknown } }).electronAPI?.readScreenFrame);
  // Electron снимает экран через Chromium. Покадровый getSources даёт около 8 кадров и здесь больше не запасной путь.
  if (electronCapture) return captureDisplayMedia();
  if (pick.id !== 'system' && screenApi()?.startScreenCapture) return captureNative();
  return captureDisplayMedia();
}

export function stopNativeCapture(): void {
  liveTrack = null;
  sharedSourceId = '';
  stopNativePump();
}
