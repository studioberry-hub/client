// WebRTC-движок чатов v2: голосовые каналы (mesh, протокол vc_*) и личные звонки (call_*).
// Без разметки UI — только состояние, аудио-элементы и сигналинг через WS мастера.
import { S, allVoiceChannels, channelAllows, getProfile, invalidate, errText, rememberUser, unwrap } from './store';
import { playGsSound, startCallRing, stopCallRing } from './sounds';
import { sameId } from './util';
import {
  capturePicked,
  chooseScreenSource,
  clampScreenSettings,
  currentScreenFps,
  currentScreenMbps,
  rememberSelfScreenSource,
  retuneLiveCapture,
  screenCaptureBox,
  screenMode,
  stopNativeCapture,
  streamQualityLabel,
} from './screen';
import { ensureUserSocial } from './social';

type WsSend = (p: Record<string, unknown>) => Promise<unknown>;
type Notify = (text: string, kind?: 'info' | 'error') => void;

let wsSend: WsSend = async () => undefined;
let notify: Notify = () => undefined;

export function rtcInit(send: WsSend, toast: Notify): void {
  wsSend = send;
  notify = (text, kind) => {
    if (kind === 'error') noteCallLog(text);
    toast(text, kind);
  };
}

// ===== Настройки устройств и громкости =====

const LS_IN = 'cv2.audioIn';
const LS_OUT = 'cv2.audioOut';
const LS_VOL = 'cv2.userVolume';

export const DEV = {
  input: localStorage.getItem(LS_IN) || '',
  output: localStorage.getItem(LS_OUT) || '',
  volumes: ((): Record<string, number> => {
    try {
      return JSON.parse(localStorage.getItem(LS_VOL) || '{}') as Record<string, number>;
    } catch {
      return {};
    }
  })(),
};

export async function listDevices(): Promise<{ inputs: MediaDeviceInfo[]; outputs: MediaDeviceInfo[] }> {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return { inputs: all.filter((d) => d.kind === 'audioinput'), outputs: all.filter((d) => d.kind === 'audiooutput') };
  } catch {
    return { inputs: [], outputs: [] };
  }
}

export async function setInputDevice(id: string): Promise<void> {
  DEV.input = id;
  localStorage.setItem(LS_IN, id);
  // Подменяем трек на лету во всех соединениях
  if (!localStream) return;
  const old = localStream;
  localStream = null;
  const fresh = await ensureMic();
  const track = fresh.getAudioTracks()[0];
  for (const pc of allPcs()) {
    for (const sender of pc.getSenders()) if (sender.track?.kind === 'audio' && track) await sender.replaceTrack(track);
  }
  old.getTracks().forEach((t) => t.stop());
  applyMuteToTracks();
  startVad();
}

export async function setOutputDevice(id: string): Promise<void> {
  DEV.output = id;
  localStorage.setItem(LS_OUT, id);
  for (const el of Array.from(audioRoot().querySelectorAll('audio'))) await sinkTo(el as HTMLAudioElement);
}

export function setUserVolume(uid: number, vol: number): void {
  DEV.volumes[String(uid)] = Math.max(0, Math.min(1, vol));
  localStorage.setItem(LS_VOL, JSON.stringify(DEV.volumes));
  const el = document.getElementById(`cv2-audio-${uid}`) as HTMLAudioElement | null;
  if (el) el.volume = DEV.volumes[String(uid)]!;
}

export function userVolume(uid: number): number {
  const v = DEV.volumes[String(uid)];
  return typeof v === 'number' ? v : 1;
}

// ===== Общее состояние =====

export const V = {
  channelId: null as number | null,
  roomId: null as number | null,
  canSpeak: true,
  muted: false,
  deafened: false,
  connecting: false,
  speaking: new Set<number>(),
  selfMuted: new Set<number>(),
  selfDeafened: new Set<number>(),
  serverMuted: new Set<number>(),
  joinedAt: 0,
  /** RTT выбранной пары ICE, миллисекунды. null — ещё нет статистики. */
  pingMs: null as number | null,
  /** Последние замеры RTT для графика. */
  pingHist: [] as number[],
  /** DTLS поднят на медиа-соединении. */
  secure: false,
  pingHost: '',
  screenSharers: new Set<number>(),
  watchUid: null as number | null,
  watchSelfDismissed: false,
};

export type CallPhase = 'outgoing' | 'incoming' | 'connecting' | 'active';

export const C = {
  peerId: null as number | null,
  phase: null as CallPhase | null,
  startedAt: 0,
  remoteSpeaking: false,
  peerMuted: false,
  screenSharing: false,
  remoteScreenSharing: false,
};

let localStream: MediaStream | null = null;
let ice: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
let iceLoaded = false;
const peers = new Map<number, RTCPeerConnection>();
const pendingIce = new Map<number, RTCIceCandidateInit[]>();
let callPc: RTCPeerConnection | null = null;
let callIce: RTCIceCandidateInit[] = [];
let callLocalSdp: RTCSessionDescriptionInit | null = null;
let callSentIce: RTCIceCandidateInit[] = [];
let callRetryAt = 0;
let ringTimer: number | null = null;

/** Пока разговор не поднялся, повторяем последний сигнал: первый легко теряется между клиентами. */
async function retryCallSignal(): Promise<void> {
  if (!C.peerId || (C.phase !== 'outgoing' && C.phase !== 'connecting')) return;
  if (C.phase === 'connecting' && callPc?.connectionState === 'connected') return;
  const now = Date.now();
  if (now - callRetryAt < 3000) return;
  callRetryAt = now;
  const peerId = C.peerId;
  if (C.phase === 'outgoing') {
    await wsSend({ type: 'call_ring', to_id: peerId, target_id: peerId, caller_name: S.me.username }).catch(() => undefined);
    return;
  }
  if (callPc?.remoteDescription && callLocalSdp?.type === 'answer') {
    await wsSend({ type: 'call_sdp_answer', to_id: peerId, target_id: peerId, sdp: callLocalSdp }).catch(() => undefined);
    return;
  }
  // Ответ уже принят, а медиа ещё нет: ранние кандидаты могли не дойти до пира.
  if (callPc?.remoteDescription && callLocalSdp?.type === 'offer') {
    for (const candidate of callSentIce) {
      await wsSend({ type: 'call_ice', to_id: peerId, target_id: peerId, candidate }).catch(() => undefined);
    }
    return;
  }
  if (!callPc || callPc.remoteDescription) return;
  if (!callPc.localDescription) {
    await wsSend({ type: 'call_answer', to_id: peerId, target_id: peerId }).catch(() => undefined);
    return;
  }
  if (callLocalSdp?.type !== 'offer') return;
  await wsSend({ type: 'call_sdp_offer', to_id: peerId, target_id: peerId, sdp: callLocalSdp }).catch(() => undefined);
  for (const candidate of callSentIce) {
    await wsSend({ type: 'call_ice', to_id: peerId, target_id: peerId, candidate }).catch(() => undefined);
  }
}

function allPcs(): RTCPeerConnection[] {
  return [...peers.values(), ...(callPc ? [callPc] : [])];
}

let lastRtcAt = 0;
let lastProbeAt = 0;
let lastLogPingAt = 0;
const offerRetryAt = new Map<number, number>();
const PING_HIST = 48;
const CALL_LOG_MAX = 80;

export type CallLogLine = { at: number; text: string };

const callLog: CallLogLine[] = [];

type RttRow = RTCStats & {
  currentRoundTripTime?: number;
  roundTripTime?: number;
  totalRoundTripTime?: number;
  responsesReceived?: number;
  state?: string;
  nominated?: boolean;
  selected?: boolean;
  selectedCandidatePairId?: string;
  dtlsState?: string;
  srtpCipher?: string;
};

function secToMs(sec?: number): number | null {
  if (typeof sec !== 'number' || !(sec > 0) || !Number.isFinite(sec)) return null;
  const ms = Math.round(sec * 1000);
  return ms > 0 && ms < 15000 ? ms : null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/** RTT только выбранной ICE-пары текущего звонка, без чужих succeeded-кандидатов. */
function rttFromStats(stats: RTCStatsReport): { ms: number | null; secure: boolean } {
  let selectedId = '';
  let secure = false;
  stats.forEach((report) => {
    const row = report as RttRow;
    if (row.type === 'transport') {
      if (row.selectedCandidatePairId) selectedId = String(row.selectedCandidatePairId);
      if (row.dtlsState === 'connected' || Boolean(row.srtpCipher)) secure = true;
    }
  });
  let selected: number | null = null;
  let inbound: number | null = null;
  stats.forEach((report) => {
    const row = report as RttRow;
    if (row.type === 'candidate-pair') {
      const chosen = selectedId ? row.id === selectedId : Boolean(row.nominated || row.selected);
      if (!chosen) return;
      selected = secToMs(row.currentRoundTripTime);
      if (selected == null && row.totalRoundTripTime && row.responsesReceived) {
        selected = secToMs(row.totalRoundTripTime / row.responsesReceived);
      }
      return;
    }
    if (row.type === 'remote-inbound-rtp') {
      const ms = secToMs(row.roundTripTime);
      if (ms != null) inbound = ms;
    }
  });
  return { ms: selected ?? inbound, secure };
}

function pushPing(ms: number): void {
  V.pingMs = ms;
  V.pingHist.push(ms);
  if (V.pingHist.length > PING_HIST) V.pingHist.splice(0, V.pingHist.length - PING_HIST);
  const now = Date.now();
  if (now - lastLogPingAt >= 5000) {
    lastLogPingAt = now;
    noteCallLog(`пинг ${ms} мс`);
  }
}

export function pingAverage(): number | null {
  return median(V.pingHist);
}

export function callLogLines(): CallLogLine[] {
  return callLog.slice();
}

export function noteCallLog(text: string): void {
  const clean = String(text || '')
    .replace(/(token|bearer|authorization|sdp|candidate|ice-pwd|ice-ufrag|password|secret|key)\s*[:=]\s*\S+/gi, '$1=[скрыто]')
    .replace(/\b[A-Za-z0-9_-]{24,}\.[A-Za-z0-9._-]{10,}\b/g, '[скрыто]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (!clean) return;
  callLog.push({ at: Date.now(), text: clean });
  if (callLog.length > CALL_LOG_MAX) callLog.splice(0, callLog.length - CALL_LOG_MAX);
}

export function resetCallLog(reason: string): void {
  callLog.length = 0;
  lastLogPingAt = 0;
  V.pingHist = [];
  noteCallLog(reason);
}

/** RTT голосового реле, если медиа ещё не дало выбранную пару. */
export function noteServerPing(ms: number): void {
  if (!V.channelId && C.phase !== 'active' && C.phase !== 'connecting') return;
  if (!(ms > 0)) return;
  if (Date.now() - lastRtcAt < 2500) return;
  pushPing(Math.round(ms));
}

/** Старый релей больше не отвечает на STUN. Живой голосовой сервер — московский origin. */
const VOICE_RELAY = '46.149.68.113';
const RETIRED_RELAY = '201.34.133.15';

function liveRelayHost(host: string): string {
  const name = String(host || '').trim();
  if (!name || name === RETIRED_RELAY) return VOICE_RELAY;
  return name;
}

/** Сервер ещё может отдать старый адрес релея. Клиент направляет ICE на живой хост. */
function rewriteIceServers(list: RTCIceServer[]): RTCIceServer[] {
  return list.map((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    const next = urls.map((url) => String(url || '').replace(RETIRED_RELAY, VOICE_RELAY));
    return { ...server, urls: Array.isArray(server.urls) ? next : next[0] };
  });
}

export function voiceRelayHost(): string {
  const servers = ice.iceServers || [];
  for (const server of servers) {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    for (const url of urls) {
      const match = String(url || '').match(/^(?:stun|turn)s?:([^:?/]+)/i);
      const host = match?.[1] || '';
      if (host && host !== 'stun.l.google.com') return liveRelayHost(host);
    }
  }
  return liveRelayHost(V.pingHost);
}

// Уже созданные peer лежат в модуле, не на window. Публикация только для чтения DevTools: микрофон не трогаем.
function publishVoiceProbe(): void {
  const pcs = allPcs();
  const probe = window as unknown as { __ucRtc?: RTCPeerConnection[]; __ucVoice?: Record<string, unknown> };
  probe.__ucRtc = pcs;
  probe.__ucVoice = {
    channelId: V.channelId,
    roomId: V.roomId,
    connecting: V.connecting,
    phase: C.phase,
    pingMs: V.pingMs,
    pingAvg: pingAverage(),
    secure: V.secure,
    host: voiceRelayHost(),
    peerCount: pcs.length,
  };
}

/** Пинг звонка: RTT выбранной пары до пира или реле, без HTTP мастера и без времени установки. */
export async function sampleVoicePing(): Promise<void> {
  const inVoice = Boolean(V.channelId) || C.phase === 'active' || C.phase === 'connecting' || C.phase === 'outgoing';
  if (!inVoice) {
    V.pingMs = null;
    V.secure = false;
    lastRtcAt = 0;
  }
  publishVoiceProbe();
  if (!inVoice) return;
  const samples: number[] = [];
  let secure = false;
  for (const pc of allPcs()) {
    try {
      const row = rttFromStats(await pc.getStats());
      if (row.secure) secure = true;
      if (row.ms != null) samples.push(row.ms);
    } catch {
      /* статистика недоступна, пока соединение не поднято */
    }
  }
  V.secure = secure;
  if (V.channelId) nudgeVoicePeers();
  if (C.phase === 'outgoing' || C.phase === 'connecting') void retryCallSignal();
  const media = median(samples);
  if (media != null) {
    lastRtcAt = Date.now();
    V.pingHost = voiceRelayHost();
    pushPing(media);
    publishVoiceProbe();
    return;
  }
  if (!iceLoaded) await loadIce();
  const host = voiceRelayHost();
  V.pingHost = host;
  const now = performance.now();
  if (now - lastProbeAt < 3000) return;
  lastProbeAt = now;
  const probe = (window as unknown as {
    electronAPI?: { voiceRelayRtt?: (host: string) => Promise<number | null> };
  }).electronAPI?.voiceRelayRtt;
  if (host && probe) {
    try {
      const ms = await probe(host);
      if (ms && ms > 0) noteServerPing(ms);
    } catch {
      /* реле не ответило — оставляем последний медиа-замер */
    }
  }
}

/** Если оффер потерялся, участник с меньшим id шлёт его снова. */
function nudgeVoicePeers(): void {
  if (!V.channelId) return;
  const now = Date.now();
  for (const uid of channelMembers(V.channelId)) {
    if (sameId(uid, S.me.id) || !shouldOffer(uid)) continue;
    const pc = peers.get(uid);
    const stuck = !pc || pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || (pc.connectionState === 'new' && !pc.remoteDescription);
    if (!stuck) continue;
    if (now - (offerRetryAt.get(uid) || 0) < 4000) continue;
    offerRetryAt.set(uid, now);
    if (pc) dropPeer(uid);
    void createPeer(uid, true);
  }
}

/** Оффер тем, кого ещё нет в mesh. Отвечающая сторона ждёт vc_offer. */
async function syncVoicePeers(): Promise<void> {
  if (!V.channelId) return;
  for (const uid of channelMembers(V.channelId)) {
    if (sameId(uid, S.me.id) || !shouldOffer(uid) || peers.has(uid)) continue;
    await createPeer(uid, true);
  }
}

// Сигналы медиа, которые пришли по SSE раньше, чем закончился HTTP-вход.
const queuedMedia: Record<string, any>[] = [];

async function flushQueuedMedia(): Promise<void> {
  if (!V.channelId || !queuedMedia.length) return;
  const batch = queuedMedia.splice(0);
  for (const msg of batch) await handleVc(msg);
}

function audioRoot(): HTMLElement {
  let el = document.getElementById('cv2-audio');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cv2-audio';
    // hidden/display:none глушит <audio> в Chromium — уводим за экран, не скрывая воспроизведение
    el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none';
    document.body.appendChild(el);
  }
  return el;
}

function asSdp(raw: unknown): RTCSessionDescriptionInit | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const o = value as Record<string, unknown>;
  const sdp = typeof o.sdp === 'string' ? o.sdp : '';
  const type = o.type === 'offer' || o.type === 'answer' || o.type === 'pranswer' ? o.type : '';
  if (!sdp || !type) return null;
  return { type, sdp };
}

function asIce(raw: unknown): RTCIceCandidateInit | null {
  if (typeof raw === 'string') {
    try {
      return asIce(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.candidate && typeof o.candidate === 'object') return asIce(o.candidate);
  const candidate = typeof o.candidate === 'string' ? o.candidate : '';
  if (!candidate) return null;
  return {
    candidate,
    sdpMid: o.sdpMid == null ? null : String(o.sdpMid),
    sdpMLineIndex: o.sdpMLineIndex == null ? null : Number(o.sdpMLineIndex),
  };
}

/** Имя и аватар собеседника: из сигнала, из списка ЛС, затем из профиля. */
function rememberCallPeer(id: number, msg?: Record<string, any>): void {
  const fromSignal = String(msg?.username || msg?.caller_name || '').trim();
  if (fromSignal && !fromSignal.startsWith('Пользователь')) {
    rememberUser({
      id,
      username: fromSignal,
      avatar_url: msg?.avatar_url ?? null,
      avatar_color: msg?.avatar_color ?? null,
    });
  }
  const dm = S.dms.find((d) => sameId(d.peer_id, id));
  if (dm?.peer_username) {
    rememberUser({
      id,
      username: dm.peer_username,
      avatar_url: dm.peer_avatar_url,
      avatar_color: dm.peer_avatar_color,
    });
  }
}

async function ensureCallPeer(id: number, msg?: Record<string, any>): Promise<void> {
  rememberCallPeer(id, msg);
  const known = S.users.get(id);
  if (known?.username && known.avatar_url) return;
  await getProfile(id);
  invalidate('voice', 'main', 'sidebar', 'header');
}

async function sinkTo(el: HTMLAudioElement): Promise<void> {
  const a = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
  if (typeof a.setSinkId !== 'function') return;
  try {
    await a.setSinkId(DEV.output || '');
  } catch {
    /* устройство пропало — остаёмся на системном */
  }
}

let iceAt = 0;

/** Конфиг запрашивается заново: пароль TURN живёт час, кэш на всё окно его протухает. */
async function loadIce(force = false): Promise<void> {
  if (!force && iceLoaded && Date.now() - iceAt < 4 * 60 * 1000) return;
  try {
    const res = await S.api.cloudRtcConfig?.();
    const list = res?.data?.iceServers || res?.iceServers;
    if (Array.isArray(list) && list.length) {
      ice = { iceServers: rewriteIceServers(list as RTCIceServer[]) };
      iceLoaded = true;
      iceAt = Date.now();
    }
  } catch {
    /* только STUN */
  }
}

async function ensureMic(): Promise<MediaStream> {
  if (localStream) return localStream;
  const audio: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  if (DEV.input) audio.deviceId = { exact: DEV.input };
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
  } catch {
    if (!DEV.input) throw new Error('Нет доступа к микрофону');
    // Сохранённый микрофон отключён — берём системный
    DEV.input = '';
    localStorage.removeItem(LS_IN);
    localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
  }
  applyMuteToTracks();
  return localStream;
}

function applyMuteToTracks(): void {
  const off = V.muted || V.deafened || (V.channelId != null && !V.canSpeak);
  localStream?.getAudioTracks().forEach((t) => {
    t.enabled = !off;
  });
}

function releaseMic(): void {
  stopVad();
  localStream?.getTracks().forEach((t) => t.stop());
  localStream = null;
}

function iceJson(c: RTCIceCandidate): RTCIceCandidateInit {
  // RTCIceCandidate через IPC сериализуется в {} — передаём примитивы
  return { candidate: String(c.candidate || ''), sdpMid: c.sdpMid ?? '0', sdpMLineIndex: Number(c.sdpMLineIndex ?? 0) };
}

function sdpJson(d: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
  return { type: d.type, sdp: d.sdp };
}

async function attachAudio(uid: number, stream: MediaStream): Promise<void> {
  let el = document.getElementById(`cv2-audio-${uid}`) as HTMLAudioElement | null;
  if (!el) {
    el = document.createElement('audio');
    el.id = `cv2-audio-${uid}`;
    el.autoplay = true;
    audioRoot().appendChild(el);
  }
  el.srcObject = stream;
  el.muted = V.deafened;
  el.volume = userVolume(uid);
  await sinkTo(el);
  const play = () => void el?.play().catch(() => undefined);
  stream.getAudioTracks().forEach((t) => {
    t.onunmute = play;
  });
  play();
}

function dropAudio(uid: number): void {
  document.getElementById(`cv2-audio-${uid}`)?.remove();
}

// ===== Детектор речи (локальный) =====

let vad: { ctx: AudioContext; raf: number; last: boolean } | null = null;

function stopVad(): void {
  if (!vad) return;
  cancelAnimationFrame(vad.raf);
  void vad.ctx.close().catch(() => undefined);
  vad = null;
}

function setMySpeaking(on: boolean): void {
  const me = S.me.id;
  if (me == null) return;
  if (on === V.speaking.has(me)) return;
  if (on) V.speaking.add(me);
  else V.speaking.delete(me);
  paintSpeaking();
  if (V.channelId) void wsSend({ type: 'vc_speaking', voice_channel_id: V.channelId, speaking: on });
}

function startVad(): void {
  stopVad();
  if (!localStream) return;
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch {
    return;
  }
  const src = ctx.createMediaStreamSource(localStream);
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  an.smoothingTimeConstant = 0.3;
  src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  const state = { ctx, raf: 0, last: false };
  vad = state;
  let quietFrames = 0;
  const tick = () => {
    if (vad !== state) return;
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i]! - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / buf.length);
    const live = !V.muted && !V.deafened && (V.channelId == null || V.canSpeak);
    // Гистерезис: включаем сразу, выключаем после ~250 мс тишины
    let on = state.last;
    if (live && rms > 0.04) {
      on = true;
      quietFrames = 0;
    } else if (++quietFrames > 15) on = false;
    if (on !== state.last) {
      state.last = on;
      // В личке channelId пустой, но кольцо «говорит» нужно и там
      if (V.channelId || C.phase) setMySpeaking(on);
    }
    state.raf = requestAnimationFrame(tick);
  };
  void ctx.resume().catch(() => undefined);
  state.raf = requestAnimationFrame(tick);
}

/** Точечное обновление колец «говорит» без полной перерисовки. */
export function paintSpeaking(): void {
  document.querySelectorAll<HTMLElement>('[data-speak-uid]').forEach((el) => {
    const uid = Number(el.dataset.speakUid);
    const on = V.speaking.has(uid) || (C.phase === 'active' && sameId(uid, C.peerId) && C.remoteSpeaking);
    el.classList.toggle('is-speaking', on);
  });
}

// ===== Голосовые каналы =====

export function channelMembers(channelId: number): number[] {
  return S.voiceMembers.get(channelId) || [];
}

function setChannelMembers(channelId: number, ids: number[]): void {
  S.voiceMembers.set(channelId, [...new Set(ids.map(Number).filter(Boolean))]);
}

/** Оффер шлёт клиент с меньшим UUID. Локальные числа id на двух окнах не совпадают. */
function shouldOffer(otherId: number): boolean {
  const mine = S.me.key;
  const theirs = S.userKeys.get(Number(otherId)) || '';
  if (mine && theirs && mine !== theirs) return mine < theirs;
  return Number(S.me.id) < Number(otherId);
}

function dropPeer(uid: number): void {
  const pc = peers.get(uid);
  pendingIce.delete(uid);
  if (pc) {
    try {
      pc.close();
    } catch {
      /* уже закрыт */
    }
  }
  peers.delete(uid);
  dropAudio(uid);
  detachVcScreen(uid);
  V.speaking.delete(uid);
}

async function createPeer(uid: number, offerer: boolean): Promise<RTCPeerConnection | null> {
  if (peers.has(uid)) return peers.get(uid)!;
  if (sameId(uid, S.me.id) || !V.channelId) return null;
  const stream = await ensureMic();
  const pc = new RTCPeerConnection(ice);
  peers.set(uid, pc);
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  if (screenStream) addScreenSender(pc, screenStream);
  pc.onicecandidate = (e) => {
    if (!e.candidate || !V.channelId) return;
    void wsSend({ type: 'vc_ice', voice_channel_id: V.channelId, target_id: uid, to_id: uid, candidate: iceJson(e.candidate) });
  };
  pc.ontrack = (e) => {
    const remote = e.streams[0] || new MediaStream([e.track]);
    if (e.track.kind === 'video') attachVcRemoteScreen(uid, remote);
    else if (document.getElementById(`cv2-audio-${uid}`)) playScreenAudio(uid, remote);
    else void attachAudio(uid, remote);
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') {
      noteCallLog(`обрыв связи с участником ${uid}`);
      // Переподключение: оффер всегда делает участник с меньшим id
      dropPeer(uid);
      if (shouldOffer(uid) && V.channelId) void createPeer(uid, true);
    }
    if (pc.connectionState === 'disconnected') noteCallLog(`связь с участником ${uid} прервана`);
  };
  if (offerer) {
    const offer = await pc.createOffer({ offerToReceiveAudio: true });
    await pc.setLocalDescription(offer);
    void wsSend({ type: 'vc_offer', voice_channel_id: V.channelId, target_id: uid, to_id: uid, sdp: sdpJson(offer) });
  }
  return pc;
}

async function flushPeerIce(uid: number): Promise<void> {
  const pc = peers.get(uid);
  const q = pendingIce.get(uid);
  if (!pc || !q?.length || !pc.remoteDescription) return;
  pendingIce.delete(uid);
  for (const c of q) await pc.addIceCandidate(c).catch(() => undefined);
}

export async function vcJoin(channelId: number, roomId: number): Promise<boolean> {
  if (sameId(V.channelId, channelId)) return true;
  const voice = allVoiceChannels(S.details.get(roomId)).find((c) => c.id === channelId);
  if (voice && !channelAllows(roomId, voice, 'connect')) {
    notify('Нет права подключаться к этому каналу', 'error');
    return false;
  }
  if (C.phase) await callHangup();
  if (V.channelId) await vcLeave(false);
  V.connecting = true;
  invalidate('voice', 'sidebar', 'main');
  await loadIce(true);
  try {
    await ensureMic();
  } catch (e) {
    V.connecting = false;
    notify('Нет доступа к микрофону: ' + errText(e), 'error');
    invalidate('voice', 'sidebar', 'main');
    return false;
  }
  let joined: { can_speak?: boolean; started_at?: number | null; members?: { id: number; username?: string; self_muted?: boolean; self_deafened?: boolean; server_muted?: boolean }[] } | null = null;
  try {
    joined = unwrap<{ can_speak?: boolean; members?: { id: number; username?: string; self_muted?: boolean; self_deafened?: boolean; server_muted?: boolean }[] }>(
      await S.api.cloudJoinVoiceChannel?.(channelId),
      'Не удалось подключиться',
    );
    V.canSpeak = joined?.can_speak !== false;
  } catch (e) {
    V.connecting = false;
    releaseMic();
    notify(errText(e), 'error');
    invalidate('voice', 'sidebar', 'main');
    return false;
  }
  V.channelId = channelId;
  V.roomId = roomId;
  resetCallLog(`вход в голосовой канал ${channelId}`);
  publishVoiceProbe();
  if (voice && !channelAllows(roomId, voice, 'speak')) {
    V.canSpeak = false;
    V.muted = true;
  }
  // Длительность созвона общая: серверное время старта канала, а не момент своего входа.
  V.joinedAt = Number(joined?.started_at) || Date.now();
  if (joined?.started_at) S.voiceStarted.set(channelId, Number(joined.started_at));
  V.connecting = false;
  S.voiceRoom.set(channelId, roomId);
  const fromHttp = (joined?.members || []).map((m) => Number(m.id)).filter((id) => id > 0);
  for (const m of joined?.members || []) {
    if (m.username) rememberUser({ id: m.id, username: m.username });
    if (m.self_muted) V.selfMuted.add(m.id);
    if (m.self_deafened) V.selfDeafened.add(m.id);
    if (m.server_muted) V.serverMuted.add(m.id);
  }
  // Ответ join — полный состав. SSE мог прийти раньше и добавить людей, пока channelId ещё пустой.
  setChannelMembers(channelId, [...channelMembers(channelId), ...fromHttp, ...(S.me.id ? [S.me.id] : [])]);
  if (!V.canSpeak) V.muted = true;
  applyMuteToTracks();
  await flushQueuedMedia().catch(() => undefined);
  await syncVoicePeers().catch(() => undefined);
  await wsSend({ type: 'vc_join', voice_channel_id: channelId, room_id: roomId });
  publishState();
  playGsSound('connect');
  startVad();
  invalidate('voice', 'sidebar', 'main');
  return true;
}

export async function vcLeave(sound = true): Promise<void> {
  const ch = V.channelId;
  if (!ch) return;
  noteCallLog('выход из голосового канала');
  setMySpeaking(false);
  if (C.screenSharing) void stopScreenShare(false);
  for (const uid of [...peers.keys()]) dropPeer(uid);
  V.screenSharers.clear();
  V.watchUid = null;
  releaseMic();
  V.channelId = null;
  V.roomId = null;
  queuedMedia.length = 0;
  publishVoiceProbe();
  V.speaking.clear();
  if (S.me.id) setChannelMembers(ch, channelMembers(ch).filter((id) => id !== S.me.id));
  await wsSend({ type: 'vc_leave', voice_channel_id: ch }).catch(() => undefined);
  void S.api.cloudLeaveVoiceChannel?.(ch);
  if (sound) playGsSound('hangup');
  if (!channelMembers(ch).length) S.voiceStarted.delete(ch);
  invalidate('voice', 'sidebar', 'main', 'header');
}

function publishState(): void {
  const me = S.me.id;
  if (me != null) {
    if (V.muted || V.deafened) V.selfMuted.add(me);
    else V.selfMuted.delete(me);
    if (V.deafened) V.selfDeafened.add(me);
    else V.selfDeafened.delete(me);
  }
  if (V.channelId) void wsSend({ type: 'vc_state', voice_channel_id: V.channelId, muted: V.muted, deafened: V.deafened });
}

export function toggleMute(): void {
  if (V.channelId && !V.canSpeak && V.muted) {
    notify('Нет права говорить на этом сервере', 'error');
    return;
  }
  // Как в Discord: снятие мута при оглушении снимает и оглушение
  if (V.muted && V.deafened) V.deafened = false;
  V.muted = !V.muted;
  applyMuteToTracks();
  for (const el of Array.from(audioRoot().querySelectorAll('audio'))) (el as HTMLAudioElement).muted = V.deafened;
  if (V.muted) setMySpeaking(false);
  publishState();
  invalidate('voice', 'sidebar', 'main');
}

export function toggleDeafen(): void {
  V.deafened = !V.deafened;
  applyMuteToTracks();
  for (const el of Array.from(audioRoot().querySelectorAll('audio'))) (el as HTMLAudioElement).muted = V.deafened;
  if (V.deafened) setMySpeaking(false);
  publishState();
  invalidate('voice', 'sidebar', 'main');
}

/** События vc_* — часть рассылается всем (vc_joined/vc_left), часть только участникам канала. */
export async function handleVc(msg: Record<string, any>): Promise<void> {
  const type = String(msg.type);
  const ch = Number(msg.voice_channel_id) || 0;
  const from = Number(msg.from_id ?? msg.user_id) || 0;
  if (msg.room_id && ch) S.voiceRoom.set(ch, Number(msg.room_id));

  if (type === 'vc_joined') {
    const ids = Array.isArray(msg.members) ? msg.members.map((m: any) => Number(m.user_id ?? m.id)).filter((id: number) => id > 0) : [];
    for (const m of msg.members || []) {
      const uid = Number(m.user_id ?? m.id);
      if (m.self_muted) V.selfMuted.add(uid);
      else if (!sameId(uid, S.me.id)) V.selfMuted.delete(uid);
      if (m.self_deafened) V.selfDeafened.add(uid);
      else if (!sameId(uid, S.me.id)) V.selfDeafened.delete(uid);
      if (m.server_muted) V.serverMuted.add(uid);
      else V.serverMuted.delete(uid);
    }
    // Пользователь в каждый момент только в одном канале — убираем его из остальных
    for (const [cid, list] of S.voiceMembers) if (cid !== ch && list.includes(from)) setChannelMembers(cid, list.filter((x) => x !== from));
    const prev = channelMembers(ch);
    // Полный список сервера заменяет состав. Короткий «кто вошёл» не должен стирать тех, кто уже был.
    const next = ids.length ? (ids.length >= prev.length ? ids : [...new Set([...prev, ...ids])]) : [...prev, from];
    setChannelMembers(ch, next);
    const started = Number(msg.startedAt) || 0;
    if (next.length && started > 0) S.voiceStarted.set(ch, started);
    else if (!next.length) S.voiceStarted.delete(ch);
    if (sameId(ch, V.channelId)) {
      await syncVoicePeers();
      if (!sameId(from, S.me.id)) playGsSound('connect');
    }
    invalidate('sidebar', 'voice', 'main', 'aside', 'header');
    return;
  }

  if (type === 'vc_left') {
    if (ch) setChannelMembers(ch, channelMembers(ch).filter((x) => x !== from));
    else for (const [cid, list] of S.voiceMembers) setChannelMembers(cid, list.filter((x) => x !== from));
    if (ch) {
      const started = Number(msg.startedAt) || 0;
      if (channelMembers(ch).length && started > 0) S.voiceStarted.set(ch, started);
      else S.voiceStarted.delete(ch);
    }
    V.selfMuted.delete(from);
    V.selfDeafened.delete(from);
    V.speaking.delete(from);
    if (sameId(ch, V.channelId) || (!ch && peers.has(from))) {
      dropPeer(from);
      if (!sameId(from, S.me.id)) playGsSound('hangup');
    }
    invalidate('sidebar', 'voice', 'main', 'aside', 'header');
    return;
  }

  if (type === 'vc_state') {
    if (msg.muted) V.selfMuted.add(from);
    else V.selfMuted.delete(from);
    if (msg.deafened) V.selfDeafened.add(from);
    else V.selfDeafened.delete(from);
    invalidate('sidebar', 'voice', 'main');
    return;
  }

  if (type === 'vc_server_muted') {
    const uid = Number(msg.user_id);
    if (msg.enabled) V.serverMuted.add(uid);
    else V.serverMuted.delete(uid);
    if (sameId(uid, S.me.id)) {
      V.canSpeak = !msg.enabled;
      V.muted = Boolean(msg.enabled) || V.muted;
      applyMuteToTracks();
    }
    invalidate('sidebar', 'voice', 'main');
    return;
  }

  if (type === 'vc_force_disconnected') {
    await vcLeave();
    notify(String(msg.reason || 'Вас отключили от голосового канала'), 'error');
    return;
  }

  if (type === 'vc_moved') {
    const roomId = Number(msg.room_id) || V.roomId || 0;
    await vcLeave(false);
    if (ch && roomId) await vcJoin(ch, roomId);
    return;
  }

  if (type === 'vc_speaking') {
    if (!sameId(ch, V.channelId) || sameId(from, S.me.id)) return;
    if (msg.speaking) V.speaking.add(from);
    else V.speaking.delete(from);
    paintSpeaking();
    return;
  }

  if (!V.channelId) {
    if (queuedMedia.length > 40) queuedMedia.shift();
    queuedMedia.push(msg);
    return;
  }
  if (ch && !sameId(ch, V.channelId)) return;

  if (type === 'vc_screen_start') {
    if (!sameId(from, S.me.id)) {
      V.screenSharers.add(from);
      invalidate('voice', 'main');
    }
    return;
  }
  if (type === 'vc_screen_stop') {
    V.screenSharers.delete(from);
    detachVcScreen(from);
    invalidate('voice', 'main');
    return;
  }

  if (type === 'vc_offer' && msg.sdp) {
    const prev = peers.get(from);
    if (prev && (prev.connectionState === 'failed' || prev.connectionState === 'disconnected' || prev.connectionState === 'closed')) {
      dropPeer(from);
    }
    const pc = await createPeer(from, false);
    if (!pc) return;
    const remote = asSdp(msg.sdp);
    if (!remote) return;
    // Повтор того же оффера: ответ уже есть, шлём его ещё раз, не ломая signalingState.
    // Новый SDP при stable — пересогласование после старта или остановки стрима.
    if (pc.currentRemoteDescription && pc.localDescription?.type === 'answer' && pc.signalingState === 'stable') {
      if (pc.currentRemoteDescription.sdp === remote.sdp) {
        void wsSend({ type: 'vc_answer', voice_channel_id: V.channelId, target_id: from, to_id: from, sdp: sdpJson(pc.localDescription) });
        return;
      }
    }
    try {
      if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({ type: 'rollback' });
      await pc.setRemoteDescription(remote);
    } catch {
      return;
    }
    await flushPeerIce(from);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    void wsSend({ type: 'vc_answer', voice_channel_id: V.channelId, target_id: from, to_id: from, sdp: sdpJson(answer) });
    return;
  }
  if (type === 'vc_answer' && msg.sdp) {
    const pc = peers.get(from);
    if (!pc) return;
    const remote = asSdp(msg.sdp);
    if (!remote) return;
    await pc.setRemoteDescription(remote);
    await flushPeerIce(from);
    return;
  }
  if (type === 'vc_ice' && msg.candidate) {
    const iceCand = asIce(msg.candidate);
    if (!iceCand) return;
    const pc = peers.get(from);
    if (!pc || !pc.remoteDescription) {
      const q = pendingIce.get(from) || [];
      q.push(iceCand);
      pendingIce.set(from, q);
      return;
    }
    await pc.addIceCandidate(iceCand).catch(() => undefined);
  }
}

// ===== Личные звонки =====

let remoteVad: { ctx: AudioContext; raf: number } | null = null;

function watchRemote(stream: MediaStream): void {
  stopRemoteVad();
  try {
    const ctx = new AudioContext();
    void ctx.resume().catch(() => undefined);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const st = { ctx, raf: 0 };
    remoteVad = st;
    let quiet = 0;
    const tick = () => {
      if (remoteVad !== st) return;
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += ((buf[i]! - 128) / 128) ** 2;
      const loud = Math.sqrt(sum / buf.length) > 0.035;
      let on = C.remoteSpeaking;
      if (loud) {
        on = true;
        quiet = 0;
      } else if (++quiet > 15) on = false;
      if (on !== C.remoteSpeaking) {
        C.remoteSpeaking = on;
        paintSpeaking();
      }
      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  } catch {
    /* без индикатора речи */
  }
}

function stopRemoteVad(): void {
  if (!remoteVad) return;
  cancelAnimationFrame(remoteVad.raf);
  void remoteVad.ctx.close().catch(() => undefined);
  remoteVad = null;
}

function newCallPc(peerId: number): RTCPeerConnection {
  const pc = new RTCPeerConnection(ice);
  callPc = pc;
  callIce = [];
  callSentIce = [];
  callLocalSdp = null;
  localStream?.getTracks().forEach((t) => pc.addTrack(t, localStream!));
  if (screenStream) addScreenSender(pc, screenStream);
  pc.onicecandidate = (e) => {
    if (!e.candidate) return;
    const init = iceJson(e.candidate);
    callSentIce.push(init);
    void wsSend({ type: 'call_ice', to_id: peerId, target_id: peerId, candidate: init });
  };
  pc.ontrack = (e) => {
    const stream = e.streams[0] || new MediaStream([e.track]);
    if (e.track.kind === 'video') attachRemoteScreen(stream);
    else if (document.getElementById(`cv2-audio-${peerId}`)) playScreenAudio(peerId, stream);
    else {
      void attachAudio(peerId, stream);
      watchRemote(stream);
    }
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      const audio = document.getElementById(`cv2-audio-${peerId}`) as HTMLAudioElement | null;
      void audio?.play().catch(() => undefined);
      if (C.phase !== 'active') {
        C.phase = 'active';
        // Если сервер уже прислал время ответа, локальные часы его не сдвигают.
        if (!C.startedAt) C.startedAt = Date.now();
        invalidate('voice', 'main', 'sidebar', 'header');
      }
    }
    if (pc.connectionState === 'failed') {
      noteCallLog('обрыв медиасоединения звонка');
      notify('Соединение со звонком потеряно', 'error');
      void callHangup();
    }
    if (pc.connectionState === 'disconnected') noteCallLog('медиасоединение звонка прервано');
  };
  return pc;
}

function clearRingTimer(): void {
  if (ringTimer != null) window.clearTimeout(ringTimer);
  ringTimer = null;
}

function resetCall(sound: 'hangup' | 'reject' | null): void {
  const had = C.phase != null;
  if (C.screenSharing) void stopScreenShare(false);
  stopRemoteScreenView();
  clearRingTimer();
  stopCallRing();
  stopRemoteVad();
  try {
    callPc?.close();
  } catch {
    /* уже закрыт */
  }
  callPc = null;
  callIce = [];
  callLocalSdp = null;
  callSentIce = [];
  callRetryAt = 0;
  if (C.peerId) dropAudio(C.peerId);
  if (!V.channelId) releaseMic();
  C.peerId = null;
  C.phase = null;
  C.startedAt = 0;
  C.remoteSpeaking = false;
  if (had) noteCallLog(sound === 'reject' ? 'звонок отклонён' : 'звонок завершён');
  V.pingMs = null;
  V.secure = false;
  if (had && sound) playGsSound(sound);
  invalidate('voice', 'main', 'sidebar', 'header');
}

export async function callStart(peerId: number): Promise<void> {
  if (C.phase) {
    if (sameId(C.peerId, peerId)) return;
    await callHangup();
  }
  if (V.channelId) await vcLeave(false);
  await loadIce(true);
  try {
    await ensureMic();
  } catch (e) {
    notify('Нет доступа к микрофону: ' + errText(e), 'error');
    return;
  }
  // Глушение с голосового канала оставляло микрофон и чужой звук выключенными
  if (V.deafened) V.deafened = false;
  applyMuteToTracks();
  C.peerId = peerId;
  C.phase = 'outgoing';
  resetCallLog(`исходящий звонок ${peerId}`);
  void ensureCallPeer(peerId);
  startVad();
  await wsSend({ type: 'call_ring', to_id: peerId, target_id: peerId, caller_name: S.me.username });
  startCallRing('outgoing');
  // Без ответа 45 секунд — сбрасываем как Discord
  ringTimer = window.setTimeout(() => {
    if (C.phase === 'outgoing') {
      notify('Нет ответа');
      void callHangup();
    }
  }, 45000);
  invalidate('voice', 'main', 'sidebar', 'header');
}

export async function callAccept(): Promise<void> {
  if (C.phase !== 'incoming' || !C.peerId) return;
  const peerId = C.peerId;
  if (V.channelId) await vcLeave(false);
  clearRingTimer();
  stopCallRing();
  await loadIce(true);
  try {
    await ensureMic();
  } catch (e) {
    notify('Нет доступа к микрофону: ' + errText(e), 'error');
    await callDecline();
    return;
  }
  if (V.deafened) V.deafened = false;
  applyMuteToTracks();
  C.phase = 'connecting';
  resetCallLog(`принят звонок ${peerId}`);
  newCallPc(peerId);
  startVad();
  const answered = (await wsSend({ type: 'call_answer', to_id: peerId, target_id: peerId })) as { startedAt?: number } | null;
  if (Number(answered?.startedAt) > 0) C.startedAt = Number(answered?.startedAt);
  invalidate('voice', 'main', 'sidebar', 'header');
}

export async function callDecline(): Promise<void> {
  if (!C.peerId) return;
  await wsSend({ type: 'call_reject', to_id: C.peerId, target_id: C.peerId }).catch(() => undefined);
  resetCall('reject');
}

export async function callHangup(): Promise<void> {
  if (!C.peerId) return;
  await wsSend({ type: 'call_hangup', to_id: C.peerId, target_id: C.peerId }).catch(() => undefined);
  resetCall('hangup');
}

export function callToggleMute(): void {
  V.muted = !V.muted;
  applyMuteToTracks();
  invalidate('voice', 'main');
}

let callSignalChain: Promise<void> = Promise.resolve();

export function handleCall(msg: Record<string, any>): Promise<void> {
  // SSE не ждёт предыдущий сигнал: два ответа иначе одновременно пишут в одно соединение.
  const run = callSignalChain.then(() => handleCallNow(msg), () => handleCallNow(msg));
  callSignalChain = run.then(() => undefined, () => undefined);
  return run;
}

async function handleCallNow(msg: Record<string, any>): Promise<void> {
  const type = String(msg.type);
  const from = Number(msg.from_id ?? msg.user_id) || 0;
  if (!from) {
    console.info('[voice] rx', type, 'drop', 'no-from', 'sdp', Boolean(msg.sdp), 'cand', Boolean(msg.candidate));
    return;
  }

  if (type === 'call_ring') {
    if (C.phase) {
      // Уже в звонке — занято
      if (!sameId(C.peerId, from)) void wsSend({ type: 'call_reject', to_id: from, target_id: from, reason: 'busy' });
      return;
    }
    C.peerId = from;
    C.phase = 'incoming';
    void ensureCallPeer(from, msg);
    startCallRing('incoming');
    ringTimer = window.setTimeout(() => {
      if (C.phase === 'incoming') resetCall(null);
    }, 45000);
    invalidate('voice', 'main', 'sidebar', 'header');
    return;
  }
  if (!sameId(from, C.peerId)) {
    console.info('[voice] rx', type, 'drop', 'peer', 'phase', C.phase || 'idle');
    return;
  }

  if (type === 'call_reject') {
    notify(msg.reason === 'busy' ? 'Пользователь сейчас в другом звонке' : msg.reason === 'blocked' ? 'Не удалось позвонить' : 'Звонок отклонён');
    resetCall('reject');
    return;
  }
  if (type === 'call_hangup') {
    resetCall('hangup');
    return;
  }
  if (type === 'call_answer' && C.phase === 'outgoing') {
    clearRingTimer();
    stopCallRing();
    C.phase = 'connecting';
    if (Number(msg.startedAt) > 0) C.startedAt = Number(msg.startedAt);
    const pc = newCallPc(from);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    callLocalSdp = sdpJson(offer);
    await wsSend({ type: 'call_sdp_offer', to_id: from, target_id: from, sdp: callLocalSdp });
    invalidate('voice', 'main', 'sidebar', 'header');
    return;
  }
  if (type === 'call_sdp_offer' && msg.sdp) {
    // Отвечает только окно, которое приняло вызов. Иначе второе окно шлёт свой answer и глушит разговор.
    if (!callPc || (C.phase !== 'connecting' && C.phase !== 'active')) {
      if (C.phase === 'incoming') resetCall(null);
      return;
    }
    const desc = asSdp(msg.sdp);
    if (!desc) return;
    if (callPc.remoteDescription && callLocalSdp?.type === 'answer' && callPc.currentRemoteDescription?.sdp === desc.sdp) {
      await wsSend({ type: 'call_sdp_answer', to_id: from, target_id: from, sdp: callLocalSdp });
      return;
    }
    try {
      if (callPc.signalingState === 'have-local-offer') await callPc.setLocalDescription({ type: 'rollback' });
      await callPc.setRemoteDescription(desc);
      for (const c of callIce.splice(0)) await callPc.addIceCandidate(c).catch(() => undefined);
      const answer = await callPc.createAnswer();
      await callPc.setLocalDescription(answer);
      callLocalSdp = sdpJson(answer);
      await wsSend({ type: 'call_sdp_answer', to_id: from, target_id: from, sdp: callLocalSdp });
    } catch (e) {
      notify('Не удалось ответить на звонок: ' + errText(e), 'error');
      noteCallLog('ошибка ответа на звонок');
    }
    return;
  }
  if (type === 'call_sdp_answer' && msg.sdp && callPc) {
    const desc = asSdp(msg.sdp);
    if (!desc) return;
    // Повтор того же ответа: соединение уже stable, второй setRemoteDescription ломает звонок.
    if (callPc.signalingState === 'stable' && callPc.currentRemoteDescription) return;
    if (callPc.signalingState !== 'have-local-offer') return;
    try {
      await callPc.setRemoteDescription(desc);
      for (const c of callIce.splice(0)) await callPc.addIceCandidate(c).catch(() => undefined);
    } catch (e) {
      notify('Не удалось соединить звонок: ' + errText(e), 'error');
      noteCallLog('ошибка установки звонка');
    }
    return;
  }
  if (type === 'call_ice' && msg.candidate) {
    const iceCand = asIce(msg.candidate);
    if (!iceCand) return;
    if (!callPc || !callPc.remoteDescription) {
      callIce.push(iceCand);
      return;
    }
    await callPc.addIceCandidate(iceCand).catch(() => undefined);
  }

  if (type === 'call_screen_start') {
    if (sameId(from, C.peerId)) expectVideo = 'screen';
    return;
  }
  if (type === 'call_screen_stop') {
    if (sameId(from, C.peerId)) stopRemoteScreenView();
    invalidate('voice', 'main');
    return;
  }
}

/** Выход из всего голосового при логауте/закрытии. */
export async function rtcShutdown(): Promise<void> {
  if (C.phase) await callHangup();
  if (V.channelId) await vcLeave(false);
}

// ===== Демонстрация экрана =====

let screenStream: MediaStream | null = null;
let remoteScreenStream: MediaStream | null = null;
let expectVideo: 'screen' | 'camera' | null = null;
const vcScreenStreams = new Map<number, MediaStream>();
const screenAudioEls = new Map<number, HTMLAudioElement>();
const renegotiateQueue = new WeakMap<RTCPeerConnection, Promise<void>>();

function addScreenSender(pc: RTCPeerConnection, stream: MediaStream): void {
  const track = stream.getVideoTracks()[0];
  if (track && !pc.getSenders().some((s) => s.track === track)) {
    const sender = pc.addTrack(track, stream);
    preferScreenCodec(pc, sender);
    void tuneVideoSender(sender);
  }
  for (const audio of stream.getAudioTracks()) {
    if (!pc.getSenders().some((s) => s.track === audio)) pc.addTrack(audio, stream);
  }
}

function dropSenders(pc: RTCPeerConnection, stream: MediaStream | null): void {
  if (!stream) return;
  const ids = new Set(stream.getTracks().map((t) => t.id));
  for (const sender of [...pc.getSenders()]) {
    if (sender.track && ids.has(sender.track.id)) {
      try {
        pc.removeTrack(sender);
      } catch {
        /* уже снят */
      }
    }
  }
}

function writeScreenEncoding(params: RTCRtpSendParameters, track?: MediaStreamTrack | null): void {
  if (!params.encodings?.length) params.encodings = [{}];
  const enc = params.encodings[0]!;
  enc.maxBitrate = Math.round(currentScreenMbps() * 1_000_000);
  enc.maxFramerate = currentScreenFps();
  const box = screenCaptureBox();
  const height = track?.getSettings().height || 0;
  // Масштаб сразу режет уже снятый кадр, даже если захват ещё не успел сменить размер.
  enc.scaleResolutionDownBy = box && height > box.height ? Math.max(1, height / box.height) : 1;
  enc.priority = 'high';
  enc.networkPriority = 'high';
  // Разрешение держим: иначе кодировщик сначала превращает текст в мыло.
  params.degradationPreference = 'maintain-resolution';
  if (track) track.contentHint = 'detail';
}

function preferScreenCodec(pc: RTCPeerConnection, sender: RTCRtpSender): void {
  const transceiver = pc.getTransceivers().find((item) => item.sender === sender);
  const caps = RTCRtpSender.getCapabilities?.('video');
  if (!transceiver || !caps?.codecs.length) return;
  const rank = (mime: string) => (/h264/i.test(mime) ? 0 : /vp9/i.test(mime) ? 1 : /vp8/i.test(mime) ? 2 : 3);
  const codecs = [...caps.codecs].sort((a, b) => rank(a.mimeType) - rank(b.mimeType));
  try {
    transceiver.setCodecPreferences(codecs);
  } catch {
    /* часть сборок не даёт менять порядок кодеков */
  }
}

async function tuneVideoSender(sender: RTCRtpSender): Promise<void> {
  try {
    const params = sender.getParameters();
    writeScreenEncoding(params, sender.track);
    await sender.setParameters(params);
  } catch {
    // Параметры появляются после первого кадра — повторяем один раз.
    window.setTimeout(() => {
      try {
        const params = sender.getParameters();
        writeScreenEncoding(params, sender.track);
        void sender.setParameters(params);
      } catch {
        /* отправитель уже снят */
      }
    }, 120);
  }
}

function screenSenders(): RTCRtpSender[] {
  const track = screenStream?.getVideoTracks()[0];
  if (!track) return [];
  const out: RTCRtpSender[] = [];
  if (callPc) out.push(...callPc.getSenders().filter((sender) => sender.track === track));
  for (const pc of peers.values()) out.push(...pc.getSenders().filter((sender) => sender.track === track));
  return out;
}

export async function retuneLiveScreen(): Promise<void> {
  clampScreenSettings();
  await retuneLiveCapture();
  await Promise.all(screenSenders().map((sender) => tuneVideoSender(sender)));
}

function renegotiate(pc: RTCPeerConnection, send: (sdp: RTCSessionDescriptionInit) => Promise<unknown> | void): Promise<void> {
  const prev = renegotiateQueue.get(pc) || Promise.resolve();
  const job = prev.catch(() => undefined).then(async () => {
    if (pc.connectionState === 'closed' || pc.signalingState === 'closed') return;
    for (let i = 0; i < 30 && pc.signalingState !== 'stable'; i += 1) {
      await new Promise((r) => window.setTimeout(r, 40));
    }
    if (pc.signalingState !== 'stable') return;
    const offer = await pc.createOffer();
    if (pc.signalingState !== 'stable') return;
    await pc.setLocalDescription(offer);
    const local = pc.localDescription;
    if (local) await send(sdpJson(local));
  });
  renegotiateQueue.set(pc, job);
  return job;
}

function playScreenAudio(uid: number, stream: MediaStream): void {
  if (!stream.getAudioTracks().length) return;
  let el = screenAudioEls.get(uid);
  if (!el) {
    el = document.createElement('audio');
    el.autoplay = true;
    audioRoot().appendChild(el);
    screenAudioEls.set(uid, el);
  }
  el.srcObject = stream;
  el.muted = V.deafened;
  void el.play().catch(() => undefined);
}

function stopScreenAudio(uid: number): void {
  const el = screenAudioEls.get(uid);
  if (!el) return;
  el.srcObject = null;
  el.remove();
  screenAudioEls.delete(uid);
}

function attachVcRemoteScreen(uid: number, stream: MediaStream): void {
  vcScreenStreams.set(uid, stream);
  V.screenSharers.add(uid);
  playScreenAudio(uid, stream);
  stream.getVideoTracks().forEach((track) => {
    track.onended = () => {
      detachVcScreen(uid);
      invalidate('voice', 'main');
    };
  });
  invalidate('voice', 'main');
}

function detachVcScreen(uid: number): void {
  vcScreenStreams.delete(uid);
  V.screenSharers.delete(uid);
  const video = document.getElementById(`cv2-vc-screen-${uid}`) as HTMLVideoElement | null;
  if (video) video.srcObject = null;
  stopScreenAudio(uid);
}

function attachRemoteScreen(stream: MediaStream): void {
  remoteScreenStream = stream;
  C.remoteScreenSharing = true;
  expectVideo = null;
  if (C.peerId) playScreenAudio(C.peerId, stream);
  stream.getVideoTracks().forEach((track) => {
    track.onended = () => {
      stopRemoteScreenView();
      invalidate('voice', 'main');
    };
  });
  invalidate('voice', 'main');
}

function stopRemoteScreenView(): void {
  remoteScreenStream = null;
  C.remoteScreenSharing = false;
  if (C.peerId) stopScreenAudio(C.peerId);
}

function holdRemoteFrame(video: HTMLVideoElement): void {
  const hint = video as HTMLVideoElement & { playoutDelayHint?: number };
  if (hint.playoutDelayHint !== 0.04) hint.playoutDelayHint = 0.04;
}

function bindScreenThumbs(uid: number, stream: MediaStream): void {
  document.querySelectorAll(`[data-screen-thumb="${uid}"]`).forEach((node) => {
    const el = node as HTMLVideoElement;
    if (el.srcObject === stream) return;
    el.muted = true;
    el.srcObject = stream;
    void el.play().catch(() => undefined);
  });
}

function remoteQualityLabel(video: HTMLVideoElement | null): string {
  const height = video?.videoHeight || 0;
  if (height <= 0) return '';
  return height >= 2000 ? '4K' : height >= 1400 ? '1440p' : height >= 1000 ? '1080p' : height >= 700 ? '720p' : `${height}p`;
}

function paintLiveQuality(uid: number, text: string): void {
  if (!text) return;
  document.querySelectorAll(`[data-screen-live="${uid}"] span`).forEach((node) => {
    if (node.textContent !== text) node.textContent = text;
  });
}

function stopLocalPreview(): void {
  const video = document.getElementById('cv2-screen-preview') as HTMLVideoElement | null;
  if (video) video.srcObject = null;
}

function bindLocalPreview(stream: MediaStream): void {
  const video = document.getElementById('cv2-screen-preview') as HTMLVideoElement | null;
  if (!video || video.srcObject === stream) return;
  video.muted = true;
  video.srcObject = stream;
  void video.play().catch(() => undefined);
}

export function bindScreenPreviews(): void {
  if (screenStream) bindLocalPreview(screenStream);
  if (screenStream && S.me.id != null) {
    paintLiveQuality(S.me.id, streamQualityLabel());
  }
  const callRemote = document.getElementById('cv2-screen-view') as HTMLVideoElement | null;
  if (callRemote && remoteScreenStream && callRemote.srcObject !== remoteScreenStream) {
    callRemote.muted = true;
    callRemote.srcObject = remoteScreenStream;
    holdRemoteFrame(callRemote);
    void callRemote.play().catch(() => undefined);
  }
  if (callRemote && C.peerId != null) paintLiveQuality(C.peerId, remoteQualityLabel(callRemote));
  for (const [uid, stream] of vcScreenStreams) {
    const el = document.getElementById(`cv2-vc-screen-${uid}`) as HTMLVideoElement | null;
    if (el && el.srcObject !== stream) {
      el.muted = true;
      el.srcObject = stream;
      holdRemoteFrame(el);
      void el.play().catch(() => undefined);
    }
    bindScreenThumbs(uid, stream);
    paintLiveQuality(uid, remoteQualityLabel(el));
  }
}

async function signalVoiceMembers(type: string): Promise<void> {
  if (!V.channelId) return;
  const ch = V.channelId;
  const targets = channelMembers(ch).filter((id) => !sameId(id, S.me.id));
  await Promise.all(targets.map((uid) => wsSend({ type, voice_channel_id: ch, target_id: uid, to_id: uid }).catch(() => undefined)));
}

async function publishScreen(start: boolean): Promise<void> {
  if (callPc && C.peerId && C.phase === 'active') {
    const peer = C.peerId;
    if (start && screenStream) addScreenSender(callPc, screenStream);
    await renegotiate(callPc, (sdp) => wsSend({ type: 'call_sdp_offer', renegotiate: true, to_id: peer, target_id: peer, sdp }));
    await wsSend({ type: start ? 'call_screen_start' : 'call_screen_stop', to_id: peer, target_id: peer });
  }
  if (V.channelId) {
    const ch = V.channelId;
    for (const [uid, pc] of peers) {
      if (start && screenStream) addScreenSender(pc, screenStream);
      await renegotiate(pc, (sdp) => wsSend({ type: 'vc_offer', voice_channel_id: ch, target_id: uid, to_id: uid, sdp }));
    }
    await signalVoiceMembers(start ? 'vc_screen_start' : 'vc_screen_stop');
  }
}

export async function startScreenShare(): Promise<void> {
  const inCall = C.phase === 'active' && Boolean(C.peerId && callPc);
  const inVc = Boolean(V.channelId);
  if (!inCall && !inVc) {
    notify('Демонстрация доступна в звонке или голосовом канале', 'error');
    return;
  }
  if (C.screenSharing) return;
  if (S.me.id != null) await ensureUserSocial(S.me.id, true).catch(() => null);
  await rememberSelfScreenSource();
  clampScreenSettings();
  let pick: Awaited<ReturnType<typeof chooseScreenSource>> = null;
  try {
    pick = await chooseScreenSource();
  } catch (e) {
    notify('Не удалось открыть выбор экрана: ' + errText(e), 'error');
    return;
  }
  if (!pick) return;
  try {
    screenStream = await capturePicked(pick);
  } catch (e) {
    const msg = errText(e);
    if (!/notallowed|permission denied|abort/i.test(msg)) notify('Не удалось начать демонстрацию: ' + msg, 'error');
    return;
  }
  C.screenSharing = true;
  V.watchSelfDismissed = false;
  const track = screenStream.getVideoTracks()[0];
  if (track) track.onended = () => void stopScreenShare();
  await publishScreen(true);
  invalidate('voice', 'main', 'sidebar');
}

export async function stopScreenShare(publish = true): Promise<void> {
  if (!C.screenSharing && !screenStream) return;
  const stream = screenStream;
  if (callPc) dropSenders(callPc, stream);
  for (const pc of peers.values()) dropSenders(pc, stream);
  stream?.getTracks().forEach((t) => t.stop());
  screenStream = null;
  C.screenSharing = false;
  stopLocalPreview();
  stopNativeCapture();
  if (publish) await publishScreen(false);
  invalidate('voice', 'main', 'sidebar');
}

export function watchScreen(uid: number | null): void {
  if (uid != null && S.me.id != null && sameId(uid, S.me.id)) V.watchSelfDismissed = false;
  else if (uid == null && C.screenSharing) V.watchSelfDismissed = true;
  V.watchUid = uid;
  invalidate('voice', 'main');
}

export function screenStreamOf(uid: number): MediaStream | null {
  if (S.me.id != null && sameId(uid, S.me.id)) return screenStream;
  if (C.peerId != null && sameId(uid, C.peerId) && remoteScreenStream) return remoteScreenStream;
  return vcScreenStreams.get(uid) || null;
}
