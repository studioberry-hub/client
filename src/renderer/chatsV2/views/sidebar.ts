// Сайдбар: домашний режим (поиск, Друзья, Приглашения, ЛС и группы) и дерево каналов сервера.
// Серверы живут только в рейле: домашний список больше не дублирует старый каталог uclient.
import { IC, IMG, VCI, assetMask, channelMarkTone } from '../icons';
import { guildTagChipHtml } from '../social';
import {
  S,
  allTextChannels,
  allVoiceChannels,
  canManage,
  canReorder,
  channelAllows,
  hideMutedChannels,
  isCatHidden,
  isChannelMuted,
  isConvSoundMuted,
  isFavChannel,
  isPinnedChannel,
  gameIcon,
  groups,
  myGame,
  presenceLabel,
  presenceOf,
  roomById,
  showAllChannels,
  userOf,
} from '../store';
import { C, V, channelMembers } from '../rtc';
import { avatarHtml, botBadge, esc, groupColor, parseTime, plural, sameId, setAvaSrc } from '../util';
import { refreshOpenTip } from '../overlays';
import { openFriendWorlds } from '../worlds';
import type { Category, Dm, Room, TextChannel, VoiceChannel } from '../types';
import { badgeUrl, boostWidgetVisible, headerServerBadge, roomSiteId, socialServer } from '../social';

// ===== Скрытые ЛС (крестик в строке, вернутся с новым сообщением) =====

const LS_HIDDEN = 'cv2.hiddenDms';

export const hiddenDms = new Set<number>(
  (() => {
    try {
      return JSON.parse(localStorage.getItem(LS_HIDDEN) || '[]') as number[];
    } catch {
      return [];
    }
  })(),
);

export function setDmHidden(peerId: number, hidden: boolean): void {
  if (hidden) hiddenDms.add(peerId);
  else hiddenDms.delete(peerId);
  localStorage.setItem(LS_HIDDEN, JSON.stringify([...hiddenDms]));
}

// ===== Статус пользователя =====

export function statusLine(uid: number): string {
  const game = myGame(uid);
  const st = presenceOf(uid);
  if (st === 'offline') return 'Не в сети';
  const label = presenceLabel(st);
  return game && st === 'online' ? `${label} • ${game}` : label;
}

export function userAvatar(uid: number, size: number, ring: string, withGame = true): string {
  const u = userOf(uid);
  const game = withGame ? myGame(uid) : null;
  const st = presenceOf(uid);
  return avatarHtml(u.username, u.avatar_url, u.avatar_color, {
    size,
    ring,
    status: st,
    gameIcon: game && st !== 'offline' ? gameIcon(game) : null,
    uid,
  });
}

function friendsGlyph(size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6.85714 4H5.14286C3.7227 4 2.57143 5.07452 2.57143 6.4V8C2.57143 9.19947 3.5142 10.1934 4.74587 10.3716C5.47106 9.20047 6.66639 8.35113 8.06836 8.08691C7.39991 7.23673 7 6.1654 7 5V4.00364C6.95271 4.00122 6.90508 4 6.85714 4Z" fill="currentColor"/><path d="M0 14.4V16C0 18.2091 1.91878 20 4.28571 20H6.10102C4.80447 18.7295 4 16.9587 4 15V13C4 12.6575 4.03443 12.3231 4.10002 12H2.57143C1.15127 12 0 13.0745 0 14.4Z" fill="currentColor"/><path d="M9 10H17C18.6569 10 20 11.3431 20 13V15C20 17.7614 17.7614 20 15 20H11C10.4101 20 9.8441 19.8979 9.31867 19.7103C7.38435 19.0198 6 17.1715 6 15V13C6 12.6494 6.06015 12.3128 6.17071 12C6.58254 10.8348 7.69378 10 9 10Z" fill="currentColor"/><path d="M12 0H14C15.6569 0 17 1.34315 17 3V5C17 6.65685 15.6569 8 14 8H12C10.9087 8 9.95353 7.41732 9.42857 6.54611C9.16843 6.11438 9.01394 5.61179 9.0009 5.07415C9.0003 5.0495 9 5.02479 9 5V3C9 1.34315 10.3431 0 12 0Z" fill="currentColor"/></svg>`;
}

export function groupIcon(g: Room, size = 32): string {
  // Своя картинка группы. Без неё тот же круг, цвет и значок, что в списке и в рельсе.
  if (g.avatar_url) return avatarHtml(g.name || 'Группа', g.avatar_url, null, { size, cls: 'is-round' });
  const c = groupColor(g.id);
  return `<span class="cv2-gicon" style="--s:${size}px;--g:${c}">${friendsGlyph(Math.round(size * 0.55))}</span>`;
}

// ===== Домашний режим =====

type HomeRow = { kind: 'dm'; dm: Dm; t: number } | { kind: 'group'; room: Room; t: number };

function homeDmRows(): HomeRow[] {
  const q = S.ui.sidebarQuery.trim().toLowerCase();
  const v = S.view;
  const rows: HomeRow[] = [];
  for (const d of S.dms) {
    const active = v.kind === 'dm' && v.peerId === d.peer_id;
    if (hiddenDms.has(d.peer_id) && !active && !(d.unread_count || 0)) continue;
    if (q && !userOf(d.peer_id).username.toLowerCase().includes(q)) continue;
    rows.push({ kind: 'dm', dm: d, t: parseTime(d.last_message?.created_at)?.getTime() || 0 });
  }
  return rows.sort((a, b) => b.t - a.t);
}

function homeGroupRows(): HomeRow[] {
  const q = S.ui.sidebarQuery.trim().toLowerCase();
  const rows: HomeRow[] = [];
  for (const g of groups()) {
    if (q && !g.name.toLowerCase().includes(q)) continue;
    rows.push({ kind: 'group', room: g, t: parseTime(g.last_message?.created_at)?.getTime() || 0 });
  }
  return rows.sort((a, b) => b.t - a.t);
}

function homeRowKey(row: HomeRow): string {
  return row.kind === 'dm' ? `dm:${row.dm.peer_id}` : `g:${row.room.id}`;
}

function homeNodeKey(node: HTMLElement): string {
  return node.dataset.peer ? `dm:${node.dataset.peer}` : `g:${node.dataset.room || ''}`;
}

/** Строки уже на месте: порядок, бейдж и статус без пересборки списка. */
function syncHomeRows(box: HTMLElement, rows: HomeRow[]): boolean {
  const v = S.view;
  if (box.querySelector('.cv2-side__empty')) return rows.length === 0;
  const nodes = [...box.querySelectorAll<HTMLElement>(':scope > .cv2-row')];
  if (nodes.length !== rows.length) return false;
  const want = rows.map(homeRowKey);
  const have = nodes.map(homeNodeKey);
  if (!want.every((key) => have.includes(key))) return false;
  const by = new Map(nodes.map((node) => [homeNodeKey(node), node]));
  for (const key of want) {
    const node = by.get(key);
    if (node) box.appendChild(node);
  }
  for (const row of rows) {
    const node = by.get(homeRowKey(row));
    if (!node) return false;
    if (row.kind === 'dm') {
      const unread = row.dm.unread_count || 0;
      node.classList.toggle('is-active', v.kind === 'dm' && v.peerId === row.dm.peer_id);
      node.classList.toggle('is-unread', unread > 0);
      setRowBadge(node, unread);
      const st = presenceOf(row.dm.peer_id);
      const dot = node.querySelector<HTMLElement>('.cv2-ava__dot');
      if (dot) dot.className = `cv2-ava__dot is-${st}`;
      const sub = node.querySelector<HTMLElement>('.cv2-row__sub');
      const inCall = Boolean(sub?.querySelector('.cv2-green'));
      if (sub && !inCall) sub.textContent = statusLine(row.dm.peer_id);
    } else {
      const unread = row.room.unread_count || 0;
      node.classList.toggle('is-active', v.kind === 'group' && v.roomId === row.room.id);
      node.classList.toggle('is-unread', unread > 0);
      setRowBadge(node, unread);
    }
  }
  return true;
}

function dmRow(d: Dm): string {
  const v = S.view;
  const u = userOf(d.peer_id);
  const active = v.kind === 'dm' && v.peerId === d.peer_id;
  const unread = d.unread_count || 0;
  const inCall = C.phase && sameId(C.peerId, d.peer_id);
  return `<div class="cv2-row ${active ? 'is-active' : ''} ${unread ? 'is-unread' : ''}" data-act="open-dm" data-peer="${d.peer_id}" data-ctx="dm" role="button" tabindex="0">
    ${userAvatar(d.peer_id, 32, active ? 'var(--cv2-row-active-solid)' : 'var(--cv2-bg-side)')}
    <span class="cv2-row__text">
      <span class="cv2-row__name"><span class="cv2-row__nick">${esc(u.username)}</span>${u.bot ? botBadge() : ''}${guildTagChipHtml(d.peer_id)}</span>
      <span class="cv2-row__sub">${inCall ? '<span class="cv2-green">В звонке</span>' : esc(statusLine(d.peer_id))}</span>
    </span>
    ${unread ? `<span class="cv2-badge is-inline">${unread > 99 ? '99+' : unread}</span>` : ''}
    <button type="button" class="cv2-row__x" data-act="hide-dm" data-peer="${d.peer_id}" data-tip="Закрыть беседу">${IC.close(14)}</button>
  </div>`;
}

function groupRow(g: Room): string {
  const v = S.view;
  const active = v.kind === 'group' && v.roomId === g.id;
  const unread = g.unread_count || 0;
  const total = g.members_total || g.members?.length || 0;
  const inVoice = sameId(V.roomId, g.id);
  return `<div class="cv2-row ${active ? 'is-active' : ''} ${unread ? 'is-unread' : ''}" data-act="open-group" data-room="${g.id}" data-ctx="group" role="button" tabindex="0">
    ${groupIcon(g)}
    <span class="cv2-row__text">
      <span class="cv2-row__name">${esc(g.name)}</span>
      <span class="cv2-row__sub">${inVoice ? '<span class="cv2-green">В звонке</span>' : `${total} ${plural(total, 'участник', 'участника', 'участников')}`}</span>
    </span>
    ${unread ? `<span class="cv2-badge is-inline">${unread > 99 ? '99+' : unread}</span>` : ''}
    <button type="button" class="cv2-row__x" data-act="leave-group" data-room="${g.id}" data-tip="Покинуть группу">${IC.close(14)}</button>
  </div>`;
}

export function renderHomeTop(): string {
  return `<button type="button" class="cv2-findbtn" data-act="quick-switch">
    ${IC.search(18)}<span>Найти или начать беседу</span>
  </button>`;
}

function setRowBadge(row: HTMLElement, n: number): void {
  const badge = row.querySelector(':scope > .cv2-badge');
  if (!n) {
    badge?.remove();
    return;
  }
  const text = n > 99 ? '99+' : String(n);
  if (badge) {
    if (badge.textContent !== text) badge.textContent = text;
    return;
  }
  const span = document.createElement('span');
  span.className = 'cv2-badge is-inline';
  span.textContent = text;
  const close = row.querySelector(':scope > .cv2-row__x, :scope > .cv2-ch__tool');
  if (close) row.insertBefore(span, close);
  else row.appendChild(span);
}

/** Голова пришла позже строки: подставляем картинку, список из‑за этого не пересобираем. */
function patchHomeAvatars(list: HTMLElement): void {
  for (const node of list.querySelectorAll<HTMLElement>('.cv2-row')) {
    if (!node.dataset.peer) continue;
    const id = Number(node.dataset.peer);
    const u = userOf(id);
    const dm = S.dms.find((d) => d.peer_id === id);
    const ava = node.querySelector('.cv2-ava');
    if (ava) setAvaSrc(ava, u.avatar_url || dm?.peer_avatar_url);
  }
}

function syncHomeList(list: HTMLElement): boolean {
  patchHomeAvatars(list);
  const v = S.view;
  const nav = list.querySelectorAll<HTMLElement>('.cv2-nav__item');
  if (nav.length < 4) return false;
  nav[0].classList.toggle('is-active', v.kind === 'friends');
  nav[1].classList.toggle('is-active', v.kind === 'invites');
  nav[2].classList.toggle('is-active', v.kind === 'worlds');
  nav[3].classList.toggle('is-active', v.kind === 'prime');
  const groupRows = homeGroupRows();
  const dmRows = homeDmRows();
  const groupBox = list.querySelector<HTMLElement>('[data-home="groups"]');
  const dmBox = list.querySelector<HTMLElement>('[data-home="dms"]');
  if (!dmBox) return false;
  if (Boolean(groupBox) !== groupRows.length > 0) return false;
  if (groupBox && !syncHomeRows(groupBox, groupRows)) return false;
  return syncHomeRows(dmBox, dmRows);
}

function syncChannels(list: HTMLElement, roomId: number): boolean {
  const detail = S.details.get(roomId);
  if (!detail) return false;
  const roomSite = roomById(roomId)?.site_id || '';
  const view = S.view;
  for (const c of allTextChannels(detail)) {
    const active = view.kind === 'server' && view.channelId === c.id && !view.voiceId;
    const node = list.querySelector<HTMLElement>(`[data-ch="${c.id}"]`);
    const shown = channelShown(roomSite, c.site_id, active) && (active || channelAllows(roomId, c, 'view_channel'));
    if (!shown) continue;
    if (!node) return false;
    const un = S.chUnread.get(c.id);
    node.classList.toggle('is-active', active);
    node.classList.toggle('is-unread', !active && (un?.u || 0) > 0);
    setRowBadge(node, un?.m || 0);
  }
  for (const c of allVoiceChannels(detail)) {
    const active = view.kind === 'server' && view.voiceId === c.id;
    const node = list.querySelector<HTMLElement>(`[data-vc="${c.id}"]`);
    if (!node) {
      if (active) return false;
      continue;
    }
    node.classList.toggle('is-active', active);
    node.classList.toggle('is-joined', sameId(V.channelId, c.id));
  }
  return true;
}

function channelKey(el: Element): string {
  const text = el.getAttribute('data-ch');
  if (text) return `t:${text}`;
  return `v:${el.getAttribute('data-vc') || ''}`;
}

/** Порядок, категории и свёрнутость дерева. Если штамп разошёлся, список нужно пересобрать. */
function channelTreeStamp(tree: HTMLElement): string {
  const parts: string[] = [];
  for (const child of Array.from(tree.children)) {
    if (child.classList.contains('cv2-ch')) {
      parts.push(channelKey(child));
      continue;
    }
    if (!child.classList.contains('cv2-cat')) continue;
    const body = child.querySelector('.cv2-cat__body');
    const ids = body ? Array.from(body.querySelectorAll(':scope > .cv2-ch')).map(channelKey) : [];
    parts.push(`cat:${child.getAttribute('data-cat') || ''}:${child.classList.contains('is-collapsed') ? 1 : 0}:${ids.join(',')}`);
  }
  return parts.join('|');
}

/** Строки списка уже на месте: двигаем и меняем бейдж, картинки строк не создаём заново. */
export function syncSidebar(top: HTMLElement, list: HTMLElement): boolean {
  const v = S.view;
  const home = v.kind === 'friends' || v.kind === 'worlds' || v.kind === 'invites' || v.kind === 'dm' || v.kind === 'group' || v.kind === 'travel' || v.kind === 'prime';
  if (home) {
    if (!top.querySelector('.cv2-findbtn') || !list.querySelector('.cv2-nav')) return false;
    return syncHomeList(list);
  }
  if (v.kind !== 'server') return false;
  const head = top.querySelector('[data-act="server-menu"]');
  const tree = list.querySelector<HTMLElement>('.cv2-tree');
  if (!head || head.getAttribute('data-room') !== String(v.roomId)) return false;
  if (!tree || tree.getAttribute('data-room') !== String(v.roomId)) return false;
  // Права на порядок могли появиться позже первой отрисовки: без пересборки строки останутся без data-drag.
  if (tree.classList.contains('is-admin') !== canReorder(v.roomId)) return false;
  // Перестановка и сворачивание меняют порядок строк. Синхронизация бейджей этого не видит.
  const fresh = document.createElement('div');
  fresh.innerHTML = renderServerList(v.roomId);
  const nextTree = fresh.querySelector<HTMLElement>('.cv2-tree');
  if (!nextTree || channelTreeStamp(tree) !== channelTreeStamp(nextTree)) return false;
  const wantBoost = boostWidgetVisible(socialServer(roomSiteId(v.roomId)));
  if (wantBoost !== Boolean(list.querySelector('.cv2-boostbar'))) return false;
  // Badge мог прийти позже первой отрисовки шапки: без сверки останется запасной значок.
  const granted = headerServerBadge(v.roomId);
  const want = granted ? badgeUrl(granted.asset) : '';
  const shown = head.querySelector('.cv2-srvhead__badge')?.getAttribute('src') || '';
  if (granted) {
    if (shown !== want) return false;
  } else if (head.querySelector('.cv2-srvhead__badge')) {
    return false;
  }
  return syncChannels(list, v.roomId);
}

export function renderHomeList(): string {
  const v = S.view;
  const inc = S.friends.incoming.length;
  const inv = S.inbox.length;
  const groupRows = homeGroupRows();
  const dmRows = homeDmRows();
  const dmList = dmRows.length
    ? dmRows.map((r) => (r.kind === 'dm' ? dmRow(r.dm) : '')).join('')
    : `<div class="cv2-side__empty">${
        S.ui.sidebarQuery ? 'Ничего не найдено' : 'Здесь появятся ваши личные беседы. Напишите другу из вкладки «Друзья».'
      }</div>`;
  const groupBlock = groupRows.length
    ? `<div class="cv2-side__label">
      <span>Группы</span>
    </div>
    <div class="cv2-rows" data-home="groups">${groupRows.map((r) => (r.kind === 'group' ? groupRow(r.room) : '')).join('')}</div>`
    : '';
  return `<div class="cv2-nav">
      <button type="button" class="cv2-nav__item ${v.kind === 'friends' ? 'is-active' : ''}" data-act="open-friends">
        ${IC.friends(18)}<span>Друзья</span>${inc ? `<span class="cv2-badge is-inline">${inc}</span>` : ''}
      </button>
      <button type="button" class="cv2-nav__item ${v.kind === 'invites' ? 'is-active' : ''}" data-act="open-invites">
        ${assetMask('invites', 18)}<span>Приглашения</span>${inv ? `<span class="cv2-badge is-inline">${inv}</span>` : ''}
      </button>
      <button type="button" class="cv2-nav__item ${v.kind === 'worlds' ? 'is-active' : ''}" data-act="open-worlds">
        ${assetMask('worlds', 18)}<span>Миры по сети</span>${openFriendWorlds().length ? `<span class="cv2-badge is-inline">${openFriendWorlds().length}</span>` : ''}
      </button>
      <button type="button" class="cv2-nav__item ${v.kind === 'prime' ? 'is-active' : ''}" data-act="open-prime">
        <img class="cv2-nav__prime" src="../../assets/badges/uclient/prime_subscribtion.svg" width="18" height="18" alt="">
        <span>Prime</span>
      </button>
    </div>
    ${groupBlock}
    <div class="cv2-side__label">
      <span>Личные сообщения</span>
      <button type="button" class="cv2-side__label-btn" data-act="create-group" data-tip="Создать группу">${IC.plus(14)}</button>
    </div>
    <div class="cv2-rows" data-home="dms">${dmList}</div>`;
}

// ===== Режим сервера =====

export function renderServerTop(roomId: number): string {
  const r = roomById(roomId);
  const d = S.details.get(roomId);
  const name = d?.name || r?.name || 'Сервер';
  const muted = isConvSoundMuted(r?.site_id || '');
  // В шапке выданный значок заменяет квадратную иконку. Без выдачи остаётся аватар сервера.
  const badge = headerServerBadge(roomId);
  const avatar = d?.avatar_url || r?.avatar_url || null;
  const mark = badge
    ? `<img class="cv2-srvhead__badge" src="${esc(badgeUrl(badge.asset))}" alt="${esc(badge.label)}" data-tip="${esc(badge.label)}">`
    : avatarHtml(name, avatar, null, { size: 22, letters: true, cls: 'is-square cv2-srvhead__mark' });
  return `<div class="cv2-srvhead">
    <button type="button" class="cv2-srvhead__main" data-act="server-menu" data-room="${roomId}">
      ${mark}
      <span class="cv2-srvhead__name">${esc(name)}</span>
      ${muted ? `<span class="cv2-srvhead__mute" title="Уведомления отключены">${VCI.soundOff(14)}</span>` : ''}
      <span class="cv2-srvhead__chev">${IC.chevronDown(16)}</span>
    </button>
    <button type="button" class="cv2-srvhead__invite" data-act="server-invite" data-room="${roomId}" data-tip="Пригласить людей">${IMG.addUser(18)}</button>
  </div>`;
}

function chIcon(c: TextChannel): string {
  return channelMarkTone(c.channel_kind, 18);
}

function textItem(roomId: number, c: TextChannel): string {
  const v = S.view;
  const active = v.kind === 'server' && v.channelId === c.id && !v.voiceId;
  const un = S.chUnread.get(c.id);
  const unread = !active && (un?.u || 0) > 0;
  const mention = un?.m || 0;
  const manage = channelAllows(roomId, c, 'manage_channels');
  const drag = canReorder(roomId)
    ? ` data-drag="channel" data-drag-kind="text" data-drag-id="${c.id}" data-drag-cat="${c.category_id ?? ''}"`
    : '';
  return `<div class="cv2-ch ${active ? 'is-active' : ''} ${unread ? 'is-unread' : ''}" data-act="open-channel" data-room="${roomId}" data-ch="${c.id}" data-ctx="channel" role="button" tabindex="0"${drag}>
    <span class="cv2-ch__pip"></span>
    <span class="cv2-ch__ico">${chIcon(c)}</span>
    <span class="cv2-ch__name" data-tip="${esc(c.name)}" data-tip-side="right">${esc(c.name)}</span>
    ${channelMarks(c.site_id)}
    ${mention ? `<span class="cv2-badge is-inline">${mention}</span>` : ''}
    ${
      manage
        ? `<button type="button" class="cv2-ch__tool" data-act="channel-settings" data-room="${roomId}" data-ch="${c.id}" data-tip="Настроить канал">${IMG.settings14(14)}</button>`
        : ''
    }
  </div>`;
}

export function voiceMemberRow(uid: number, size = 24): string {
  const u = userOf(uid);
  const muted = V.selfMuted.has(uid) || V.serverMuted.has(uid);
  const deaf = V.selfDeafened.has(uid);
  const speaking = V.speaking.has(uid);
  return `<div class="cv2-vmember" data-act="user" data-uid="${uid}" data-ctx="voice-user">
    <span class="cv2-vmember__ava ${speaking ? 'is-speaking' : ''}" data-speak-uid="${uid}">${avatarHtml(u.username, u.avatar_url, u.avatar_color, { size })}</span>
    <span class="cv2-vmember__name">${esc(u.username)}</span>
    <span class="cv2-vmember__icons">${deaf ? IC.headphonesOff(14) : muted ? IC.micOff(14) : ''}</span>
  </div>`;
}

function voiceItem(roomId: number, c: VoiceChannel): string {
  const members = channelMembers(c.id);
  const joined = sameId(V.channelId, c.id);
  const v = S.view;
  const active = v.kind === 'server' && v.voiceId === c.id;
  const limit = c.user_limit || 0;
  const drag = canReorder(roomId)
    ? ` data-drag="channel" data-drag-kind="voice" data-drag-id="${c.id}" data-drag-cat="${c.category_id ?? ''}"`
    : '';
  return `<div class="cv2-ch is-voice ${active ? 'is-active' : ''} ${joined ? 'is-joined' : ''}" data-act="open-voice" data-room="${roomId}" data-vc="${c.id}" data-ctx="voice" role="button" tabindex="0"${drag}>
    <span class="cv2-ch__pip"></span>
    <span class="cv2-ch__ico">${channelMarkTone('voice', 18)}</span>
    <span class="cv2-ch__name" data-tip="${esc(c.name)}" data-tip-side="right">${esc(c.name)}</span>
    ${channelMarks(c.site_id)}
    ${limit ? `<span class="cv2-ch__limit">${members.length}/${limit}</span>` : ''}
    ${voiceClockHtml(c.id)}
    <span class="cv2-ch__tools">
      <button type="button" class="cv2-ch__tool is-chat" data-act="open-voice-chat" data-room="${roomId}" data-vc="${c.id}" data-tip="Чат канала">${IMG.voiceChat(14)}</button>
      ${
        channelAllows(roomId, c, 'manage_channels')
          ? `<button type="button" class="cv2-ch__tool" data-act="voice-settings" data-room="${roomId}" data-vc="${c.id}" data-tip="Настроить канал">${IMG.settings14(14)}</button>`
          : ''
      }
    </span>
  </div>
  ${members.length ? `<div class="cv2-vmembers">${members.map((id) => voiceMemberRow(id)).join('')}</div>` : ''}`;
}

function channelMarks(siteId?: string): string {
  if (!siteId) return '';
  const bits = [
    isPinnedChannel(siteId) ? `<span title="Закреплён">${IC.pin(12)}</span>` : '',
    isFavChannel(siteId) ? `<span title="В избранном">${IC.star(12)}</span>` : '',
    isChannelMuted(siteId) ? `<span title="Канал заглушён">${VCI.soundOff(12)}</span>` : '',
  ].filter(Boolean);
  return bits.length ? `<span class="cv2-ch__marks">${bits.join('')}</span>` : '';
}

function channelShown(roomSite: string, siteId: string | undefined, active: boolean): boolean {
  if (active) return true;
  if (!siteId || showAllChannels(roomSite)) return true;
  if (hideMutedChannels(roomSite) && isChannelMuted(siteId)) return false;
  return true;
}

function channelHtml(roomId: number, text: TextChannel[], voice: VoiceChannel[]): string {
  return [...text.map((c) => ({ rank: isPinnedChannel(c.site_id || '') ? 0 : 1, pos: c.position || 0, html: textItem(roomId, c) })), ...voice.map((c) => ({ rank: isPinnedChannel(c.site_id || '') ? 0 : 1, pos: c.position || 0, html: voiceItem(roomId, c) }))]
    .sort((a, b) => a.rank - b.rank || a.pos - b.pos)
    .map((row) => row.html)
    .join('');
}

export function renderServerList(roomId: number): string {
  const d = S.details.get(roomId);
  if (!d) return `<div class="cv2-skel">${'<div class="cv2-skel__row"></div>'.repeat(8)}</div>`;
  const manage = canManage(roomId);
  const reorder = canReorder(roomId);
  const roomSite = roomById(roomId)?.site_id || '';
  const cats: Category[] = (d.categories || []).filter((c) => c.id != null);
  const allText = allTextChannels(d);
  const allVoice = allVoiceChannels(d);
  const view = S.view;
  const inCat = new Set<number>();
  for (const cat of cats) {
    for (const c of allText) if (c.category_id === cat.id) inCat.add(c.id);
    for (const c of allVoice) if (c.category_id === cat.id) inCat.add(c.id);
  }
  type Block = { rank: number; pos: number; html: string };
  const blocks: Block[] = [];
  for (const c of allText) {
    if (c.category_id != null && inCat.has(c.id)) continue;
    const active = view.kind === 'server' && view.channelId === c.id && !view.voiceId;
    if (!channelShown(roomSite, c.site_id, active)) continue;
    if (!active && !channelAllows(roomId, c, 'view_channel')) continue;
    blocks.push({ rank: isPinnedChannel(c.site_id || '') ? 0 : 1, pos: c.position || 0, html: textItem(roomId, c) });
  }
  for (const c of allVoice) {
    if (c.category_id != null && inCat.has(c.id)) continue;
    const active = view.kind === 'server' && view.voiceId === c.id;
    if (!channelShown(roomSite, c.site_id, active)) continue;
    if (!active && !channelAllows(roomId, c, 'view_channel')) continue;
    blocks.push({ rank: isPinnedChannel(c.site_id || '') ? 0 : 1, pos: c.position || 0, html: voiceItem(roomId, c) });
  }
  for (const cat of cats) {
    if (cat.id == null) continue;
    const key = `${roomId}:${cat.id}`;
    const collapsed = S.ui.collapsed.has(key);
    const text = allText.filter((c) => c.category_id === cat.id).sort((a, b) => (a.position || 0) - (b.position || 0));
    const voice = allVoice.filter((c) => c.category_id === cat.id).sort((a, b) => (a.position || 0) - (b.position || 0));
    const v = S.view;
    const hasActive = text.some((c) => v.kind === 'server' && v.channelId === c.id && !v.voiceId) || voice.some((c) => v.kind === 'server' && v.voiceId === c.id);
    if (cat.site_id && isCatHidden(cat.site_id) && !showAllChannels(roomSite) && !hasActive) continue;
    const visibleText = (collapsed
      ? text.filter((c) => (v.kind === 'server' && v.channelId === c.id) || (S.chUnread.get(c.id)?.u || 0) > 0)
      : text
    ).filter((c) => {
      const active = v.kind === 'server' && v.channelId === c.id && !v.voiceId;
      return channelShown(roomSite, c.site_id, active) && (active || channelAllows(roomId, c, 'view_channel'));
    });
    const visibleVoice = (collapsed ? voice.filter((c) => channelMembers(c.id).length > 0) : voice).filter((c) => {
      const active = v.kind === 'server' && v.voiceId === c.id;
      return channelShown(roomSite, c.site_id, active) && (active || channelAllows(roomId, c, 'view_channel'));
    });
    const headDrag = reorder ? ` data-drag="category" data-drag-id="${cat.id}"` : '';
    blocks.push({
      rank: 1,
      pos: cat.position || 0,
      html: `<div class="cv2-cat ${collapsed ? 'is-collapsed' : ''}" data-cat="${cat.id}">
      <div class="cv2-cat__head" data-act="toggle-cat" data-key="${esc(key)}" data-ctx="category" data-room="${roomId}" data-cat="${cat.id}"${headDrag}>
        <span class="cv2-cat__chev">${IC.chevronDown(10)}</span>
        <span class="cv2-cat__name">${esc(cat.name)}</span>
        ${manage ? `<button type="button" class="cv2-cat__add" data-act="create-channel" data-room="${roomId}" data-cat="${cat.id}" data-tip="Создать канал">${IC.plus(14)}</button>` : ''}
      </div>
      <div class="cv2-cat__body">${channelHtml(roomId, visibleText, visibleVoice)}</div>
    </div>`,
    });
  }
  blocks.sort((a, b) => a.rank - b.rank || a.pos - b.pos);
  // Виджет бустов только если на сервере включены сбор и показ шкалы.
  const social = socialServer(roomSiteId(roomId));
  const boosts = social?.boosts || 0;
  const level = social?.boostLevel || 0;
  const goal = level >= 2 || boosts >= 7 ? 14 : level >= 1 || boosts >= 2 ? 7 : 2;
  const pct = Math.max(0, Math.min(100, Math.round((boosts / goal) * 100)));
  const boostBar = boostWidgetVisible(social)
    ? `<div class="cv2-boostbar" data-tip="Бусты сервера">
    <div class="cv2-boostbar__row">
      <span class="cv2-boostbar__label">Нужно бустов</span>
      <span class="cv2-boostbar__lvl">Бустов: ${boosts}/${goal}</span>
    </div>
    <div class="cv2-boostbar__track"><i style="width:${pct}%"></i></div>
  </div>`
    : '';
  return `${boostBar}<div class="cv2-tree${reorder ? ' is-admin' : ''}" data-room="${roomId}">${blocks.map((b) => b.html).join('')}</div>`;
}

/** Полоски пинга как на карточках серверов: good / mid / slow / bad / wait. */
function pingTone(): 'good' | 'mid' | 'slow' | 'bad' | 'wait' {
  if (V.connecting || (C.phase && C.phase !== 'active' && !V.channelId)) return 'wait';
  const ms = V.pingMs;
  if (ms == null || ms <= 0) return 'wait';
  if (ms <= 80) return 'good';
  if (ms <= 140) return 'mid';
  if (ms <= 220) return 'slow';
  return 'bad';
}

function pingBars(tone: string): string {
  const dim = 'rgba(255,255,255,0.15)';
  const bars: Record<string, [string, string, string, string]> = {
    good: ['#27C37F', '#27C37F', '#27C37F', '#27C37F'],
    mid: ['#92E440', '#92E440', '#92E440', dim],
    slow: ['#FFC04C', '#FFC04C', dim, dim],
    bad: ['#FF4C4C', dim, dim, dim],
    wait: [dim, dim, dim, dim],
  };
  const [short, mid, tall, top] = bars[tone] || bars.wait!;
  return `<svg class="scat-ping" width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><rect x="15" width="3" height="12" rx="1" fill="${top}"/><rect x="10" y="2" width="3" height="10" rx="1" fill="${tall}"/><rect x="5" y="4" width="3" height="8" rx="1" fill="${mid}"/><rect y="6" width="3" height="6" rx="1" fill="${short}"/></svg>`;
}

export function dockLive(): boolean {
  return Boolean(V.channelId || V.connecting || C.phase);
}

export function liveStrip(): string {
  if (!dockLive()) return '';
  let title = '';
  let sub = '';
  let leaveAct = 'vc-leave';
  let openAct = '';
  if (V.channelId || V.connecting) {
    const room = roomById(V.roomId);
    const ch = allVoiceChannels(S.details.get(V.roomId || 0)).find((c) => c.id === V.channelId);
    title = V.connecting ? 'Подключение…' : 'Подключено';
    sub = room?.kind === 'group' ? `Звонок · ${room.name}` : `${ch?.name || 'Голосовой канал'} / ${room?.name || ''}`;
    openAct = `data-act="open-voice-room" data-room="${V.roomId || ''}" data-vc="${V.channelId || ''}"`;
  } else {
    const u = userOf(C.peerId);
    title = C.phase === 'active' ? 'Звонок' : C.phase === 'incoming' ? 'Входящий звонок' : 'Вызов…';
    sub = u.username;
    leaveAct = 'call-hangup';
    openAct = `data-act="open-dm" data-peer="${C.peerId}"`;
  }
  const started = V.channelId ? S.voiceStarted.get(V.channelId) || V.joinedAt : C.phase === 'active' ? C.startedAt : 0;
  const timer = started ? elapsed(started) : '';
  const tone = pingTone();
  const pingTip = V.pingMs == null ? 'Пинг: измеряем…' : `Пинг: ${V.pingMs} мс`;
  return `<button type="button" class="cv2-dock__ping" data-act="vc-ping" data-tone="${tone}" data-tip="${esc(pingTip)}" data-tip-side="top">${pingBars(tone)}</button>
      <button type="button" class="cv2-dock__live-info" ${openAct}>
        <span class="cv2-dock__live-title">${esc(title)}${timer ? ` <span class="cv2-callclock" data-timer="${started}">${timer}</span>` : ''}</span>
        <span class="cv2-dock__live-sub">${esc(sub)}</span>
      </button>
      <button type="button" class="cv2-dock__hang" data-act="${leaveAct}" data-tip="Отключиться">${VCI.hangup(16)}</button>`;
}

/** Зелёные часы созвона. Пустой канал время не показывает. */
export function voiceClockHtml(channelId: number): string {
  const started = S.voiceStarted.get(channelId) || 0;
  if (!started || !(S.voiceMembers.get(channelId) || []).length) return '';
  return `<span class="cv2-callclock" data-timer="${started}">${elapsed(started)}</span>`;
}

/** Строка пользователя и кнопок звука: её не пересобираем при входе и выходе из войса. */
export function renderDockRow(): string {
  const uid = S.me.id;
  const name = S.me.username || 'Вы';
  const game = uid != null ? myGame(uid) : null;
  const st = S.me.presence;
  const status = game && st === 'online' ? `Играет в ${game}` : presenceLabel(st, true);
  return `<div class="cv2-dock__row">
      <div class="cv2-dock__user">
        <button type="button" class="cv2-dock__ava" data-act="user" data-uid="${uid ?? ''}" data-tip="Ваша карточка">
          ${avatarHtml(name, S.me.avatar, S.me.color, { size: 32, status: st, ring: 'var(--cv2-dock-bg)', uid: uid ?? undefined })}
        </button>
        <span class="cv2-dock__text">
          <button type="button" class="cv2-dock__name" data-act="user" data-uid="${uid ?? ''}">${esc(name)}</button>
          <button type="button" class="cv2-dock__sub" data-act="presence-menu" data-tip="Статус сети">${esc(status)}</button>
        </span>
      </div>
      <div class="cv2-dock__tools">
        ${
          V.channelId || C.phase === 'active'
            ? `<button type="button" class="cv2-dock__btn ${C.screenSharing ? 'is-live' : ''}" data-act="${C.screenSharing ? 'screen-stop' : 'screen-start'}" data-tip="${C.screenSharing ? 'Остановить демонстрацию' : 'Демонстрация экрана'}">${C.screenSharing ? VCI.screenOff(16) : VCI.screen(16)}</button>`
            : ''
        }
        <span class="cv2-dock__vdev">
          <button type="button" class="cv2-dock__btn ${V.muted ? 'is-off' : ''}" data-act="toggle-mute" data-tip="${V.muted ? 'Включить микрофон' : 'Выключить микрофон'}">${V.muted ? VCI.micOff(16) : VCI.mic(16)}</button>
          <button type="button" class="cv2-dock__chev" data-act="dev-menu" data-kind="in" data-tip="Устройство ввода" aria-haspopup="menu">${VCI.selector(8)}</button>
        </span>
        <span class="cv2-dock__vdev">
          <button type="button" class="cv2-dock__btn ${V.deafened ? 'is-off' : ''}" data-act="toggle-deafen" data-tip="${V.deafened ? 'Включить звук' : 'Выключить звук'}">${V.deafened ? VCI.soundOff(16) : VCI.sound(16)}</button>
          <button type="button" class="cv2-dock__chev" data-act="dev-menu" data-kind="out" data-tip="Устройство вывода" aria-haspopup="menu">${VCI.selector(8)}</button>
        </span>
      </div>
    </div>`;
}

/** Нижняя панель: статус голоса сверху, пользователь и устройства снизу. */
export function renderDock(): string {
  return `<div class="cv2-dock__live"><div class="cv2-dock__live-in">${liveStrip()}</div></div>${renderDockRow()}`;
}

// ===== Панель подключённого голоса / звонка =====

function elapsed(from: number): string {
  if (!from) return '';
  const s = Math.max(0, Math.floor((Date.now() - from) / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return h ? `${h}:${pad(m % 60)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** Старая отдельная карточка голоса больше не рисуется: статус живёт в нижнем сегменте. */
export function renderVoicePanel(): string {
  return '';
}

export function tickTimers(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-timer]').forEach((el) => {
    el.textContent = elapsed(Number(el.dataset.timer));
  });
  const sig = root.querySelector<HTMLElement>('.cv2-dock__ping');
  if (!sig) return;
  const ms = V.pingMs;
  const tone = pingTone();
  sig.dataset.tip = ms == null ? 'Пинг: измеряем…' : `Пинг: ${ms} мс`;
  if (sig.dataset.tone !== tone) {
    sig.dataset.tone = tone;
    sig.innerHTML = pingBars(tone);
  }
  refreshOpenTip();
}
