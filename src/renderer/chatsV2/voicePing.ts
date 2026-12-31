// Поп-ап индикатора пинга: состояние связи, график замеров и отправка журнала звонка в баг-трекер.
import { C, V, callLogLines, pingAverage, voiceRelayHost } from './rtc';
import { S, allVoiceChannels, roomById, userOf } from './store';
import { clampToViewport, layer, toast } from './overlays';
import { esc } from './util';
import { uiZoom } from '../ui-zoom';

let popEl: HTMLElement | null = null;
let popAnchor: HTMLElement | null = null;
let sending = false;
let onDown: ((e: MouseEvent) => void) | null = null;
let onWinMove: (() => void) | null = null;

function serverLabel(): string {
  if (V.channelId) {
    const room = roomById(V.roomId);
    const ch = allVoiceChannels(S.details.get(V.roomId || 0)).find((c) => c.id === V.channelId);
    const host = voiceRelayHost();
    const place = room?.kind === 'group' ? `группа ${room.name}` : `${room?.name || 'сервер'} · ${ch?.name || 'канал'}`;
    return host ? `${place} · голосовой релей` : place;
  }
  if (C.peerId) {
    const host = voiceRelayHost();
    const name = userOf(C.peerId).username || 'собеседник';
    return host ? `личный звонок · ${name} · голосовой релей` : `личный звонок · ${name}`;
  }
  return 'нет активного звонка';
}

function secureLabel(): string {
  if (V.secure) return 'Медиа защищено DTLS-SRTP';
  if (V.connecting || C.phase === 'connecting' || C.phase === 'outgoing') return 'Защита появится после установки медиа';
  if (V.channelId && !V.secure) return 'Пока нет медиасоединения с участником';
  return 'Соединение ещё не защищено';
}

function graphSvg(samples: number[]): string {
  const w = 248;
  const h = 56;
  if (!samples.length) {
    return `<svg class="cv2-vping__graph" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="M0 ${h - 8} H${w}" stroke="rgba(255,255,255,0.12)" /></svg>`;
  }
  const max = Math.max(40, ...samples);
  const step = samples.length > 1 ? w / (samples.length - 1) : w;
  const pts = samples.map((ms, i) => {
    const x = samples.length > 1 ? i * step : w / 2;
    const y = h - 6 - (ms / max) * (h - 12);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `<svg class="cv2-vping__graph" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <polyline fill="none" stroke="#70addf" stroke-width="1.6" points="${pts.join(' ')}" />
  </svg>`;
}

function bodyHtml(): string {
  const cur = V.pingMs == null ? '—' : `${V.pingMs} мс`;
  const avg = pingAverage();
  const avgText = avg == null ? '—' : `${avg} мс`;
  return `<div class="cv2-vping__head">Связь звонка</div>
    <div class="cv2-vping__place">${esc(serverLabel())}</div>
    <div class="cv2-vping__secure ${V.secure ? 'is-on' : ''}">${esc(secureLabel())}</div>
    <div class="cv2-vping__nums">
      <div><b>${esc(cur)}</b><span>сейчас</span></div>
      <div><b>${esc(avgText)}</b><span>среднее</span></div>
    </div>
    ${graphSvg(V.pingHist)}
    <button type="button" class="cv2-vping__send" data-vping-send ${sending ? 'disabled' : ''}>Отправить журнал</button>`;
}

/** Живая кнопка пинга: док пересобирает полосу, старый якорь отрывается от DOM. */
function pingButton(): HTMLElement | null {
  if (popAnchor?.isConnected) return popAnchor;
  const next = document.querySelector<HTMLElement>('.cv2-dock__ping');
  if (next) popAnchor = next;
  return next;
}

function placePop(): void {
  if (!popEl) return;
  const anchor = pingButton();
  if (!anchor) return;
  const r = anchor.getBoundingClientRect();
  // Нулевой прямоугольник бывает у оторванного или ещё не показанного якоря — не уводим поп-ап в угол.
  if (r.width <= 0 && r.height <= 0) return;
  const z = uiZoom();
  // offset* не зависит от transform появления; clampToViewport ждёт пиксели viewport.
  const h = popEl.offsetHeight * z;
  const x = r.left;
  const y = r.top - h - 8;
  clampToViewport(popEl, x, y);
}

function paintPop(): void {
  if (!popEl) return;
  popEl.innerHTML = bodyHtml();
  placePop();
}

function bindPlaceListeners(): void {
  if (onWinMove) return;
  onWinMove = () => placePop();
  window.addEventListener('resize', onWinMove);
  window.addEventListener('scroll', onWinMove, true);
}

function unbindPlaceListeners(): void {
  if (!onWinMove) return;
  window.removeEventListener('resize', onWinMove);
  window.removeEventListener('scroll', onWinMove, true);
  onWinMove = null;
}

function unbindDown(): void {
  if (!onDown) return;
  document.removeEventListener('mousedown', onDown, true);
  onDown = null;
}

export function refreshVoicePingPop(): void {
  if (!popEl || sending) return;
  // Пока курсор на карточке, цифры не перерисовываем, но якорь после пересборки дока всё равно держим.
  if (popEl.matches(':hover')) {
    placePop();
    return;
  }
  paintPop();
}

export function closeVoicePingPop(): void {
  unbindDown();
  unbindPlaceListeners();
  popEl?.remove();
  popEl = null;
  popAnchor = null;
}

async function sendLog(): Promise<void> {
  if (sending) return;
  const lines = callLogLines();
  if (!lines.length) {
    toast('Журнал звонка пуст', 'error');
    return;
  }
  sending = true;
  paintPop();
  const stamp = (at: number) => new Date(at).toISOString();
  const body = [
    'Журнал голосового соединения.',
    `Сервер: ${serverLabel()}`,
    `Защита: ${secureLabel()}`,
    `Текущий пинг: ${V.pingMs == null ? 'нет' : `${V.pingMs} мс`}`,
    `Средний пинг: ${pingAverage() == null ? 'нет' : `${pingAverage()} мс`}`,
    '',
    ...lines.map((row) => `${stamp(row.at)}  ${row.text}`),
  ].join('\n').slice(0, 7800);
  const api = (window as unknown as {
    electronAPI?: {
      bugsCreate?: (payload: {
        title: string;
        body: string;
        kind: string;
        steps?: string;
        expected?: string;
        actual?: string;
      }) => Promise<{ ok: boolean; error?: string; id?: number }>;
    };
  }).electronAPI;
  try {
    const result = await api?.bugsCreate?.({
      title: 'Журнал голосового звонка',
      body,
      kind: 'bug',
      steps: 'Открыть чат, подключиться к звонку, открыть индикатор пинга и отправить журнал.',
      expected: 'Стабильная связь с пингом до голосового сервера.',
      actual: `Пинг ${V.pingMs == null ? 'не измерен' : `${V.pingMs} мс`}, ${secureLabel().toLowerCase()}.`,
    });
    if (!result?.ok) {
      toast(result?.error === 'auth_required' || result?.error === 'no_messenger_session' ? 'Нужно войти в аккаунт' : 'Не удалось отправить журнал', 'error');
      return;
    }
    toast(result.id ? `Журнал отправлен, карточка ${result.id}` : 'Журнал отправлен', 'success');
  } catch {
    toast('Не удалось отправить журнал', 'error');
  } finally {
    sending = false;
    paintPop();
  }
}

export function toggleVoicePingPop(anchor: HTMLElement): void {
  if (popEl && (popAnchor === anchor || pingButton() === anchor)) {
    closeVoicePingPop();
    return;
  }
  closeVoicePingPop();
  const el = document.createElement('div');
  el.className = 'cv2-popout cv2-vping';
  el.innerHTML = bodyHtml();
  layer().appendChild(el);
  popEl = el;
  popAnchor = anchor;
  // Сначала считаем размер уже вставленного узла, затем ещё раз после кадра появления.
  placePop();
  bindPlaceListeners();
  requestAnimationFrame(() => {
    if (popEl !== el) return;
    el.classList.add('is-on');
    placePop();
  });
  el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-vping-send]');
    if (btn) void sendLog();
  });
  onDown = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.cv2-vping') || pingButton()?.contains(t)) return;
    closeVoicePingPop();
  };
  window.setTimeout(() => {
    if (onDown) document.addEventListener('mousedown', onDown, true);
  }, 0);
}
