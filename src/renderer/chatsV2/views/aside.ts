// Правая панель беседы: профиль собеседника, список участников, результаты поиска и закреплённые сообщения.
// Плюс всплывающая карточка пользователя (клик по аватару/имени), как в Discord.
import { IC } from '../icons';
import { S, gameIcon, getMutual, getProfile, invalidate, isOnline, membersShown, myGame, presenceLabel, presenceOf, profileShown, relationTo, roomById, userOf } from '../store';
import { V } from '../rtc';
import { assetUrl, avatarHtml, botBadge, cssUrl, esc, fmtMsgTime, formatText, plainPreview, plural, sameId } from '../util';
import { clampToViewport, layer } from '../overlays';
import { uiZoom } from '../../ui-zoom';
import type { Member, Message, Role } from '../types';
import { badgeCardInfo, badgeUrl, boostCollectEnabled, ensureServerSocial, ensureUserSocial, guildTagChipHtml, iconBadgesFor, isOfficialRoom, nicknameVerifyHtml, patchNicknameMarks, serverTagView, socialCatalog, socialServer, socialUser, tagCssColor, tagIconHtml, userCardBanner, visibleGuildTag } from '../social';
import type { SocialBadge } from '../social';
import { chatShell, feedCtx } from './chat';

// ===== Карточка профиля =====

const requested = new Set<number>();
let asideRefresh = 0;

/** Подгрузить профиль и общие данные один раз за сессию (повторно — по force). */
export function ensureProfile(uid: number, force = false): void {
  if (!uid) return;
  const first = !requested.has(uid) || force;
  requested.add(uid);
  const before = JSON.stringify({
    badges: iconBadgesFor(uid).map((badge) => badge.id),
    tag: `${visibleGuildTag(uid)?.name || ''}|${visibleGuildTag(uid)?.icon || ''}|${visibleGuildTag(uid)?.color || ''}`,
    verify: nicknameVerifyHtml(uid),
    profile: Boolean(S.profiles.get(uid)),
  });
  void Promise.all([
    first ? getProfile(uid, force) : null,
    first && !sameId(uid, S.me.id) ? getMutual(uid, force) : null,
    // Повторно читаем social только по force или если карточки ещё нет в кэше.
    ensureUserSocial(uid, force),
  ]).then(() => {
    const after = JSON.stringify({
      badges: iconBadgesFor(uid).map((badge) => badge.id),
      tag: `${visibleGuildTag(uid)?.name || ''}|${visibleGuildTag(uid)?.icon || ''}|${visibleGuildTag(uid)?.color || ''}`,
      verify: nicknameVerifyHtml(uid),
      profile: Boolean(S.profiles.get(uid)),
    });
    // Если значки не изменились, карточку не перерисовываем — иначе галочка и ромб мигают.
    if (after === before && !force) return;
    if (asideRefresh) return;
    asideRefresh = window.setTimeout(() => {
      asideRefresh = 0;
      refreshUserPopout();
      // На сервере справа список участников: догрузка профиля не должна собирать его заново.
      if (S.view.kind === 'server' || S.view.kind === 'group') return;
      invalidate('aside');
    }, 40);
  });
}

function relationButton(uid: number): string {
  if (sameId(uid, S.me.id)) return '';
  const rel = relationTo(uid);
  if (rel === 'none') return `<button type="button" class="cv2-pcard__btn is-accent" data-act="friend-add" data-uid="${uid}">Добавить в друзья</button>`;
  if (rel === 'incoming') return `<button type="button" class="cv2-pcard__btn is-accent" data-act="friend-accept" data-uid="${uid}">Принять заявку</button>`;
  if (rel === 'outgoing') return `<button type="button" class="cv2-pcard__btn is-dim" data-act="friend-decline" data-uid="${uid}">Заявка отправлена</button>`;
  if (rel === 'blocked') return `<button type="button" class="cv2-pcard__btn" data-act="friend-unblock" data-uid="${uid}">Разблокировать</button>`;
  return '';
}

function steamCard(uid: number): string {
  const p = S.profiles.get(uid);
  if (!p?.steam_id) return '';
  const online = Boolean(Number(p.steam_online));
  const status = p.steam_current_game ? `Играет в ${p.steam_current_game}` : online ? 'В сети' : p.steam_state_message || 'Не в сети';
  return `<div class="cv2-pcard__steam">
    <div class="cv2-pcard__steam-head">${IC.steam(20)}<span>Профиль Steam</span></div>
    <div class="cv2-pcard__steam-body">
      ${avatarHtml(p.steam_persona || p.username, p.steam_avatar, null, { size: 48, cls: 'is-steam' })}
      <span class="cv2-pcard__steam-text">
        <span class="cv2-pcard__steam-name">${esc(p.steam_persona || p.username)}</span>
        <span class="cv2-pcard__steam-status ${online || p.steam_current_game ? 'is-on' : ''}">${esc(status)}</span>
      </span>
    </div>
    ${p.steam_url ? `<button type="button" class="cv2-pcard__btn is-inner" data-act="open-url" data-href="${esc(p.steam_url)}">Открыть профиль</button>` : ''}
  </div>`;
}

/** Плитки только по числу реальных объектов: один сервер — одна иконка. */
function rowStack(items: string[]): string {
  const list = items.filter(Boolean).slice(0, 3);
  if (!list.length) return '';
  return `<span class="cv2-pcard__stack">${list.join('')}</span>`;
}

function cssColor(value: string | null | undefined, fallback: string): string {
  const s = String(value || '').trim();
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(s)) return s;
  return fallback;
}

function badgeChip(b: { label: string; color?: string; text_color?: string }): string {
  const bg = cssColor(b.color, '#5b6eae');
  const fg = cssColor(b.text_color, '#ffffff');
  return `<span class="cv2-pcard__badge" style="background:${esc(bg)};color:${esc(fg)}">${esc(b.label)}</span>`;
}

function pcardRow(act: string, uid: number, stack: string, label: string): string {
  return `<button type="button" class="cv2-pcard__row" data-act="${act}" data-uid="${uid}">${stack}<span class="cv2-pcard__row-label">${label}</span><span class="cv2-pcard__chev">${IC.chevron(24)}</span></button>`;
}

export function profileCard(uid: number, mode: 'panel' | 'popout'): string {
  ensureProfile(uid);
  const u = userOf(uid);
  const p = S.profiles.get(uid);
  const mu = S.mutuals.get(uid);
  // В справочнике уже лежит обрезанная голова. URL профиля может прийти пустым или сырым листом.
  const avatar = u.avatar_url || p?.avatar_abs || p?.avatar_url;
  const color = p?.avatar_color || u.avatar_color || null;
  const game = isOnline(uid) ? myGame(uid) : null;
  const gIcon = game ? gameIcon(game) : null;
  const me = sameId(uid, S.me.id);
  const servers = mu?.servers || [];
  const friends = mu?.friends || [];
  const games = Number(p?.steam_games_count) || 0;
  const gameList = (p?.steam_games || []).filter((g) => g.name).slice(0, 8);
  const rows: string[] = [];
  if (game) {
    const tile = gIcon ? `<span class="cv2-pcard__gtile is-img"><img src="${esc(gIcon)}" alt="" onerror="this.remove()"></span>` : '';
    rows.push(`<div class="cv2-pcard__row is-static">${rowStack(tile ? [tile] : [])}<span class="cv2-pcard__row-label">Играет в ${esc(game)}</span></div>`);
  }
  if (!me && servers.length) {
    const stack = rowStack(servers.map((s) => avatarHtml(s.name, s.avatar_url, s.avatar_color, { size: 20, cls: 'is-tile' })));
    rows.push(pcardRow('mutual-servers', uid, stack, `${servers.length} ${plural(servers.length, 'общий сервер', 'общих сервера', 'общих серверов')}`));
  }
  if (!me && friends.length) {
    const stack = rowStack(friends.map((f) => avatarHtml(f.username, f.avatar_url, f.avatar_color, { size: 20, cls: 'is-tile' })));
    rows.push(pcardRow('mutual-friends', uid, stack, `${friends.length} ${plural(friends.length, 'общий друг', 'общих друга', 'общих друзей')}`));
  }
  if (gameList.length) {
    rows.push(
      `<div class="cv2-pcard__games"><div class="cv2-pcard__games-title">${games || gameList.length} ${plural(games || gameList.length, 'игра', 'игры', 'игр')}</div>${gameList
        .map((g) => {
          const href = g.appid ? `https://store.steampowered.com/app/${encodeURIComponent(String(g.appid))}` : '';
          const cover = g.appid
            ? `<img src="https://cdn.cloudflare.steamstatic.com/steam/apps/${encodeURIComponent(String(g.appid))}/capsule_231x87.jpg" alt="" loading="lazy" onerror="this.remove()">`
            : '';
          const hours = g.hours ? `<span>${esc(String(g.hours))} ч</span>` : '';
          const inner = `${cover}<b>${esc(g.name)}</b>${hours}`;
          return href
            ? `<button type="button" class="cv2-pcard__game" data-act="open-url" data-href="${esc(href)}">${inner}</button>`
            : `<div class="cv2-pcard__game">${inner}</div>`;
        })
        .join('')}</div>`,
    );
  } else if (games) {
    rows.push(`<div class="cv2-pcard__row is-static"><span class="cv2-pcard__row-label">В библиотеке ${games} ${plural(games, 'игра', 'игры', 'игр')}</span></div>`);
  }
  const rel = relationButton(uid);
  const roomId = S.view.kind === 'server' || S.view.kind === 'group' ? S.view.roomId : null;
  const iconList = iconBadgesFor(uid, roomId).filter((badge) => badge.id !== 'uc_founder');
  const tag = visibleGuildTag(uid);
  const name = p?.username || u.username;
  const tagHtml = tag
    ? `<button type="button" class="cv2-ucard__tag" data-act="server-card" data-sid="${esc(String(tag.serverId || ''))}" style="--tag:${esc(tagCssColor(tag.color))}">
        ${tag.iconAsset ? tagIconHtml(tag.iconAsset) : ''}
        <span>${esc(tag.name)}</span>
      </button>`
    : '';
  const iconBadges = iconList.length
    ? `<div class="cv2-ucard__badges">${iconList
        .map((b) => `<button type="button" class="cv2-ucard__badge" data-badge-id="${esc(b.id)}" aria-label="${esc(b.label)}"><img src="${esc(badgeUrl(b.asset))}" alt=""></button>`)
        .join('')}</div>`
    : '';
  const verify = nicknameVerifyHtml(uid, roomId);
  const banner = userCardBanner(uid);
  const bannerUrl = banner.url ? assetUrl(banner.url) : '';
  const bannerStyle = bannerUrl
    ? `background-image:url('${cssUrl(bannerUrl)}')`
    : p?.avatar_color
      ? `background:${esc(cssColor(p.avatar_color, '#222'))}`
      : '';
  const canSetBanner = me && banner.show;
  const bannerHtml = banner.show
    ? canSetBanner
      ? `<button type="button" class="cv2-ucard__banner is-edit" data-act="set-user-banner" data-uid="${uid}" data-tip="Поставить обложку" style="${bannerStyle}"></button>`
      : `<div class="cv2-ucard__banner" style="${bannerStyle}"></div>`
    : '';
  return `<div class="cv2-ucard is-${mode}${banner.show ? ' has-banner' : ''}" data-uid="${uid}">
    ${bannerHtml}
    <div class="cv2-ucard__ava">${avatarHtml(u.username, avatar, color, { size: 48, status: presenceOf(uid), ring: '#2E3235' })}</div>
    <div class="cv2-ucard__who">
      <div class="cv2-ucard__head">
        <div class="cv2-ucard__name">${esc(name)}${u.bot ? botBadge() : ''}${verify}</div>
        ${tagHtml}
      </div>
      <div class="cv2-ucard__login">@${esc(name)}</div>
    </div>
    ${iconBadges}
    ${p?.bio ? `<div class="cv2-pcard__bio">${formatText(p.bio)}</div>` : ''}
    <div class="cv2-pcard__actions">
      <button type="button" class="cv2-pcard__btn" data-act="full-profile" data-uid="${uid}">Открыть полный профиль</button>
      ${mode === 'popout' && !me ? `<button type="button" class="cv2-pcard__btn" data-act="open-dm" data-peer="${uid}">Написать</button>` : ''}
      ${rel}
    </div>
    ${rows.length ? `<div class="cv2-pcard__rows">${rows.join('')}</div>` : ''}
    ${steamCard(uid)}
  </div>`;
}

// ===== Участники =====

/** Роли участника на открытом сервере — и в боковой карточке, и во всплывающей. */
function roomRolesHtml(uid: number): string {
  const v = S.view;
  if (v.kind !== 'server' && v.kind !== 'group') return '';
  const member = (S.members.get(v.roomId) || []).find((m) => sameId(m.user_id, uid));
  if (!member?.role_ids?.length) return '';
  const roles = (S.details.get(v.roomId)?.roles || [])
    .filter((r) => member.role_ids?.includes(r.id))
    .sort((a, b) => (b.position || 0) - (a.position || 0));
  if (!roles.length) return '';
  return `<div class="cv2-pcard__roles">${roles
    .map((r) => `<span class="cv2-pcard__role"><i style="background:${esc(r.color || '#99aab5')}"></i>${esc(r.name)}</span>`)
    .join('')}</div>`;
}

function memberBadgeHtml(uid: number, roomId: number): string {
  // У ника в списке участников остаётся только синяя галочка, без ряда значков.
  return nicknameVerifyHtml(uid, roomId);
}

function memberOf(roomId: number, uid: number): Member {
  return (S.members.get(roomId) || []).find((item) => sameId(item.user_id, uid)) || { user_id: uid, username: userOf(uid).username };
}

function memberSectionTitle(uid: number, roomId: number): string {
  const room = roomById(roomId);
  if (room?.kind === 'group') return 'Участники';
  const member = memberOf(roomId, uid);
  const role = topRole(roomId, member);
  if (role && (S.details.get(roomId)?.roles || []).length) return role.name;
  return isOnline(uid) ? 'В сети' : 'Не в сети';
}

function sectionOrder(roomId: number): string[] {
  const room = roomById(roomId);
  if (room?.kind === 'group') return ['Участники'];
  const roles = [...(S.details.get(roomId)?.roles || [])].sort((a, b) => (b.position || 0) - (a.position || 0)).map((role) => role.name);
  return [...roles, 'В сети', 'Не в сети'];
}

function sectionOf(members: HTMLElement, title: string): HTMLElement | null {
  return Array.from(members.querySelectorAll<HTMLElement>(':scope > .cv2-mgroup')).find((group) => group.dataset.msec === title) || null;
}

function refreshSectionLabel(group: HTMLElement): void {
  const title = group.dataset.msec || '';
  const label = group.querySelector<HTMLElement>('.cv2-list-label');
  const count = group.querySelectorAll('.cv2-mrow').length;
  if (label) label.textContent = `${title} — ${count}`;
  if (!count) group.remove();
}

function placeMemberRow(group: HTMLElement, row: HTMLElement, roomId: number): void {
  const uid = Number(row.dataset.uid);
  const rows = Array.from(group.querySelectorAll<HTMLElement>(':scope > .cv2-mrow'));
  const before = rows.find((item) => {
    const other = Number(item.dataset.uid);
    if (!other || other === uid) return false;
    return sortMembers(memberOf(roomId, uid), memberOf(roomId, other)) < 0;
  });
  if (before) group.insertBefore(row, before);
  else group.appendChild(row);
}

function ensureMemberSection(members: HTMLElement, title: string, roomId: number): HTMLElement {
  const found = sectionOf(members, title);
  if (found) return found;
  const group = document.createElement('div');
  group.className = 'cv2-mgroup';
  group.dataset.msec = title;
  const label = document.createElement('div');
  label.className = 'cv2-list-label is-aside';
  const role = (S.details.get(roomId)?.roles || []).find((item) => item.name === title);
  if (role?.color && role.color !== '#000000') label.style.color = role.color;
  label.textContent = `${title} — 0`;
  group.appendChild(label);
  const order = sectionOrder(roomId);
  const next = Array.from(members.querySelectorAll<HTMLElement>(':scope > .cv2-mgroup')).find((item) => order.indexOf(item.dataset.msec || '') > order.indexOf(title));
  if (next) members.insertBefore(group, next);
  else members.appendChild(group);
  return group;
}

function setRowAvatar(row: HTMLElement, url: string | null | undefined): void {
  const ava = row.querySelector<HTMLElement>('.cv2-ava');
  if (!ava) return;
  const src = assetUrl(url);
  const img = ava.querySelector<HTMLImageElement>(':scope > img');
  if (!src) {
    img?.remove();
    return;
  }
  if (img?.dataset.cv2Src === src) return;
  // Новый узел подхватывает наблюдатель аватаров, строка списка при этом не пересоздаётся.
  const next = document.createElement('img');
  next.alt = '';
  next.draggable = false;
  next.dataset.cv2Src = src;
  if (img) img.replaceWith(next);
  else ava.insertBefore(next, ava.querySelector('.cv2-ava__dot'));
}

function syncMemberRow(live: HTMLElement, next: HTMLElement): void {
  live.className = next.className;
  const liveDot = live.querySelector<HTMLElement>('.cv2-ava__dot');
  const nextDot = next.querySelector<HTMLElement>('.cv2-ava__dot');
  if (liveDot && nextDot) liveDot.className = nextDot.className;
  const liveSub = live.querySelector<HTMLElement>('.cv2-mrow__sub');
  const nextSub = next.querySelector<HTMLElement>('.cv2-mrow__sub');
  if (liveSub && nextSub && liveSub.innerHTML !== nextSub.innerHTML) liveSub.innerHTML = nextSub.innerHTML;
  const nextImg = next.querySelector<HTMLImageElement>('.cv2-ava > img');
  setRowAvatar(live, nextImg?.dataset.cv2Src || nextImg?.getAttribute('data-cv2-src'));
}

/** Запомнить разметку панели после правки на месте, чтобы следующий кадр не собрал список заново. */
export function rememberAsideHtml(): void {
  const aside = document.getElementById('cv2-aside');
  if (aside?.classList.contains('is-open')) aside.dataset.asideHtml = renderAside();
}

/**
 * Тот же состав участников переносится уже живыми строками.
 * Полная замена innerHTML сбрасывает прокрутку и заново грузит аватары.
 */
export function syncMembersAside(root: HTMLElement, html: string): boolean {
  const live = root.querySelector<HTMLElement>('.cv2-members');
  if (!live) return false;
  const box = document.createElement('div');
  box.innerHTML = html;
  const next = box.querySelector<HTMLElement>('.cv2-members');
  if (!next) return false;
  const liveIds = Array.from(live.querySelectorAll<HTMLElement>('.cv2-mrow')).map((row) => row.dataset.uid || '').sort().join(',');
  const nextIds = Array.from(next.querySelectorAll<HTMLElement>('.cv2-mrow')).map((row) => row.dataset.uid || '').sort().join(',');
  if (!liveIds || liveIds !== nextIds) return false;
  const rows = new Map<string, HTMLElement>();
  for (const row of Array.from(live.querySelectorAll<HTMLElement>('.cv2-mrow'))) rows.set(row.dataset.uid || '', row);
  const addBtn = live.querySelector('.cv2-members__add');
  for (const group of Array.from(live.querySelectorAll(':scope > .cv2-mgroup'))) group.remove();
  for (const group of Array.from(next.querySelectorAll<HTMLElement>(':scope > .cv2-mgroup'))) {
    const built = document.createElement('div');
    built.className = 'cv2-mgroup';
    built.dataset.msec = group.dataset.msec || '';
    const label = group.querySelector('.cv2-list-label');
    if (label) built.appendChild(label.cloneNode(true));
    for (const nrow of Array.from(group.querySelectorAll<HTMLElement>(':scope > .cv2-mrow'))) {
      const liveRow = rows.get(nrow.dataset.uid || '');
      if (!liveRow) return false;
      syncMemberRow(liveRow, nrow);
      built.appendChild(liveRow);
    }
    live.appendChild(built);
  }
  if (addBtn) live.appendChild(addBtn);
  return true;
}

/** Статус на уже открытом списке: строка остаётся на месте, секция меняется без пересборки панели. */
export function patchMemberPresence(uid: number): void {
  const st = presenceOf(uid);
  const online = st !== 'offline';
  const game = myGame(uid);
  const rows = Array.from(document.querySelectorAll<HTMLElement>(`.cv2-mrow[data-uid="${uid}"]`));
  for (const row of rows) {
    row.classList.toggle('is-off', !online);
    const dot = row.querySelector<HTMLElement>('.cv2-ava__dot');
    if (dot) dot.className = `cv2-ava__dot is-${st}`;
    const sub = row.querySelector<HTMLElement>('.cv2-mrow__sub');
    if (sub) sub.innerHTML = online && game && st === 'online' ? `Играет в <b>${esc(game)}</b>` : esc(presenceLabel(st));
    const roomId = Number(row.dataset.room);
    const members = row.closest<HTMLElement>('.cv2-members');
    const group = row.closest<HTMLElement>('.cv2-mgroup');
    if (!roomId || !members || !group) continue;
    const title = memberSectionTitle(uid, roomId);
    const target = group.dataset.msec === title ? group : ensureMemberSection(members, title, roomId);
    placeMemberRow(target, row, roomId);
    if (target !== group) refreshSectionLabel(group);
    refreshSectionLabel(target);
  }
  if (rows.length) rememberAsideHtml();
}

/** Готовая голова подставляется в уже нарисованную строку участника. */
export function patchMemberFace(uid: number, url: string): void {
  const rows = Array.from(document.querySelectorAll<HTMLElement>(`.cv2-mrow[data-uid="${uid}"]`));
  for (const row of rows) setRowAvatar(row, url);
  if (rows.length) rememberAsideHtml();
}

function memberRow(m: { user_id: number; username: string }, roomId: number, ownerId: number | null | undefined, roleColor?: string): string {
  const uid = m.user_id;
  const u = userOf(uid);
  const game = myGame(uid);
  const st = presenceOf(uid);
  const online = st !== 'offline';
  return `<div class="cv2-mrow ${online ? '' : 'is-off'}" data-act="user" data-uid="${uid}" data-ctx="member" data-room="${roomId}">
    ${avatarHtml(u.username, u.avatar_url, u.avatar_color, { size: 32, status: st, ring: 'var(--cv2-bg-aside)', uid })}
    <span class="cv2-mrow__text">
      <span class="cv2-mrow__name" ${roleColor ? `style="color:${esc(roleColor)}"` : ''}><span class="cv2-mrow__nick">${esc(u.username || m.username)}</span>${u.bot ? botBadge() : ''}${
        sameId(ownerId, uid) ? `<span class="cv2-mrow__crown" data-tip="${roomById(roomId)?.kind === 'group' ? 'Владелец группы' : 'Владелец сервера'}">${IC.crown(14)}</span>` : ''
      }${memberBadgeHtml(uid, roomId)}${guildTagChipHtml(uid)}</span>
      <span class="cv2-mrow__sub">${online && game && st === 'online' ? `Играет в <b>${esc(game)}</b>` : presenceLabel(st)}</span>
    </span>
  </div>`;
}

function memberDisplayName(m: Member): string {
  return userOf(m.user_id).username || m.username || '';
}

function sortMembers(a: Member, b: Member): number {
  const ao = isOnline(a.user_id) ? 0 : 1;
  const bo = isOnline(b.user_id) ? 0 : 1;
  if (ao !== bo) return ao - bo;
  return memberDisplayName(a).localeCompare(memberDisplayName(b), 'ru');
}

function topRole(roomId: number, m: Member): Role | undefined {
  const roles = (S.details.get(roomId)?.roles || []).filter((r) => m.role_ids?.includes(r.id));
  roles.sort((a, b) => (b.position || 0) - (a.position || 0));
  return roles[0];
}

function topRoleColor(roomId: number, m: Member): string | undefined {
  const color = topRole(roomId, m)?.color;
  return color && color !== '#000000' ? color : undefined;
}

function memberSection(title: string, members: Member[], roomId: number, ownerId: number | null | undefined, color?: string): string {
  if (!members.length) return '';
  const tint = color && color !== '#000000' ? ` style="color:${esc(color)}"` : '';
  return `<div class="cv2-mgroup" data-msec="${esc(title)}">
    <div class="cv2-list-label is-aside"${tint}>${esc(title)} — ${members.length}</div>
    ${members.map((m) => memberRow(m, roomId, ownerId, topRoleColor(roomId, m))).join('')}
  </div>`;
}

export function membersPanel(roomId: number): string {
  const room = roomById(roomId);
  const d = S.details.get(roomId);
  const ownerId = d?.creator_id ?? room?.creator_id;
  const list: Member[] = S.members.get(roomId) || (room?.members || []).map((m) => ({ user_id: m.user_id, username: m.username, is_online: m.is_online }));
  if (!list.length) return `<div class="cv2-aside__pad"><div class="cv2-skel">${'<div class="cv2-skel__row"></div>'.repeat(6)}</div></div>`;
  const isGroup = room?.kind === 'group';
  const roles = [...(d?.roles || [])].sort((a, b) => (b.position || 0) - (a.position || 0));
  const used = new Set<number>();
  const chunks: string[] = [];

  // Сервер: сначала роли (выше по иерархии — выше в списке), под каждой — её участники
  if (!isGroup && roles.length) {
    for (const role of roles) {
      const group = list.filter((m) => !used.has(m.user_id) && topRole(roomId, m)?.id === role.id).sort(sortMembers);
      if (!group.length) continue;
      group.forEach((m) => used.add(m.user_id));
      chunks.push(memberSection(role.name, group, roomId, ownerId, role.color));
    }
  }

  const rest = list.filter((m) => !used.has(m.user_id)).sort(sortMembers);
  if (isGroup) {
    chunks.push(memberSection('Участники', rest, roomId, ownerId));
  } else {
    const on = rest.filter((m) => isOnline(m.user_id));
    const off = rest.filter((m) => !isOnline(m.user_id));
    chunks.push(memberSection('В сети', on, roomId, ownerId));
    chunks.push(memberSection('Не в сети', off, roomId, ownerId));
  }

  return `<div class="cv2-members">
    ${chunks.join('')}
    ${isGroup ? `<button type="button" class="cv2-btn is-ghost is-block is-sm cv2-members__add" data-act="group-add" data-room="${roomId}">${IC.userPlus(14)}<span>Добавить друзей</span></button>` : ''}
  </div>`;
}

// ===== Поиск и закрепы =====

function miniMsg(m: Message, panel: 'search' | 'pins'): string {
  const u = m.sender_id ? userOf(m.sender_id) : null;
  const q = panel === 'search' ? S.ui.asidePanel?.query || '' : '';
  let text = esc(plainPreview(m.text, 400)) || (m.attachment_name ? `📎 ${esc(m.attachment_name)}` : '');
  if (q) {
    const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    text = text.replace(re, '<mark>$1</mark>');
  }
  return `<div class="cv2-mini" data-act="jump" data-mid="${esc(m.id)}">
    ${avatarHtml(u?.username || m.sender_username, u?.avatar_url || m.sender_avatar_url, u?.avatar_color || m.sender_avatar_color, { size: 32 })}
    <span class="cv2-mini__main">
      <span class="cv2-mini__head"><b>${esc(u?.username || m.sender_username)}</b><span>${esc(fmtMsgTime(m.created_at))}</span></span>
      <span class="cv2-mini__text">${text}</span>
    </span>
    ${panel === 'pins' ? `<button type="button" class="cv2-mini__x" data-act="msg-unpin" data-mid="${esc(m.id)}" data-tip="Открепить">${IC.close(12)}</button>` : ''}
    <span class="cv2-mini__jump">Перейти</span>
  </div>`;
}

export function listPanel(): string {
  const p = S.ui.asidePanel;
  if (!p) return '';
  const title = p.kind === 'pins' ? 'Закреплённые сообщения' : p.loading ? 'Поиск…' : `${p.results.length} ${plural(p.results.length, 'результат', 'результата', 'результатов')}`;
  const body = p.loading
    ? `<div class="cv2-aside__pad"><div class="cv2-skel">${'<div class="cv2-skel__row is-tall"></div>'.repeat(4)}</div></div>`
    : p.results.length
      ? p.results.map((m) => miniMsg(m, p.kind)).join('')
      : `<div class="cv2-lpanel__empty">
          <div class="cv2-lpanel__empty-ico">${p.kind === 'pins' ? IC.pin(20) : IC.search(20)}</div>
          <div class="cv2-lpanel__empty-title">${p.kind === 'pins' ? 'Нет закреплённых сообщений' : 'Ничего не найдено'}</div>
          <div class="cv2-lpanel__empty-text">${p.kind === 'pins' ? 'Наведите на сообщение и нажмите на значок булавки.' : 'Попробуйте другой запрос.'}</div>
        </div>`;
  return `<div class="cv2-lpanel">
    <div class="cv2-lpanel__head"><span>${esc(title)}</span><button type="button" class="cv2-ibtn is-sm" data-act="aside-close" data-tip="Закрыть">${IC.close(16)}</button></div>
    <div class="cv2-aside__scroll cv2-lpanel__list">${body}</div>
  </div>`;
}

/** Содержимое правой панели для текущего представления ('' — панель скрыта). */
export function renderAside(): string {
  if (S.ui.asidePanel) return listPanel();
  const v = S.view;
  if (v.kind === 'dm') return profileShown() ? `<div class="cv2-aside__scroll">${profileCard(v.peerId, 'panel')}</div>` : '';
  if (v.kind === 'group' || (v.kind === 'server' && v.channelId && !v.voiceId)) {
    return membersShown() ? `<div class="cv2-aside__scroll">${membersPanel(v.roomId)}</div>` : '';
  }
  // Чат голосового канала — отдельная правая колонка, как сектор участников.
  if (v.kind === 'server' && v.voiceId && S.ui.voiceChatOpen) {
    const ctx = feedCtx();
    if (ctx) return renderVoiceChat(chatShell(ctx, '', true));
  }
  return '';
}

/** Чат голосового канала: лента и отдельный сегмент ввода снизу. */
export function renderVoiceChat(ctxHtml: string): string {
  return `<div class="cv2-vchat">${ctxHtml}</div>`;
}

// ===== Всплывающая карточка пользователя =====

let popEl: HTMLElement | null = null;
let popUid = 0;
let popAt: { x: number; y: number } | null = null;

export function closeUserPopout(): void {
  if (!popEl) return;
  const el = popEl;
  popEl = null;
  popUid = 0;
  popAt = null;
  el.classList.remove('is-on');
  el.dispatchEvent(new Event('cv2-popout-close'));
  window.setTimeout(() => el.remove(), 160);
}

/** Карточка у точки клика и целиком внутри окна: лишнее прокручивается внутри. */
function placePopout(el: HTMLElement, x: number, y: number): void {
  const pad = 8;
  const z = uiZoom();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = el.offsetWidth * z;
  const h = el.offsetHeight * z;
  const isCard = Boolean(el.querySelector('.cv2-ucard, .cv2-bcard'));
  if (!isCard) el.style.maxHeight = `${Math.max(180, (vh - pad * 2) / z)}px`;
  else el.style.maxHeight = '';
  let left = x + 10;
  let top = y + 10;
  if (x > vw * 0.62 || left + w > vw - pad) left = x - w - 10;
  if (top + h > vh - pad) top = Math.max(pad, vh - h - pad);
  if (top < pad) top = pad;
  if (!isCard) el.style.maxHeight = `${Math.max(180, (vh - top - pad) / z)}px`;
  clampToViewport(el, left, top);
}

export function openUserPopout(uid: number, anchor: HTMLElement, at?: { x: number; y: number }): void {
  if (popEl && popUid === uid) {
    closeUserPopout();
    return;
  }
  closeServerPopout();
  closeUserPopout();
  const el = document.createElement('div');
  el.className = 'cv2-popout';
  el.innerHTML = profileCard(uid, 'popout');
  layer().appendChild(el);
  popEl = el;
  popUid = uid;
  const r = anchor.getBoundingClientRect();
  const x = at && (at.x > 0 || at.y > 0) ? at.x : r.left + Math.min(r.width, 36);
  const y = at && (at.x > 0 || at.y > 0) ? at.y : r.bottom;
  popAt = { x, y };
  placePopout(el, x, y);
  const onResize = () => {
    if (popEl && popAt) placePopout(popEl, popAt.x, popAt.y);
  };
  window.addEventListener('resize', onResize);
  el.addEventListener('cv2-popout-close', () => window.removeEventListener('resize', onResize), { once: true });
  requestAnimationFrame(() => el.classList.add('is-on'));
  const onDown = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.cv2-popout') || anchor.contains(t) || t.closest('.cv2-menu')) return;
    closeUserPopout();
    document.removeEventListener('mousedown', onDown, true);
  };
  window.setTimeout(() => document.addEventListener('mousedown', onDown, true), 0);
}

/** Обновить открытую карточку после догрузки профиля. */
export function refreshUserPopout(): void {
  if (!popEl || !popUid) return;
  const html = profileCard(popUid, 'popout');
  // Та же разметка не должна заново вставлять картинки: иначе значки моргают.
  if (popEl.dataset.html === html) return;
  popEl.dataset.html = html;
  popEl.innerHTML = html;
  if (popAt) placePopout(popEl, popAt.x, popAt.y);
}

// ===== Всплывающая карточка сервера =====

let serverPopEl: HTMLElement | null = null;
let serverPopSid = '';
let serverPopAt: { x: number; y: number } | null = null;

function roomBySiteId(sid: string) {
  return S.rooms.find((item) => String(item.site_id || item.id) === sid) || null;
}

function myGuildTagServerId(): string {
  const me = S.me.id != null ? socialUser(S.me.id) || (S.me.key ? socialUser(S.me.key) : null) : null;
  return String(me?.guildTag?.serverId || '');
}

/** Карточка сервера в том же каркасе, что и карточка пользователя. Обложка только если она задана. */
export function serverCard(sid: string): string {
  const server = socialServer(sid);
  const room = roomBySiteId(sid);
  const name = server?.name || room?.name || 'Сервер';
  const description = String(server?.description || room?.description || '').trim();
  const bannerRaw = String(server?.bannerUrl || room?.banner_url || '').trim();
  const bannerUrl = bannerRaw ? assetUrl(bannerRaw) : '';
  const avatar = server?.avatarUrl || room?.avatar_url || null;
  const membersTotal = Number(server?.membersTotal ?? room?.members_total ?? room?.members?.length ?? 0) || 0;
  const membersOnline = Number(server?.membersOnline ?? room?.members_online ?? 0) || 0;
  const tag = serverTagView(sid);
  const member = Boolean(room);
  const already = myGuildTagServerId() === sid;
  const collect = boostCollectEnabled(server);
  const unlocked = Boolean(server?.tagUnlocked) || isOfficialRoom(sid);
  const canUse = Boolean(tag?.name) && collect && unlocked;
  const tagHtml = tag
    ? `<span class="cv2-ucard__tag" style="--tag:${esc(tagCssColor(tag.color))}">${tag.iconAsset ? tagIconHtml(tag.iconAsset) : ''}<span>${esc(tag.name)}</span></span>`
    : '';
  const bannerHtml = bannerUrl ? `<div class="cv2-ucard__banner" style="background-image:url('${cssUrl(bannerUrl)}')"></div>` : '';
  const joinBtn = member && room
    ? `<button type="button" class="cv2-pcard__btn" data-act="server-open" data-room="${room.id}" data-sid="${esc(sid)}">Открыть сервер</button>`
    : `<button type="button" class="cv2-pcard__btn" data-act="server-join" data-sid="${esc(sid)}">Присоединиться к серверу</button>`;
  const useBtn = already
    ? `<button type="button" class="cv2-pcard__btn is-dim" data-act="server-use-tag" data-sid="${esc(sid)}" disabled>Тег уже используется</button>`
    : `<button type="button" class="cv2-pcard__btn" data-act="server-use-tag" data-sid="${esc(sid)}" ${canUse || !server ? '' : 'disabled'}>Использовать тег сервера</button>`;
  return `<div class="cv2-ucard cv2-gcard is-popout${bannerUrl ? ' has-banner' : ''}" data-sid="${esc(sid)}">
    ${bannerHtml}
    <div class="cv2-ucard__ava">${avatarHtml(name, avatar, room?.avatar_color || null, { size: 48, letters: true, cls: 'is-square' })}</div>
    <div class="cv2-ucard__who">
      <div class="cv2-ucard__head">
        <div class="cv2-ucard__name">${esc(name)}</div>
        ${tagHtml}
      </div>
      <div class="cv2-gcard__meta">
        <span>${membersTotal} ${plural(membersTotal, 'участник', 'участника', 'участников')}</span>
        <span>${membersOnline} в сети</span>
      </div>
    </div>
    ${description ? `<div class="cv2-gcard__desc">${esc(description)}</div>` : ''}
    <div class="cv2-pcard__actions">
      ${joinBtn}
      ${useBtn}
    </div>
  </div>`;
}

export function closeServerPopout(): void {
  if (!serverPopEl) return;
  const el = serverPopEl;
  serverPopEl = null;
  serverPopSid = '';
  serverPopAt = null;
  el.classList.remove('is-on');
  el.dispatchEvent(new Event('cv2-popout-close'));
  window.setTimeout(() => el.remove(), 160);
}

export function closeChatPopouts(): void {
  closeBadgePopout();
  closeUserPopout();
  closeServerPopout();
}

// ===== Всплывающая карточка значка =====

let badgePopEl: HTMLElement | null = null;
let badgePopId = '';
let badgePopAt: { x: number; y: number } | null = null;
let badgeClicksBound = false;

function badgeById(id: string): SocialBadge | null {
  if (!id) return null;
  return socialCatalog().find((item) => item.id === id) || null;
}

function badgeCardHtml(badge: SocialBadge): string {
  const info = badgeCardInfo(badge);
  const tone = info.tone ? ` is-${info.tone}` : '';
  const more = info.moreUrl
    ? `<button type="button" class="cv2-bcard__more" data-act="open-url" data-href="${esc(info.moreUrl)}">Узнать подробнее</button>`
    : '';
  return `<div class="cv2-bcard${tone}" data-badge-id="${esc(info.id)}">
    <div class="cv2-bcard__icon"><img src="${esc(badgeUrl(info.asset))}" alt=""></div>
    <div class="cv2-bcard__title">${esc(info.title)}</div>
    <div class="cv2-bcard__text">${esc(info.text)}</div>
    ${more}
  </div>`;
}

export function closeBadgePopout(): void {
  if (!badgePopEl) return;
  const el = badgePopEl;
  badgePopEl = null;
  badgePopId = '';
  badgePopAt = null;
  el.classList.remove('is-on');
  el.dispatchEvent(new Event('cv2-popout-close'));
  window.setTimeout(() => el.remove(), 160);
}

export function openBadgePopout(id: string, anchor: HTMLElement, at?: { x: number; y: number }, badge?: SocialBadge | null): void {
  const item = badgeById(id) || badge || null;
  if (!item) return;
  if (badgePopEl && badgePopId === item.id) {
    closeBadgePopout();
    return;
  }
  closeBadgePopout();
  const el = document.createElement('div');
  el.className = 'cv2-popout';
  el.innerHTML = badgeCardHtml(item);
  layer().appendChild(el);
  badgePopEl = el;
  badgePopId = item.id;
  const r = anchor.getBoundingClientRect();
  const x = at && (at.x > 0 || at.y > 0) ? at.x : r.left + Math.min(r.width, 36);
  const y = at && (at.x > 0 || at.y > 0) ? at.y : r.bottom;
  badgePopAt = { x, y };
  placePopout(el, x, y);
  const onResize = () => {
    if (badgePopEl && badgePopAt) placePopout(badgePopEl, badgePopAt.x, badgePopAt.y);
  };
  window.addEventListener('resize', onResize);
  el.addEventListener('cv2-popout-close', () => window.removeEventListener('resize', onResize), { once: true });
  requestAnimationFrame(() => el.classList.add('is-on'));
  const onDown = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.cv2-bcard') || anchor.contains(t)) return;
    closeBadgePopout();
    document.removeEventListener('mousedown', onDown, true);
  };
  window.setTimeout(() => document.addEventListener('mousedown', onDown, true), 0);
}

/** Клик по значку в карточке профиля и в полной модалке открывает описание. */
export function bindBadgeCards(): void {
  if (badgeClicksBound) return;
  badgeClicksBound = true;
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target as HTMLElement;
      const chip = t.closest<HTMLElement>('[data-badge-id]');
      if (!chip || chip.classList.contains('cv2-bcard')) return;
      if (!chip.classList.contains('cv2-ucard__badge') && !chip.classList.contains('msgr-profile__icon')) return;
      e.preventDefault();
      e.stopPropagation();
      const id = chip.dataset.badgeId || '';
      const img = chip.querySelector('img');
      openBadgePopout(id, chip, { x: e.clientX, y: e.clientY }, {
        id,
        label: chip.getAttribute('aria-label') || img?.getAttribute('alt') || id,
        asset: img?.getAttribute('src') || '',
      });
    },
    true,
  );
}

export function openServerPopout(sid: string, anchor: HTMLElement, at?: { x: number; y: number }): void {
  if (!sid) return;
  if (serverPopEl && serverPopSid === sid) {
    closeServerPopout();
    return;
  }
  closeUserPopout();
  closeServerPopout();
  const el = document.createElement('div');
  el.className = 'cv2-popout';
  el.innerHTML = serverCard(sid);
  layer().appendChild(el);
  serverPopEl = el;
  serverPopSid = sid;
  const r = anchor.getBoundingClientRect();
  const x = at && (at.x > 0 || at.y > 0) ? at.x : r.left + Math.min(r.width, 36);
  const y = at && (at.x > 0 || at.y > 0) ? at.y : r.bottom;
  serverPopAt = { x, y };
  placePopout(el, x, y);
  const onResize = () => {
    if (serverPopEl && serverPopAt) placePopout(serverPopEl, serverPopAt.x, serverPopAt.y);
  };
  window.addEventListener('resize', onResize);
  el.addEventListener('cv2-popout-close', () => window.removeEventListener('resize', onResize), { once: true });
  requestAnimationFrame(() => el.classList.add('is-on'));
  const onDown = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.cv2-popout') || (anchor.isConnected && anchor.contains(t)) || t.closest('.cv2-menu')) return;
    closeServerPopout();
    document.removeEventListener('mousedown', onDown, true);
  };
  window.setTimeout(() => document.addEventListener('mousedown', onDown, true), 0);
  // Догружаем карточку сервера и свой тег, затем перерисовываем уже открытый поп-ап.
  void Promise.all([ensureServerSocial(sid), S.me.id != null ? ensureUserSocial(S.me.id) : Promise.resolve(null)]).then(() => {
    refreshServerPopout();
  });
}

/** Обновить открытую карточку сервера после догрузки social-данных. */
export function refreshServerPopout(): void {
  if (!serverPopEl || !serverPopSid) return;
  const html = serverCard(serverPopSid);
  if (serverPopEl.dataset.html === html) return;
  serverPopEl.dataset.html = html;
  serverPopEl.innerHTML = html;
  if (serverPopAt) placePopout(serverPopEl, serverPopAt.x, serverPopAt.y);
}
