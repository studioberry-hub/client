// Плеер аудиофайлов в чате. Перемотка как у видео: ответ 200 без Range сбрасывает currentTime в 0:00.

const ICO_PLAY = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M0 1.61803C0 0.724419 0.724419 0 1.61803 0C1.86923 0 2.11697 0.058484 2.34164 0.17082L13.1056 5.55279C13.6537 5.82687 14 6.38713 14 7C14 7.61287 13.6537 8.17313 13.1056 8.44721L2.34164 13.8292C2.11697 13.9415 1.86923 14 1.61803 14C0.724419 14 0 13.2756 0 12.382V1.61803Z" fill="currentColor"/></svg>`;
const ICO_PAUSE = `<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><rect width="4" height="14" rx="1.5" fill="currentColor"/><rect x="10" width="4" height="14" rx="1.5" fill="currentColor"/></svg>`;

type SeekBytes = {
  ok: boolean;
  ranges?: boolean;
  tooLarge?: boolean;
  mime?: string;
  data?: unknown;
};

type Mode = 'local' | 'probing' | 'ranges' | 'blob' | 'failed';

type Slot = {
  audio: HTMLAudioElement;
  url: string;
  name: string;
  mode: Mode;
  blob: string | null;
  pending: number | null;
  /** Доля дорожки, если метаданных ещё нет. */
  want: number | null;
  token: number;
  drag: boolean;
};

const slots = new Map<string, Slot>();

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const whole = Math.floor(sec);
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function mimeOf(header: string | undefined, name: string): string {
  const clean = String(header || '').split(';')[0].trim().toLowerCase();
  if (clean.startsWith('audio/')) return clean;
  const file = String(name || '');
  if (/\.(ogg|opus)(?:$|[?#])/i.test(file)) return 'audio/ogg';
  if (/\.wav(?:$|[?#])/i.test(file)) return 'audio/wav';
  if (/\.m4a(?:$|[?#])/i.test(file)) return 'audio/mp4';
  if (/\.weba(?:$|[?#])/i.test(file)) return 'audio/webm';
  return 'audio/mpeg';
}

function bytesOf(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return null;
}

function isLocal(src: string): boolean {
  return src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('file:');
}

function canSeek(slot: Slot): boolean {
  if (slot.mode === 'local' || slot.mode === 'blob' || slot.mode === 'ranges') return true;
  return isLocal(slot.audio.src || '');
}

function hosts(key: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-audio-key="${CSS.escape(key)}"]`));
}

function paint(slot: Slot, key: string): void {
  const dur = slot.audio.duration;
  const finite = Number.isFinite(dur) && dur > 0;
  const cur = slot.pending != null ? slot.pending : slot.audio.currentTime || 0;
  const ratio = finite ? Math.min(1, Math.max(0, cur / dur)) : slot.want != null ? slot.want : 0;
  for (const host of hosts(key)) {
    const play = host.querySelector<HTMLElement>('[data-audio-act="play"]');
    if (play) {
      play.classList.toggle('is-on', !slot.audio.paused);
      play.innerHTML = slot.audio.paused ? ICO_PLAY : ICO_PAUSE;
      play.setAttribute('aria-label', slot.audio.paused ? 'Воспроизвести' : 'Пауза');
    }
    const curEl = host.querySelector('[data-audio-cur]');
    const durEl = host.querySelector('[data-audio-dur]');
    if (curEl) curEl.textContent = fmt(cur);
    if (durEl) durEl.textContent = finite ? ` / ${fmt(dur)}` : ' / 0:00';
    const fill = host.querySelector<HTMLElement>('[data-audio-fill]');
    const thumb = host.querySelector<HTMLElement>('[data-audio-thumb]');
    if (fill) fill.style.width = `${ratio * 100}%`;
    if (thumb) thumb.style.left = `${ratio * 100}%`;
    host.classList.toggle('is-busy', slot.mode === 'probing');
  }
}

function stopOthers(except: string): void {
  for (const [key, slot] of slots) {
    if (key === except || slot.audio.paused) continue;
    slot.audio.pause();
    paint(slot, key);
  }
}

function assignTime(slot: Slot, key: string, target: number): void {
  if (!canSeek(slot)) return;
  const dur = slot.audio.duration;
  if (!Number.isFinite(dur) || dur <= 0) return;
  const t = Math.min(Math.max(0, target), Math.max(0, dur - 0.05));
  slot.pending = t;
  if (Math.abs(slot.audio.currentTime - t) < 0.25) {
    slot.pending = null;
    paint(slot, key);
    return;
  }
  try {
    slot.audio.currentTime = t;
  } catch {
    slot.pending = t;
  }
}

async function loadBytes(url: string, forceBlob: boolean): Promise<SeekBytes> {
  const api = (window as unknown as {
    electronAPI?: { mediaPrepareSeek?: (p: { url: string; forceBlob?: boolean }) => Promise<SeekBytes> };
  }).electronAPI;
  if (api?.mediaPrepareSeek) return api.mediaPrepareSeek({ url, forceBlob });
  const headers: Record<string, string> = {};
  if (!forceBlob) headers.Range = 'bytes=0-1';
  const res = await fetch(url, { headers });
  if (!forceBlob && res.status === 206) {
    try { await res.body?.cancel(); } catch { /* пробный диапазон не нужен */ }
    return { ok: true, ranges: true };
  }
  if (!res.ok && res.status !== 206) return { ok: false };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > 80 * 1024 * 1024) return { ok: true, tooLarge: true };
  return { ok: true, ranges: false, mime: res.headers.get('content-type') || '', data: buf };
}

function adoptBlob(slot: Slot, key: string, url: string, token: number): void {
  if (token !== slot.token) {
    URL.revokeObjectURL(url);
    return;
  }
  const keep = slot.pending != null ? slot.pending : slot.audio.currentTime;
  const paused = slot.audio.paused;
  if (slot.blob && slot.blob !== url) URL.revokeObjectURL(slot.blob);
  slot.blob = url;
  slot.mode = 'blob';
  slot.audio.pause();
  slot.audio.src = url;
  const resume = () => {
    if (token !== slot.token) return;
    if (keep > 0.05) assignTime(slot, key, keep);
    else slot.pending = null;
    paint(slot, key);
    if (!paused) void slot.audio.play().catch(() => paint(slot, key));
  };
  if (slot.audio.readyState >= 1) resume();
  else slot.audio.addEventListener('loadedmetadata', resume, { once: true });
}

async function prepare(slot: Slot, key: string, forceBlob: boolean): Promise<void> {
  const token = ++slot.token;
  if (!forceBlob) slot.mode = 'probing';
  paint(slot, key);
  let result: SeekBytes;
  try {
    result = await loadBytes(slot.url, forceBlob);
  } catch {
    result = { ok: false };
  }
  if (token !== slot.token) return;
  if (!result.ok || result.tooLarge) {
    if (slot.mode === 'probing' || forceBlob) slot.mode = result.ranges ? 'ranges' : 'failed';
    paint(slot, key);
    return;
  }
  if (result.ranges && !forceBlob) {
    slot.mode = 'ranges';
    if (slot.pending != null) assignTime(slot, key, slot.pending);
    paint(slot, key);
    return;
  }
  const bytes = bytesOf(result.data);
  if (!bytes) {
    slot.mode = 'failed';
    paint(slot, key);
    return;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blobUrl = URL.createObjectURL(new Blob([copy.buffer], { type: mimeOf(result.mime, slot.name || slot.url) }));
  adoptBlob(slot, key, blobUrl, token);
}

function ensure(key: string, url: string, name: string): Slot {
  const prev = slots.get(key);
  if (prev && prev.url === url) {
    if (name) prev.name = name;
    return prev;
  }
  if (prev) {
    prev.audio.pause();
    if (prev.blob) URL.revokeObjectURL(prev.blob);
    slots.delete(key);
  }
  const audio = new Audio(url);
  audio.preload = 'metadata';
  const slot: Slot = {
    audio,
    url,
    name,
    mode: isLocal(url) ? 'local' : 'probing',
    blob: null,
    pending: null,
    want: null,
    token: 0,
    drag: false,
  };
  slots.set(key, slot);
  audio.addEventListener('loadedmetadata', () => {
    if (audio.duration === Infinity) void prepare(slot, key, true);
    if (slot.want != null && Number.isFinite(audio.duration) && audio.duration > 0) {
      const t = slot.want * audio.duration;
      slot.want = null;
      assignTime(slot, key, t);
    } else if (slot.pending != null) assignTime(slot, key, slot.pending);
    paint(slot, key);
  });
  audio.addEventListener('timeupdate', () => {
    if (slot.drag) return;
    paint(slot, key);
  });
  audio.addEventListener('seeked', () => {
    const target = slot.pending;
    if (target == null) {
      paint(slot, key);
      return;
    }
    if (Math.abs(audio.currentTime - target) < 0.45) {
      slot.pending = null;
      paint(slot, key);
      return;
    }
    // Сеть без Range вернула файл с начала. Дальше играем локальную копию.
    if (target > 0.75 && audio.currentTime < 0.35 && slot.mode === 'ranges') {
      slot.mode = 'failed';
      slot.pending = target;
      void prepare(slot, key, true);
      return;
    }
    if (canSeek(slot)) assignTime(slot, key, target);
  });
  audio.addEventListener('ended', () => {
    slot.pending = null;
    paint(slot, key);
  });
  if (slot.mode === 'probing') void prepare(slot, key, false);
  return slot;
}

function ratioFrom(el: HTMLElement, clientX: number): number | null {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return null;
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}

function seekRatio(slot: Slot, key: string, ratio: number): void {
  const dur = slot.audio.duration;
  if (!Number.isFinite(dur) || dur <= 0) {
    slot.want = ratio;
    paint(slot, key);
    return;
  }
  slot.want = null;
  const target = ratio * dur;
  slot.pending = target;
  paint(slot, key);
  if (canSeek(slot)) assignTime(slot, key, target);
  else if (slot.mode === 'failed') void prepare(slot, key, true);
}

function wire(host: HTMLElement, slot: Slot): void {
  if (host.dataset.wired === '1') return;
  host.dataset.wired = '1';
  const key = host.dataset.audioKey || '';
  host.querySelector<HTMLElement>('[data-audio-act="play"]')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (slot.audio.paused) {
      stopOthers(key);
      void slot.audio.play().then(() => paint(slot, key)).catch(() => paint(slot, key));
    } else {
      slot.audio.pause();
      paint(slot, key);
    }
  });
  const seek = host.querySelector<HTMLElement>('[data-audio-act="seek"]');
  if (!seek) return;
  const move = (e: PointerEvent) => {
    const ratio = ratioFrom(seek, e.clientX);
    if (ratio == null) return;
    slot.drag = true;
    seekRatio(slot, key, ratio);
  };
  seek.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    seek.setPointerCapture(e.pointerId);
    move(e);
  });
  seek.addEventListener('pointermove', (e) => {
    if (!slot.drag) return;
    move(e);
  });
  const end = () => {
    slot.drag = false;
    paint(slot, key);
  };
  seek.addEventListener('pointerup', end);
  seek.addEventListener('pointercancel', end);
}

/** Карточка mp3/ogg вместо системного <audio controls>. */
export function audioFileHtml(url: string, name: string, key: string, fileIcon: string, downloadIcon: string): string {
  return `<div class="cv2-aplayer" data-audio-key="${esc(key)}" data-audio-url="${esc(url)}" data-audio-name="${esc(name)}">
    <div class="cv2-aplayer__top">
      <span class="cv2-att__ico">${fileIcon}</span>
      <span class="cv2-aplayer__name">${esc(name)}</span>
      <button type="button" class="cv2-ibtn is-sm" data-act="download" data-href="${esc(url)}" data-tip="Скачать">${downloadIcon}</button>
    </div>
    <div class="cv2-aplayer__bar">
      <button type="button" class="cv2-aplayer__play" data-audio-act="play" aria-label="Воспроизвести">${ICO_PLAY}</button>
      <span class="cv2-aplayer__time"><span data-audio-cur>0:00</span><span class="cv2-aplayer__dur" data-audio-dur> / 0:00</span></span>
      <div class="cv2-aplayer__seek" data-audio-act="seek">
        <div class="cv2-aplayer__track"><div class="cv2-aplayer__fill" data-audio-fill></div></div>
        <div class="cv2-aplayer__thumb" data-audio-thumb></div>
      </div>
    </div>
  </div>`;
}

export function bindAudioPlayers(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-audio-key]').forEach((host) => {
    const key = host.dataset.audioKey || '';
    const url = host.dataset.audioUrl || '';
    if (!key || !url) return;
    const slot = ensure(key, url, host.dataset.audioName || '');
    wire(host, slot);
    paint(slot, key);
  });
}
