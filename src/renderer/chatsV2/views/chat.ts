// Экран беседы: шапка (ЛС/группа/канал), лента, композер и управление прокруткой/патчами ленты.
import { IC, IMG, channelMark, composerIcon } from '../icons';
import { bindAudioPlayers } from '../audioPlayer';
import { bindVoicePlayers } from '../voicePlayer';
import { destroyStickers, mountStickers } from '../stickers';
import {
  S,
  allTextChannels,
  allVoiceChannels,
  channelAllows,
  conv,
  groupVoiceId,
  isOnline,
  isRoomOwner,
  membersShown,
  profileShown,
  roomById,
  userOf,
} from '../store';
import { C, V } from '../rtc';
import { botBadge, esc, plainPreview, sameId } from '../util';
import { groupIcon, statusLine, userAvatar } from './sidebar';
import { appendHtml, msgHtml, olderHtml, renderFeed, stickerToken, tintReactions, typingHtml, type FeedCtx } from './messages';
import { patchNicknameMarks } from '../social';
import { syncChatScrollbars } from '../scrollOverlay';
import type { ConvKey, Message, TextChannel } from '../types';

function formatCallClock(from: number): string {
  if (!from) return '';
  const s = Math.max(0, Math.floor((Date.now() - from) / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return h ? `${h}:${pad(m % 60)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

// ===== Контекст беседы =====

export function feedCtx(): FeedCtx | null {
  const v = S.view;
  if (v.kind === 'dm') {
    return { key: `dm:${v.peerId}`, kind: 'dm', roomId: null, moderator: true, readOnly: false, title: userOf(v.peerId).username, peerId: v.peerId };
  }
  if (v.kind === 'group') {
    const d = S.details.get(v.roomId);
    const ch = d?.default_channel_id ?? d?.text_channels?.[0]?.id;
    if (!ch) return null;
    return { key: `ch:${ch}`, kind: 'group', roomId: v.roomId, moderator: isRoomOwner(v.roomId), readOnly: false, title: roomById(v.roomId)?.name || 'Группа' };
  }
  if (v.kind === 'server' && v.voiceId && S.ui.voiceChatOpen) {
    const ch = allVoiceChannels(S.details.get(v.roomId)).find((c) => c.id === v.voiceId);
    return {
      key: `ch:${v.voiceId}`,
      kind: 'channel',
      roomId: v.roomId,
      moderator: Boolean(ch && channelAllows(v.roomId, ch, 'manage_messages')),
      readOnly: !ch || !channelAllows(v.roomId, ch, 'send_messages'),
      noFiles: !ch || !channelAllows(v.roomId, ch, 'attach_files'),
      noReact: !ch || !channelAllows(v.roomId, ch, 'add_reactions'),
      noVoice: !ch || !channelAllows(v.roomId, ch, 'send_voice_messages'),
      title: ch?.name || 'голосовой канал',
    };
  }
  if (v.kind === 'server' && v.channelId && !v.voiceId) {
    const ch = allTextChannels(S.details.get(v.roomId)).find((c) => c.id === v.channelId);
    return {
      key: `ch:${v.channelId}`,
      kind: 'channel',
      roomId: v.roomId,
      moderator: Boolean(ch && channelAllows(v.roomId, ch, 'manage_messages')),
      readOnly: !ch || !channelAllows(v.roomId, ch, 'send_messages'),
      noFiles: !ch || !channelAllows(v.roomId, ch, 'attach_files'),
      noReact: !ch || !channelAllows(v.roomId, ch, 'add_reactions'),
      noVoice: !ch || !channelAllows(v.roomId, ch, 'send_voice_messages'),
      title: ch?.name || 'канал',
    };
  }
  return null;
}

export function activeChannel(): TextChannel | undefined {
  const v = S.view;
  if (v.kind !== 'server' || !v.channelId) return undefined;
  return allTextChannels(S.details.get(v.roomId)).find((c) => c.id === v.channelId);
}

// ===== Шапки =====

function headSearch(): string {
  // Тот же каркас, что у поиска друзей и каталога модов.
  return `<label class="cv2-hsearch">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="5.5" stroke="currentColor" stroke-width="1.5"/><path d="M11 11L15 15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
    <input type="text" data-input="chat-search" placeholder="Поиск в чате" value="${esc(S.ui.asidePanel?.kind === 'search' ? S.ui.asidePanel.query : '')}" autocomplete="off">
  </label>`;
}

function pinsBtn(): string {
  const on = S.ui.asidePanel?.kind === 'pins';
  return `<button type="button" class="cv2-ibtn ${on ? 'is-on' : ''}" data-act="toggle-pins" data-tip="Закреплённые сообщения" data-tip-side="bottom">${IMG.pin(16)}</button>`;
}

export function renderDmHead(peerId: number): string {
  const u = userOf(peerId);
  const inCall = C.phase && sameId(C.peerId, peerId);
  const callClock = inCall && C.phase === 'active' && C.startedAt ? `<span class="cv2-callclock" data-timer="${C.startedAt}">${formatCallClock(C.startedAt)}</span>` : '';
  const profileOn = profileShown() && !S.ui.asidePanel;
  return `<div class="cv2-head__title">
      <button type="button" class="cv2-head__user" data-act="user" data-uid="${peerId}">
        ${userAvatar(peerId, 32, 'var(--cv2-bg-main)', false)}
        <span class="cv2-head__who"><span class="cv2-head__uname">${esc(u.username)}${u.bot ? botBadge() : ''}${callClock}</span><span class="cv2-head__status">${esc(statusLine(peerId))}</span></span>
      </button>
    </div>
    <div class="cv2-head__tools">
      <button type="button" class="cv2-ibtn ${inCall ? 'is-live' : ''}" data-act="${inCall ? 'call-hangup' : 'call-start'}" data-peer="${peerId}" data-tip="${inCall ? 'Завершить звонок' : 'Начать голосовой звонок'}" data-tip-side="bottom">${inCall ? IC.phoneOff(16) : IMG.call(16)}</button>
      ${pinsBtn()}
      <button type="button" class="cv2-ibtn" data-act="create-group" data-peer="${peerId}" data-tip="Добавить друзей в беседу" data-tip-side="bottom">${IMG.addUser(16)}</button>
      <button type="button" class="cv2-ibtn is-toggle ${profileOn ? 'is-on' : ''}" data-act="toggle-profile" data-tip="${profileOn ? 'Скрыть профиль' : 'Показать профиль'}" data-tip-side="bottom">${IMG.people(16)}</button>
      ${headSearch()}
    </div>`;
}

export function renderGroupHead(roomId: number): string {
  const g = roomById(roomId);
  const total = g?.members_total || g?.members?.length || 0;
  const vc = groupVoiceId(roomId);
  const inVoice = vc != null && sameId(V.channelId, vc);
  const groupStarted = vc != null ? S.voiceStarted.get(vc) || 0 : 0;
  const groupClock = groupStarted && (S.voiceMembers.get(vc!) || []).length ? `<span class="cv2-callclock" data-timer="${groupStarted}">${formatCallClock(groupStarted)}</span>` : '';
  const membersOn = membersShown() && !S.ui.asidePanel;
  const owner = isRoomOwner(roomId);
  const name = esc(g?.name || 'Группа');
  return `<div class="cv2-head__title" data-ctx="group" data-room="${roomId}">
      <span class="cv2-head__gava" ${owner ? `data-act="group-avatar" data-room="${roomId}" data-tip="Сменить аватар" data-tip-side="bottom"` : ''}>${g ? groupIcon(g, 32) : ''}</span>
      <span class="cv2-head__who">
        ${
          owner
            ? `<button type="button" class="cv2-head__uname is-editable" data-act="group-rename" data-room="${roomId}" data-tip="Изменить название" data-tip-side="bottom">${name}</button>`
            : `<span class="cv2-head__uname">${name}</span>`
        }
        <span class="cv2-head__status">${total} участник${total % 10 === 1 && total % 100 !== 11 ? '' : total % 10 >= 2 && total % 10 <= 4 && (total % 100 < 10 || total % 100 >= 20) ? 'а' : 'ов'}${groupClock}</span>
      </span>
    </div>
    <div class="cv2-head__tools">
      <button type="button" class="cv2-ibtn ${inVoice ? 'is-live' : ''}" data-act="${inVoice ? 'vc-leave' : 'group-call'}" data-room="${roomId}" data-tip="${inVoice ? 'Покинуть звонок' : 'Начать групповой звонок'}" data-tip-side="bottom">${inVoice ? IC.phoneOff(16) : IMG.call(16)}</button>
      ${pinsBtn()}
      <button type="button" class="cv2-ibtn" data-act="group-add" data-room="${roomId}" data-tip="Добавить друзей" data-tip-side="bottom">${IMG.addUser(16)}</button>
      <button type="button" class="cv2-ibtn is-toggle ${membersOn ? 'is-on' : ''}" data-act="toggle-members" data-tip="Список участников" data-tip-side="bottom">${IMG.people(16)}</button>
      ${headSearch()}
    </div>`;
}

export function renderChannelHead(roomId: number, channelId: number): string {
  const ch = allTextChannels(S.details.get(roomId)).find((c) => c.id === channelId);
  const membersOn = membersShown() && !S.ui.asidePanel;
  const ico = channelMark(ch?.channel_kind, 18);
  return `<div class="cv2-head__title">
      <span class="cv2-head__ico is-ch">${ico}</span>
      <span class="cv2-head__name">${esc(ch?.name || 'канал')}</span>
      ${ch?.topic ? `<span class="cv2-head__divider"></span><span class="cv2-head__topic" data-tip="${esc(ch.topic)}" data-tip-side="bottom">${esc(ch.topic)}</span>` : ''}
    </div>
    <div class="cv2-head__tools">
      ${pinsBtn()}
      <button type="button" class="cv2-ibtn is-toggle ${membersOn ? 'is-on' : ''}" data-act="toggle-members" data-tip="Список участников" data-tip-side="bottom">${IMG.people(16)}</button>
      ${headSearch()}
    </div>`;
}

export function renderVoiceHead(roomId: number, vcId: number): string {
  const ch = allVoiceChannels(S.details.get(roomId)).find((c) => c.id === vcId);
  const chatOn = S.ui.voiceChatOpen;
  const started = S.voiceStarted.get(vcId) || 0;
  const live = started > 0 && (S.voiceMembers.get(vcId) || []).length > 0;
  return `<div class="cv2-head__title">
      <span class="cv2-head__ico is-ch">${channelMark('voice', 18)}</span>
      <span class="cv2-head__name">${esc(ch?.name || 'Голосовой канал')}</span>
      ${live ? `<span class="cv2-callclock" data-timer="${started}">${formatCallClock(started)}</span>` : ''}
    </div>
    <div class="cv2-head__tools">
      <button type="button" class="cv2-ibtn is-toggle ${chatOn ? 'is-on' : ''}" data-act="toggle-voice-chat" data-tip="${chatOn ? 'Скрыть чат канала' : 'Чат канала'}" data-tip-side="bottom">${IC.chat(16)}</button>
    </div>`;
}

// ===== Композер =====

function placeholder(ctx: FeedCtx): string {
  if (ctx.readOnly) return 'У вас нет прав на отправку сообщений в этом канале';
  if (ctx.kind === 'dm') return `Написать @${userOf(ctx.peerId).username}`;
  if (ctx.kind === 'group') return `Написать в ${ctx.title}`;
  if (S.view.kind === 'server' && S.view.voiceId) return `Написать в ${ctx.title}`;
  return `Написать в #${ctx.title}`;
}

/** Короткий текст исходного сообщения для плашки ответа. */
function replyPreview(msg: { text?: string | null; attachment_name?: string | null; deleted?: boolean }): string {
  if (msg.deleted) return 'Сообщение удалено';
  if (stickerToken(msg.text)) return 'Стикер';
  const text = plainPreview(msg.text, 90);
  if (text) return text;
  return msg.attachment_name || 'Вложение';
}

export function renderComposer(ctx: FeedCtx): string {
  const reply = S.ui.replyTo && S.ui.replyTo.key === ctx.key ? S.ui.replyTo.msg : null;
  const draft = S.ui.drafts.get(ctx.key) || '';
  const blocked = ctx.kind === 'dm' && S.friends.blocked.some((b) => b.id === ctx.peerId);
  if (blocked) {
    return `<div class="cv2-foot"><div class="cv2-composer is-blocked"><div class="cv2-composer__blocked">Вы заблокировали этого пользователя. <a data-act="friend-unblock" data-uid="${ctx.peerId}">Разблокировать</a></div></div></div>`;
  }
  const replyName = reply ? userOf(reply.sender_id).username || reply.sender_username : '';
  // Плашка ответа — отдельный сегмент над полем, чтобы не раздувать высоту ввода.
  const replyBar = reply
    ? `<div class="cv2-replybar">
      <span class="cv2-replybar__mark" aria-hidden="true"></span>
      <div class="cv2-replybar__body">
        <div class="cv2-replybar__title">Ответ <b>${esc(replyName)}</b></div>
        <div class="cv2-replybar__preview">${esc(replyPreview(reply))}</div>
      </div>
      <button type="button" class="cv2-replybar__x" data-act="reply-cancel" data-tip="Отменить ответ">${IC.close(14)}</button>
    </div>`
    : '';
  // Статус печати — отдельный сегмент между лентой и полем; плашка ответа остаётся своим блоком.
  const typingInner = typingHtml(ctx.key);
  const typingBar = `<div class="cv2-typing${typingInner ? ' is-on' : ''}" data-typing aria-live="polite" aria-hidden="${typingInner ? 'false' : 'true'}"><div class="cv2-typing__in">${typingInner}</div></div>`;
  return `<div class="cv2-foot">
    ${typingBar}
    ${replyBar}
    <div class="cv2-composer ${ctx.readOnly ? 'is-readonly' : ''}">
      <div class="cv2-suggest" data-suggest hidden></div>
      <div class="cv2-composer__box">
        <div class="cv2-plus">
          <button type="button" class="cv2-composer__btn is-plus" data-act="attach-menu" data-tip="Вложение" aria-haspopup="menu" aria-expanded="false" ${ctx.readOnly || ctx.noFiles ? 'disabled' : ''}>${composerIcon('addFile')}</button>
          <div class="cv2-plus__menu" role="menu">
            <button type="button" class="cv2-plus__row" data-act="share-build" role="menuitem"><span class="cv2-plus__ico">${IC.gamepad(16)}</span><span>Сборка</span></button>
            <button type="button" class="cv2-plus__row" data-act="share-server" role="menuitem"><span class="cv2-plus__ico">${IMG.explore(16)}</span><span>Сервер</span></button>
            <button type="button" class="cv2-plus__row" data-act="share-mod" role="menuitem"><span class="cv2-plus__ico">${IMG.newServer(16)}</span><span>Мод</span></button>
            <button type="button" class="cv2-plus__row" data-act="attach" role="menuitem"><span class="cv2-plus__ico">${IMG.addFile(16)}</span><span>Файл</span></button>
          </div>
        </div>
        <textarea class="cv2-composer__input" data-input="composer" rows="1" maxlength="4000" placeholder="${esc(placeholder(ctx))}" ${ctx.readOnly ? 'disabled' : ''}>${esc(draft)}</textarea>
        <div class="cv2-composer__rec" hidden><i></i><span>Идёт запись… нажмите микрофон ещё раз</span></div>
        <button type="button" class="cv2-composer__btn" data-act="voice" data-tip="Голосовое сообщение" ${ctx.readOnly || ctx.noVoice ? 'disabled' : ''}>${composerIcon('microphone')}</button>
        <button type="button" class="cv2-composer__btn" data-act="sticker" data-tip="Стикеры" ${ctx.readOnly ? 'disabled' : ''}>${composerIcon('sticker')}</button>
        <button type="button" class="cv2-composer__btn is-emoji" data-act="emoji" data-tip="Эмодзи" ${ctx.readOnly ? 'disabled' : ''}>${composerIcon('emoji')}</button>
        <button type="button" class="cv2-composer__btn" data-act="link" data-tip="Ссылка [текст](url)" ${ctx.readOnly ? 'disabled' : ''}>${composerIcon('link')}</button>
      </div>
      <input type="file" data-input="file" multiple hidden>
    </div>
  </div>`;
}

// ===== Лента в DOM =====

const scrollMem = new Map<ConvKey, number | 'bottom'>();
let lastKey: ConvKey | null = null;

export function feedEl(): HTMLElement | null {
  return document.getElementById('cv2-feed');
}

function nearBottom(el: HTMLElement, px = 120): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < px;
}

export function rememberScroll(): void {
  const el = feedEl();
  if (!el || !lastKey) return;
  scrollMem.set(lastKey, nearBottom(el, 40) ? 'bottom' : el.scrollTop);
}

let feedWatch: ResizeObserver | null = null;
let feedWatchEl: HTMLElement | null = null;

/** Прижать к низу, не сбрасывая флаг «пользователь сам ушёл вверх». */
function pinBottom(el: HTMLElement): void {
  el.dataset.pinning = '1';
  el.dataset.stick = '1';
  el.classList.add('is-stick');
  el.scrollTop = el.scrollHeight;
  el.dataset.pinning = '';
  updateJump(el);
}

function holdAnchor(el: HTMLElement): void {
  const id = el.dataset.anchor || '';
  if (!id || el.dataset.stick === '1') return;
  const node = el.querySelector<HTMLElement>(`.cv2-msg[data-mid="${CSS.escape(id)}"]`);
  if (!node) return;
  const off = Number(el.dataset.anchorOff || '0');
  const delta = node.getBoundingClientRect().top - el.getBoundingClientRect().top - off;
  if (Math.abs(delta) > 1) {
    el.dataset.pinning = '1';
    el.scrollTop += delta;
    el.dataset.pinning = '';
  }
}

/** Рост дорожки (картинки, строки, схлопывание распорки) не должен уводить вид. */
function watchFeed(el: HTMLElement): void {
  if (feedWatchEl !== el) {
    feedWatch?.disconnect();
    feedWatchEl = el;
    feedWatch = new ResizeObserver(() => {
      if (!el.isConnected) {
        feedWatch?.disconnect();
        return;
      }
      if (el.dataset.stick === '1') pinBottom(el);
      else holdAnchor(el);
    });
  }
  feedWatch?.disconnect();
  // Лента меняет высоту, когда появляется сегмент печати или ответа — держим низ, если пользователь там.
  feedWatch?.observe(el);
  const track = el.querySelector('.cv2-feed__track');
  if (track) feedWatch?.observe(track);
}

/** Полная перерисовка ленты; restore — восстановить позицию беседы или прижать к низу. */
export function paintFeed(ctx: FeedCtx, mode: 'restore' | 'keep' | 'bottom' = 'restore'): void {
  const el = feedEl();
  if (!el) return;
  const mem = scrollMem.get(ctx.key);
  const wasBottom = el.dataset.stick === '1' || nearBottom(el, 40);
  const wantBottom =
    mode === 'bottom' ||
    (mode === 'keep' && wasBottom) ||
    (mode === 'restore' && (mem == null || mem === 'bottom'));
  // Якорь — первое видимое сообщение. После замены DOM его возвращаем на то же место.
  let anchorId = '';
  let anchorOffset = 0;
  if (!wantBottom) {
    const top = el.getBoundingClientRect().top;
    for (const node of Array.from(el.querySelectorAll<HTMLElement>('.cv2-msg[data-mid]'))) {
      const r = node.getBoundingClientRect();
      if (r.bottom > top + 2) {
        anchorId = node.dataset.mid || '';
        anchorOffset = r.top - top;
        break;
      }
    }
  }
  destroyStickers(el);
  el.innerHTML = `<div class="cv2-feed__track">${renderFeed(ctx)}</div>`;
  el.dataset.key = ctx.key;
  el.dataset.rev = String(conv(ctx.key).rev);
  if (wantBottom) {
    delete el.dataset.anchor;
    pinBottom(el);
    requestAnimationFrame(() => {
      if (el.dataset.stick === '1') pinBottom(el);
    });
  } else {
    el.dataset.stick = '0';
    el.classList.remove('is-stick');
    if (anchorId) {
      el.dataset.anchor = anchorId;
      el.dataset.anchorOff = String(Math.round(anchorOffset));
      holdAnchor(el);
      requestAnimationFrame(() => holdAnchor(el));
    } else if (typeof mem === 'number') {
      el.scrollTop = mem;
    }
  }
  watchFeed(el);
  lastKey = ctx.key;
  updateJump(el);
  decorateFeed(el);
}

function decorateFeed(root: ParentNode): void {
  const el = root instanceof HTMLElement ? root : null;
  if (!el) return;
  bindVoicePlayers(el);
  bindAudioPlayers(el);
  tintReactions(el);
  mountStickers(el);
  patchNicknameMarks(el);
}

function syncFeedMore(track: Element, hasMore: boolean): void {
  const more = track.querySelector('[data-feed-more]');
  if (hasMore && !more) {
    track.insertAdjacentHTML('afterbegin', '<div class="cv2-feed__more" data-feed-more><span class="cv2-spinner"></span></div>');
  } else if (!hasMore) {
    more?.remove();
  }
}

function syncFeedBars(): void {
  const root = document.getElementById('cv2');
  if (root) syncChatScrollbars(root);
}

/** Вставить догруженную историю сверху, не снимая уже показанные сообщения. */
export function prependOlderToFeed(ctx: FeedCtx, firstKeptId: string | number | undefined): void {
  const el = feedEl();
  if (!el || el.dataset.key !== ctx.key || el.querySelector('.cv2-feed__skel')) {
    paintFeed(ctx, 'keep');
    return;
  }
  const track = el.querySelector('.cv2-feed__track');
  const list = conv(ctx.key).list;
  if (!track) {
    paintFeed(ctx, 'keep');
    return;
  }
  const keptIdx = firstKeptId == null ? -1 : list.findIndex((m) => sameId(m.id, firstKeptId));
  if (keptIdx <= 0) {
    syncFeedMore(track, conv(ctx.key).hasMore);
    el.dataset.rev = String(conv(ctx.key).rev);
    syncFeedBars();
    return;
  }
  const older = list.slice(0, keptIdx);
  const next = list[keptIdx];
  const firstNode = next
    ? track.querySelector<HTMLElement>(`.cv2-msg[data-mid="${CSS.escape(String(next.id))}"]`)
    : null;
  if (!next || !firstNode) {
    paintFeed(ctx, 'keep');
    return;
  }

  const prevHeight = el.scrollHeight;
  const prevTop = el.scrollTop;
  const top = el.getBoundingClientRect().top;
  let anchorId = '';
  let anchorOffset = 0;
  for (const node of Array.from(el.querySelectorAll<HTMLElement>('.cv2-msg[data-mid]'))) {
    const r = node.getBoundingClientRect();
    if (r.bottom > top + 2) {
      anchorId = node.dataset.mid || '';
      anchorOffset = r.top - top;
      break;
    }
  }

  const chunk = olderHtml(ctx, older, next);
  let insertBefore: Element = firstNode;
  const prevSib = firstNode.previousElementSibling;
  // Плашка «Новые» остаётся у своего сообщения, разделитель дня пересоберёт olderHtml.
  if (prevSib?.classList.contains('cv2-divider') && prevSib.classList.contains('is-new')) insertBefore = prevSib;
  const daySib = insertBefore.previousElementSibling;
  if (daySib?.classList.contains('cv2-divider') && daySib.classList.contains('is-day')) daySib.remove();
  const holder = document.createElement('div');
  holder.innerHTML = chunk.html;
  const added: HTMLElement[] = [];
  while (holder.firstElementChild) {
    const node = holder.firstElementChild as HTMLElement;
    added.push(node);
    track.insertBefore(node, insertBefore);
  }

  const isHead = firstNode.classList.contains('is-head');
  if (chunk.nextHead !== isHead) {
    const tmp = document.createElement('div');
    tmp.innerHTML = msgHtml(next, chunk.nextHead ? undefined : older[older.length - 1], ctx);
    const fresh = tmp.firstElementChild;
    if (fresh) {
      firstNode.replaceWith(fresh);
      decorateFeed(fresh);
    }
  }

  syncFeedMore(track, conv(ctx.key).hasMore);
  el.dataset.rev = String(conv(ctx.key).rev);
  el.dataset.stick = '0';
  el.classList.remove('is-stick');
  for (const node of added) decorateFeed(node);
  // Сдвиг на прирост высоты: уже видимое сообщение остаётся на том же месте.
  el.dataset.pinning = '1';
  el.scrollTop = prevTop + (el.scrollHeight - prevHeight);
  el.dataset.pinning = '';
  if (anchorId) {
    el.dataset.anchor = anchorId;
    el.dataset.anchorOff = String(Math.round(anchorOffset));
    holdAnchor(el);
  }
  watchFeed(el);
  updateJump(el);
  syncFeedBars();
}

export function appendToFeed(ctx: FeedCtx, m: Message): void {
  const el = feedEl();
  if (!el || el.dataset.key !== ctx.key) return;
  const list = conv(ctx.key).list;
  const idx = list.indexOf(m);
  const prev = idx > 0 ? list[idx - 1] : undefined;
  const stick = el.dataset.stick === '1';
  const track = el.querySelector('.cv2-feed__track') || el;
  track.insertAdjacentHTML('beforeend', appendHtml(ctx, m, prev));
  el.dataset.rev = String(conv(ctx.key).rev);
  const fresh = track.lastElementChild;
  if (fresh) decorateFeed(fresh);
  // Читающий историю (плашка старых сообщений) остаётся на месте, даже на своём эхо.
  if (stick) pinBottom(el);
  else bumpUnseen(el);
}

/** Перерисовать одно сообщение на месте (реакции, правка, пин). */
export function patchInFeed(ctx: FeedCtx, id: number | string, oldDomId?: number | string): void {
  const el = feedEl();
  if (!el || el.dataset.key !== ctx.key) return;
  const list = conv(ctx.key).list;
  const i = list.findIndex((m) => sameId(m.id, id));
  const lookup = oldDomId ?? id;
  const node = el.querySelector(`.cv2-msg[data-mid="${CSS.escape(String(lookup))}"]`);
  el.dataset.rev = String(conv(ctx.key).rev);
  if (i < 0 || !node) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = msgHtml(list[i]!, list[i - 1], ctx);
  const fresh = tmp.firstElementChild;
  if (fresh) {
    node.replaceWith(fresh);
    decorateFeed(fresh);
  }
}

export function removeFromFeed(ctx: FeedCtx, id: number | string): void {
  const el = feedEl();
  if (!el || el.dataset.key !== ctx.key) return;
  const node = el.querySelector(`.cv2-msg[data-mid="${CSS.escape(String(id))}"]`) as HTMLElement | null;
  if (!node) return;
  node.classList.add('is-removing');
  window.setTimeout(() => paintFeed(ctx, 'keep'), 180);
}

let unseen = 0;

function bumpUnseen(el: HTMLElement): void {
  unseen += 1;
  updateJump(el);
}

export function updateJump(el = feedEl()): void {
  const btn = document.querySelector<HTMLElement>('[data-jump-bottom]');
  if (!el || !btn) return;
  const far = !nearBottom(el, 300);
  if (!far) unseen = 0;
  btn.classList.toggle('is-on', far);
  const tip = unseen ? `Новых сообщений: ${unseen}` : 'Перейти к последним';
  btn.setAttribute('data-tip', tip);
  btn.setAttribute('aria-label', tip);
  const label = btn.querySelector('[data-jump-label]');
  if (label) label.textContent = unseen ? `Новых сообщений: ${unseen}` : 'Вы просматриваете старые сообщения';
}

export function scrollFeedBottom(): void {
  const el = feedEl();
  if (!el) return;
  unseen = 0;
  pinBottom(el);
}

export function flashMessage(id: number | string): boolean {
  const el = feedEl();
  const node = el?.querySelector(`.cv2-msg[data-mid="${CSS.escape(String(id))}"]`) as HTMLElement | null;
  if (!node) return false;
  node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  node.classList.remove('is-flash');
  void node.offsetWidth;
  node.classList.add('is-flash');
  return true;
}

export function paintTyping(key: ConvKey): void {
  const el = document.querySelector<HTMLElement>('[data-typing]');
  if (!el || feedCtx()?.key !== key) return;
  const html = typingHtml(key);
  const inner = el.querySelector<HTMLElement>('.cv2-typing__in');
  const on = Boolean(html);
  // Текст оставляем на время скрытия, чтобы сегмент уезжал с последней подписью.
  if (inner) {
    if (html) inner.innerHTML = html;
  } else if (html) {
    el.innerHTML = html;
  }
  el.classList.toggle('is-on', on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
  const feed = feedEl();
  if (feed?.dataset.stick === '1') pinBottom(feed);
}

export function chatShell(ctx: FeedCtx, aside: string, composerOutside = false): string {
  // Список участников живёт в корневой колонке, чтобы карточка чата и карточка участников были раздельными.
  const col = `<div class="cv2-chat__col">
      <div class="cv2-chat__call" id="cv2-call"></div>
      <div class="cv2-chat__drop"><div class="cv2-chat__drop-in">${IC.file(40)}<b>Перетащите файлы сюда</b><span>Они будут отправлены в беседу</span></div></div>
      <div class="cv2-feed" id="cv2-feed" data-key="${esc(ctx.key)}"></div>
      <button type="button" class="cv2-jump" data-jump-bottom data-act="jump-bottom" data-tip="Перейти к последним" aria-label="Перейти к последним"><span data-jump-label hidden>Вы просматриваете старые сообщения</span>${IC.arrowDown(16)}</button>
    </div>`;
  // В чате голосового канала поле ввода — отдельный сегмент под лентой, как в обычной беседе.
  if (composerOutside) {
    return `<div class="cv2-chat ${aside ? 'has-aside' : ''}">${col}</div>${renderComposer(ctx)}`;
  }
  return `<div class="cv2-chat ${aside ? 'has-aside' : ''}">
    ${col}
    ${renderComposer(ctx)}
  </div>`;
}

export function isPeerOnline(peerId: number): boolean {
  return isOnline(peerId);
}
