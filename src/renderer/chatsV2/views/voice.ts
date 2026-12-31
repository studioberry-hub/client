// Голосовые сцены: экран голосового канала сервера и области звонка над лентой (ЛС и группа).
import { IC, VCI } from '../icons';
import { S, allVoiceChannels, groupVoiceId, roomById, userOf } from '../store';
import { C, V, channelMembers } from '../rtc';
import { hasPrimePlan } from '../social';
import { avatarHtml, esc, sameId } from '../util';

// ===== Однократная анимация появления плиток =====

const ENTER_MS = 420;
const seenAt = new Map<number, number>();
let seenScope = '';

function enterAttrs(scope: string, uid: number): { cls: string; style: string } {
  if (scope !== seenScope) {
    seenScope = scope;
    seenAt.clear();
  }
  const now = Date.now();
  let t = seenAt.get(uid);
  if (t == null) {
    t = now;
    seenAt.set(uid, t);
  }
  const age = now - t;
  return age < ENTER_MS ? { cls: ' is-enter', style: ` style="animation-delay:-${age}ms"` } : { cls: '', style: '' };
}

// ===== Плитки участников звонка =====

function tile(uid: number, scope: string, size: 'lg' | 'md' = 'lg'): string {
  const u = userOf(uid);
  const me = sameId(uid, S.me.id);
  const muted = me ? V.muted : V.selfMuted.has(uid) || V.serverMuted.has(uid);
  const deaf = me ? V.deafened : V.selfDeafened.has(uid);
  const speaking = V.speaking.has(uid) || (C.phase === 'active' && sameId(uid, C.peerId) && C.remoteSpeaking);
  const enter = enterAttrs(scope, uid);
  const badges = `${muted ? `<span class="cv2-tile__badge" data-tip="Микрофон выключен">${VCI.micOff(14)}</span>` : ''}${deaf ? `<span class="cv2-tile__badge" data-tip="Звук выключен">${VCI.soundOff(14)}</span>` : ''}`;
  return `<div class="cv2-tile is-${size}${speaking ? ' is-speaking' : ''}${enter.cls}" data-speak-uid="${uid}" data-act="user" data-uid="${uid}" data-ctx="voice-user"${enter.style}>
    ${avatarHtml(u.username, u.avatar_url, u.avatar_color, { size: size === 'lg' ? 64 : 52 })}
    <span class="cv2-tile__name"><span>${esc(u.username)}</span>${badges}</span>
  </div>`;
}

// ===== Кнопки управления голосом =====

export function voiceControls(kind: 'voice' | 'call', variant: 'stage' | 'panel'): string {
  const leave = kind === 'call' ? 'call-hangup' : 'vc-leave';
  const z = variant === 'stage' ? 20 : 16;
  const sel = variant === 'stage' ? 10 : 8;
  return `<div class="cv2-vctrls is-${variant}">
    <div class="cv2-vdev">
      <button type="button" class="cv2-vctl${C.screenSharing ? ' is-live' : ''}" data-act="${C.screenSharing ? 'screen-stop' : 'screen-start'}" data-tip="${C.screenSharing ? 'Остановить демонстрацию' : 'Демонстрация экрана'}">${C.screenSharing ? VCI.screenOff(z) : VCI.screen(z)}</button>
      ${C.screenSharing ? `<button type="button" class="cv2-vctl is-chev" data-act="screen-quality" data-tip="Качество стрима" aria-haspopup="menu">${VCI.selector(sel)}</button>` : ''}
    </div>
    <div class="cv2-vdev">
      <button type="button" class="cv2-vctl${V.muted ? ' is-off' : ''}" data-act="toggle-mute" data-tip="${V.muted ? 'Включить микрофон' : 'Выключить микрофон'}">${V.muted ? VCI.micOff(z) : VCI.mic(z)}</button>
      <button type="button" class="cv2-vctl is-chev" data-act="dev-menu" data-kind="in" data-tip="Устройство ввода" aria-haspopup="menu">${VCI.selector(sel)}</button>
    </div>
    <div class="cv2-vdev">
      <button type="button" class="cv2-vctl${V.deafened ? ' is-off' : ''}" data-act="toggle-deafen" data-tip="${V.deafened ? 'Включить звук' : 'Выключить звук'}">${V.deafened ? VCI.soundOff(z) : VCI.sound(z)}</button>
      <button type="button" class="cv2-vctl is-chev" data-act="dev-menu" data-kind="out" data-tip="Устройство вывода" aria-haspopup="menu">${VCI.selector(sel)}</button>
    </div>
    <button type="button" class="cv2-vctl" data-act="audio-settings" data-tip="Настройки голоса">${VCI.gear(z)}</button>
    ${variant === 'stage' ? `<button type="button" class="cv2-vctl is-leave" data-act="${leave}" data-tip="Отключиться">${VCI.hangup(z)}</button>` : ''}
  </div>`;
}

function isSharing(uid: number): boolean {
  if (S.me.id != null && sameId(uid, S.me.id)) return C.screenSharing;
  if (C.phase === 'active' && C.peerId != null && sameId(uid, C.peerId) && C.remoteScreenSharing) return true;
  return V.screenSharers.has(uid);
}

function focusedWatch(members: number[]): number | null {
  if (!C.screenSharing) V.watchSelfDismissed = false;
  if (V.watchUid != null) {
    if (members.some((id) => sameId(id, V.watchUid)) && isSharing(V.watchUid)) return V.watchUid;
    V.watchUid = null;
  }
  if (C.screenSharing && S.me.id != null && !V.watchSelfDismissed && members.some((id) => sameId(id, S.me.id))) return S.me.id;
  const remote = members.find((id) => isSharing(id) && !sameId(id, S.me.id));
  return remote ?? null;
}

function cardGrid(count: number): { cols: number; rows: number } {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (count === 2) return { cols: 2, rows: 1 };
  if (count <= 5) return { cols: 2, rows: Math.ceil(count / 2) };
  if (count <= 9) return { cols: 3, rows: Math.ceil(count / 3) };
  const cols = Math.min(4, Math.ceil(Math.sqrt(count)));
  return { cols, rows: Math.ceil(count / cols) };
}

function voiceCard(uid: number, scope: string, opts: { streaming: boolean; watching: boolean; compact: boolean }): string {
  const u = userOf(uid);
  const me = sameId(uid, S.me.id);
  const muted = me ? V.muted : V.selfMuted.has(uid) || V.serverMuted.has(uid);
  const deaf = me ? V.deafened : V.selfDeafened.has(uid);
  const speaking = V.speaking.has(uid) || (C.phase === 'active' && sameId(uid, C.peerId) && C.remoteSpeaking);
  const enter = enterAttrs(scope, uid);
  const extra = enter.style.replace(/^\s*style="/, '').replace(/"$/, '');
  const color = u.avatar_color || '#2b2d31';
  const icons = `${muted ? `<span class="cv2-vcard__ico" data-tip="Микрофон выключен">${VCI.micOff(14)}</span>` : ''}${deaf ? `<span class="cv2-vcard__ico" data-tip="Звук выключен">${VCI.soundOff(14)}</span>` : ''}`;
  const watch = opts.streaming && !opts.watching
    ? `<button type="button" class="cv2-vcard__watch" data-act="screen-watch" data-uid="${uid}">Смотреть стрим</button>`
    : '';
  const live = opts.streaming ? `<span class="cv2-vcard__live">В эфире</span>` : '';
  // Своё превью в карточке не крутим: второй живой кадр снова попадает в захват собственного окна.
  const face = opts.watching && !me
    ? `<video class="cv2-vcard__video" data-screen-thumb="${uid}" autoplay playsinline muted></video>`
    : avatarHtml(u.username, u.avatar_url, u.avatar_color, { size: opts.compact ? 48 : 80 });
  return `<div class="cv2-vcard${speaking ? ' is-speaking' : ''}${opts.streaming ? ' is-live' : ''}${enter.cls}" style="--tile:${esc(color)}${extra ? `;${extra}` : ''}" data-speak-uid="${uid}" data-act="user" data-uid="${uid}" data-ctx="voice-user">
    <span class="cv2-vcard__bg"></span>
    <span class="cv2-vcard__face">${face}</span>
    ${watch}${live}
    <span class="cv2-vcard__tag">${icons}<span>${esc(u.username)}</span></span>
  </div>`;
}

function streamLiveBadge(uid: number, quality: string): string {
  const prime = hasPrimePlan(uid)
    ? `<img class="cv2-screen__prime" src="../../assets/badges/uclient/prime_subscribtion.svg" width="16" height="16" alt="">`
    : '';
  const text = `<span>${quality ? esc(quality) : ''}</span>`;
  return `<div class="cv2-screen__live" data-screen-live="${uid}">${prime}${text}<b>В ЭФИРЕ</b></div>`;
}

function screenLayout(where: 'stage' | 'call', peerName = ''): string {
  const remotes = [...V.screenSharers].filter((id) => !sameId(id, S.me.id));
  const local = C.screenSharing;
  const callRemote = where === 'call' && C.remoteScreenSharing;
  if (!local && !remotes.length && !callRemote) return '';
  const full = `<button type="button" class="cv2-screen__full" data-act="screen-fullscreen" data-tip="На весь экран">${IC.expand(16)}</button>`;
  const qualityBtn = `<button type="button" class="cv2-screen__quality" data-act="screen-quality" data-tip="Качество стрима">${IC.gear(16)}</button>`;
  const remoteHtml = remotes
    .map((id) => {
      return `<div class="cv2-screen" data-screen-uid="${id}"><video id="cv2-vc-screen-${id}" autoplay playsinline muted></video>${streamLiveBadge(id, '')}${full}</div>`;
    })
    .join('');
  const callHtml = callRemote
    ? `<div class="cv2-screen"><video id="cv2-screen-view" autoplay playsinline muted></video>${streamLiveBadge(C.peerId || 0, '')}${full}</div>`
    : '';
  const localHtml = local
    ? `<div class="cv2-screen is-local"><video id="cv2-screen-preview" autoplay playsinline muted></video>${streamLiveBadge(S.me.id || 0, '')}${qualityBtn}${full}</div>`
    : '';
  return `<div class="cv2-screens">${remoteHtml}${callHtml}${localHtml}</div>`;
}

// ===== Голосовой канал сервера =====

export function renderVoiceStage(roomId: number, vcId: number): string {
  const ch = allVoiceChannels(S.details.get(roomId)).find((c) => c.id === vcId);
  const members = channelMembers(vcId);
  const joined = sameId(V.channelId, vcId);
  const connecting = V.connecting && !joined;
  if (!joined) {
    const full = Boolean(ch?.user_limit) && members.length >= (ch?.user_limit || 0);
    const empty = !members.length;
    return `<div class="cv2-stage is-lobby${empty ? ' is-empty' : ''}">
      <div class="cv2-stage__lobby">
        <span class="cv2-stage__ico">${IC.speaker(28)}</span>
        <div class="cv2-stage__title">${esc(ch?.name || 'Голосовой канал')}</div>
        <div class="cv2-stage__sub">${members.length ? `Сейчас в канале: ${members.length}` : 'Сейчас в голосовом канале никого нет'}</div>
        ${members.length ? `<div class="cv2-stage__faces">${members.slice(0, 8).map((id) => {
          const u = userOf(id);
          return `<span data-speak-uid="${id}" data-tip="${esc(u.username)}">${avatarHtml(u.username, u.avatar_url, u.avatar_color, { size: 32 })}</span>`;
        }).join('')}</div>` : ''}
        <button type="button" class="cv2-btn is-join" data-act="vc-join" data-room="${roomId}" data-vc="${vcId}" ${full || connecting ? 'disabled' : ''}>${connecting ? 'Подключение…' : full ? 'Канал заполнен' : 'Присоединиться'}</button>
      </div>
    </div>`;
  }
  const scope = `vc:${vcId}:${V.joinedAt}`;
  const focus = focusedWatch(members);
  const grid = cardGrid(members.length);
  const cards = members.map((id) => voiceCard(id, scope, { streaming: isSharing(id), watching: focus != null && sameId(id, focus), compact: focus != null })).join('');
  if (focus == null) {
    return `<div class="cv2-stage">
      <div class="cv2-stage__body is-cards">
        <div class="cv2-stage__grid is-cards" style="--cols:${grid.cols};--rows:${grid.rows}">${cards}</div>
      </div>
      <div class="cv2-stage__dock">${voiceControls('voice', 'stage')}</div>
    </div>`;
  }
  const mine = S.me.id != null && sameId(focus, S.me.id);
  const videoId = mine ? 'cv2-screen-preview' : `cv2-vc-screen-${focus}`;
  const media = `<video id="${videoId}" autoplay playsinline muted></video>`;
  return `<div class="cv2-stage is-watch">
    <div class="cv2-stage__body is-watch">
      <div class="cv2-screens"><div class="cv2-screen" data-screen-uid="${focus}">
        ${media}
        ${streamLiveBadge(focus, '')}
        <button type="button" class="cv2-screen__full" data-act="screen-fullscreen" data-tip="На весь экран">${IC.expand(16)}</button>
        <button type="button" class="cv2-screen__hide" data-act="screen-unwatch" data-tip="Свернуть стрим">${IC.close(14)}</button>
        ${mine ? `<button type="button" class="cv2-screen__quality" data-act="screen-quality" data-tip="Качество стрима">${IC.gear(16)}</button>` : ''}
      </div></div>
      <div class="cv2-stage__strip">${cards}</div>
    </div>
    <div class="cv2-stage__dock">${voiceControls('voice', 'stage')}</div>
  </div>`;
}

// ===== Область звонка в ЛС =====

export function renderDmCallArea(peerId: number): string {
  if (!C.phase || !sameId(C.peerId, peerId)) return '';
  const u = userOf(peerId);
  if (C.phase === 'incoming') {
    return `<div class="cv2-callarea is-ringing">
      <div class="cv2-callarea__ring">${avatarHtml(u.username, u.avatar_url, u.avatar_color, { size: 64 })}</div>
      <div class="cv2-callarea__title">${esc(u.username)}</div>
      <div class="cv2-callarea__sub">Входящий звонок…</div>
      <div class="cv2-callarea__ctrls">
        <button type="button" class="cv2-vctl is-accept" data-act="call-accept" data-tip="Принять">${IC.phone(18)}</button>
        <button type="button" class="cv2-vctl is-leave" data-act="call-decline" data-tip="Отклонить">${VCI.hangup(18)}</button>
      </div>
    </div>`;
  }
  const scope = `call:${peerId}`;
  const status = C.phase === 'outgoing' ? 'Вызов…' : C.phase === 'connecting' ? 'Соединение…' : '';
  const screens = C.phase === 'active' ? screenLayout('call', u.username) : '';
  if (screens) {
    return `<div class="cv2-callarea is-active is-screen">
      ${screens}
      <div class="cv2-callarea__ctrls">${voiceControls('call', 'stage')}</div>
    </div>`;
  }
  return `<div class="cv2-callarea ${C.phase === 'active' ? 'is-active' : 'is-wait'}">
    <div class="cv2-callarea__tiles">
      ${S.me.id != null ? tile(S.me.id, scope, 'md') : ''}
      <div class="${C.phase === 'active' ? '' : 'cv2-callarea__pulse'}">${tile(peerId, scope, 'md')}</div>
    </div>
    ${status ? `<div class="cv2-callarea__sub">${status}</div>` : ''}
    <div class="cv2-callarea__ctrls">${voiceControls('call', 'stage')}</div>
  </div>`;
}

// ===== Область группового звонка =====

export function renderGroupCallArea(roomId: number): string {
  const vc = groupVoiceId(roomId);
  if (!vc) return '';
  const members = channelMembers(vc);
  const joined = sameId(V.channelId, vc);
  if (!members.length && !joined) return '';
  const room = roomById(roomId);
  const scope = `vc:${vc}:${joined ? V.joinedAt : 'idle'}`;
  const screens = joined ? screenLayout('stage') : '';
  return `<div class="cv2-callarea ${joined ? 'is-active' : 'is-idle'}${screens ? ' is-screen' : ''}">
    ${screens}
    <div class="cv2-callarea__tiles">${members.map((id) => tile(id, scope, 'md')).join('')}</div>
    ${
      joined
        ? `<div class="cv2-callarea__ctrls">${voiceControls('voice', 'stage')}</div>`
        : `<div class="cv2-callarea__sub">Идёт звонок в «${esc(room?.name || 'группе')}»</div>
           <div class="cv2-callarea__ctrls"><button type="button" class="cv2-btn is-success is-sm" data-act="group-call" data-room="${roomId}">${IC.phone(14)}<span>Присоединиться</span></button></div>`
    }
  </div>`;
}
