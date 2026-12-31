// Колонка серверов (72px): «Домой», ЛС с непрочитанными, серверы, обзор и создание.
import { IC, IMG } from '../icons';
import { S, homeBadgeCount, servers, userOf } from '../store';
import { V } from '../rtc';
import { avatarHtml, esc, groupColor, initials, sameId, setAvaSrc } from '../util';
import { groupIcon } from './sidebar';
import type { Room } from '../types';

function badge(n: number): string {
  if (!n) return '';
  return `<span class="cv2-badge">${n > 99 ? '99+' : n}</span>`;
}

/** Порядок серверов: пользовательский (DnD) + новые в конце. */
export function orderedServers(): Room[] {
  const list = servers();
  const order = S.ui.railOrder;
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...list].sort((a, b) => {
    const pa = pos.has(a.id) ? pos.get(a.id)! : 1e6 + a.id;
    const pb = pos.has(b.id) ? pos.get(b.id)! : 1e6 + b.id;
    return pa - pb;
  });
}

function serverPill(r: Room): string {
  const v = S.view;
  const active = v.kind === 'server' && v.roomId === r.id;
  const unread = (r.unread_count || 0) > 0;
  const mention = r.mention_count || 0;
  const inVoice = sameId(V.roomId, r.id);
  const img = r.avatar_url ? avatarHtml(r.name, r.avatar_url, r.avatar_color, { size: 40, cls: 'cv2-pill__img' }) : '';
  return `<div class="cv2-rail__item ${active ? 'is-active' : ''} ${unread ? 'is-unread' : ''}" data-rail-id="${r.id}" draggable="true">
    <span class="cv2-rail__pip"></span>
    <button type="button" class="cv2-pill" data-act="open-server" data-room="${r.id}" data-tip="${esc(r.name)}" data-tip-side="right">
      ${img || `<span class="cv2-pill__txt">${esc(initials(r.name))}</span>`}
      ${inVoice ? `<span class="cv2-pill__voice">${IC.speaker(10)}</span>` : ''}
      ${badge(mention)}
    </button>
  </div>`;
}

export function renderRail(): string {
  const v = S.view;
  const homeActive = v.kind === 'friends' || v.kind === 'worlds' || v.kind === 'invites' || v.kind === 'prime';
  const homeN = homeBadgeCount();
  // ЛС над разделителем: с непрочитанными + открытая сейчас беседа (как в референсе)
  const dmItems = S.dms
    .filter((d) => (d.unread_count || 0) > 0 || (v.kind === 'dm' && v.peerId === d.peer_id))
    .slice(0, 6)
    .map((d) => {
      const u = userOf(d.peer_id);
      const active = v.kind === 'dm' && v.peerId === d.peer_id;
      return `<div class="cv2-rail__item is-dm ${active ? 'is-active' : ''}">
        <span class="cv2-rail__pip"></span>
        <button type="button" class="cv2-pill is-round" data-act="open-dm" data-peer="${d.peer_id}" data-tip="${esc(u.username)}" data-tip-side="right">
          ${avatarHtml(u.username, u.avatar_url || d.peer_avatar_url, u.avatar_color || d.peer_avatar_color, { size: 40, uid: d.peer_id })}
          ${badge(d.unread_count || 0)}
        </button>
      </div>`;
    })
    .join('');
  const groupItems = S.rooms
    .filter((r) => r.kind === 'group' && ((r.unread_count || 0) > 0 || (v.kind === 'group' && v.roomId === r.id)))
    .slice(0, 4)
    .map((g) => {
      const active = v.kind === 'group' && v.roomId === g.id;
      return `<div class="cv2-rail__item is-dm ${active ? 'is-active' : ''}">
        <span class="cv2-rail__pip"></span>
        <button type="button" class="cv2-pill is-round is-group" data-act="open-group" data-room="${g.id}" data-tip="${esc(g.name)}" data-tip-side="right" style="--g:${groupBg(g)}">
          ${groupIcon(g, 40)}
          ${badge(g.unread_count || 0)}
        </button>
      </div>`;
    })
    .join('');
  return `
    <div class="cv2-rail__item ${homeActive || v.kind === 'dm' || v.kind === 'group' ? 'is-active' : ''} is-home">
      <span class="cv2-rail__pip"></span>
      <button type="button" class="cv2-pill is-home ${homeActive ? 'is-on' : ''}" data-act="open-home" data-tip="Личные сообщения" data-tip-side="right">
        ${IC.home(20)}
        ${badge(homeN)}
      </button>
    </div>
    ${dmItems}${groupItems}
    <div class="cv2-rail__sep"></div>
    <div class="cv2-rail__list" id="cv2-rail-list">${orderedServers().map(serverPill).join('')}</div>
    <div class="cv2-rail__item">
      <button type="button" class="cv2-pill is-tool" data-act="join-server" data-tip="Присоединиться к серверу" data-tip-side="right">${IMG.joinServer(20)}</button>
    </div>
    <div class="cv2-rail__item">
      <button type="button" class="cv2-pill is-tool" data-act="create-server" data-tip="Создать сервер" data-tip-side="right">${IMG.createServer(20)}</button>
    </div>
    <div class="cv2-rail__item ${v.kind === 'travel' ? 'is-active' : ''}">
      <button type="button" class="cv2-pill is-tool" data-act="open-travel" data-tip="Путешествие" data-tip-side="right">${IMG.exploreServers(20)}</button>
    </div>`;
}

function groupBg(g: Room): string {
  return groupColor(g.id);
}

function setBadge(host: Element | null, n: number): void {
  if (!host) return;
  const badge = host.querySelector(':scope > .cv2-badge');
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
  span.className = 'cv2-badge';
  span.textContent = text;
  host.appendChild(span);
}

/** Бейджи и активная пилюля без innerHTML: аватар сервера не декодируется заново на каждое сообщение. */
export function syncRail(el: HTMLElement): boolean {
  const home = el.querySelector<HTMLElement>('.cv2-rail__item.is-home');
  const sep = el.querySelector('.cv2-rail__sep');
  const list = el.querySelector('#cv2-rail-list');
  if (!home || !sep || !list) return false;
  const v = S.view;
  const homeActive = v.kind === 'friends' || v.kind === 'worlds' || v.kind === 'invites' || v.kind === 'prime';
  home.classList.toggle('is-active', homeActive || v.kind === 'dm' || v.kind === 'group');
  const travelBtn = el.querySelector<HTMLElement>('[data-act="open-travel"]');
  travelBtn?.closest('.cv2-rail__item')?.classList.toggle('is-active', v.kind === 'travel');
  const homeBtn = home.querySelector('.cv2-pill');
  homeBtn?.classList.toggle('is-on', homeActive);
  setBadge(homeBtn, homeBadgeCount());

  const want: string[] = [];
  for (const d of S.dms) {
    if ((d.unread_count || 0) > 0 || (v.kind === 'dm' && v.peerId === d.peer_id)) want.push(`p:${d.peer_id}`);
    if (want.length >= 6) break;
  }
  const dmCount = want.length;
  let groups = 0;
  for (const g of S.rooms) {
    if (g.kind !== 'group') continue;
    if ((g.unread_count || 0) > 0 || (v.kind === 'group' && v.roomId === g.id)) {
      want.push(`g:${g.id}`);
      groups += 1;
      if (groups >= 4) break;
    }
  }
  const have: HTMLElement[] = [];
  for (let node = el.firstElementChild; node && node !== sep; node = node.nextElementSibling) {
    if (node.classList.contains('is-dm')) have.push(node as HTMLElement);
  }
  if (have.length !== want.length) return false;
  for (let i = 0; i < have.length; i++) {
    const button = have[i].querySelector('button');
    if (!button) return false;
    const key = button.dataset.peer ? `p:${button.dataset.peer}` : `g:${button.dataset.room || ''}`;
    if (key !== want[i]) return false;
    if (button.dataset.peer) {
      const id = Number(button.dataset.peer);
      const row = S.dms.find((d) => d.peer_id === id);
      const u = userOf(id);
      // Лицо приходит после первого кадра: картинку меняем на месте, рейл не пересобираем.
      const ava = button.querySelector('.cv2-ava');
      if (ava) setAvaSrc(ava, u.avatar_url || row?.peer_avatar_url);
      have[i].classList.toggle('is-active', v.kind === 'dm' && v.peerId === id);
      setBadge(button, row?.unread_count || 0);
    } else {
      const id = Number(button.dataset.room);
      const row = S.rooms.find((r) => r.id === id);
      have[i].classList.toggle('is-active', v.kind === 'group' && v.roomId === id);
      setBadge(button, row?.unread_count || 0);
    }
  }

  const nodes = [...list.querySelectorAll<HTMLElement>(':scope > [data-rail-id]')];
  const servers = orderedServers();
  if (nodes.length !== servers.length) return false;
  for (let i = 0; i < nodes.length; i++) {
    const room = servers[i]!;
    if (Number(nodes[i].dataset.railId) !== room.id) return false;
    const inVoice = sameId(V.roomId, room.id);
    if (Boolean(nodes[i].querySelector('.cv2-pill__voice')) !== inVoice) return false;
    const serverAva = nodes[i].querySelector('.cv2-ava');
    if (serverAva) setAvaSrc(serverAva, room.avatar_url);
    nodes[i].classList.toggle('is-active', v.kind === 'server' && v.roomId === room.id);
    nodes[i].classList.toggle('is-unread', (room.unread_count || 0) > 0);
    setBadge(nodes[i].querySelector('.cv2-pill'), room.mention_count || 0);
  }
  return true;
}

/** DnD-перестановка серверов в rail; порядок сохраняется в localStorage. */
export function bindRailDnd(railEl: HTMLElement, onReorder: (ids: number[]) => void): void {
  let dragId: number | null = null;
  railEl.addEventListener('dragstart', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-rail-id]');
    if (!item) return;
    dragId = Number(item.dataset.railId);
    item.classList.add('is-drag');
    e.dataTransfer?.setData('text/plain', String(dragId));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  railEl.addEventListener('dragover', (e) => {
    if (dragId == null) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-rail-id]');
    if (!item) return;
    e.preventDefault();
    const r = item.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    railEl.querySelectorAll('.is-drop-before, .is-drop-after').forEach((n) => n.classList.remove('is-drop-before', 'is-drop-after'));
    item.classList.add(after ? 'is-drop-after' : 'is-drop-before');
  });
  railEl.addEventListener('drop', (e) => {
    if (dragId == null) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-rail-id]');
    e.preventDefault();
    const list = Array.from(railEl.querySelectorAll<HTMLElement>('[data-rail-id]')).map((n) => Number(n.dataset.railId));
    const from = list.indexOf(dragId);
    if (item && from >= 0) {
      const target = Number(item.dataset.railId);
      list.splice(from, 1);
      let to = list.indexOf(target);
      if (item.classList.contains('is-drop-after')) to += 1;
      list.splice(to, 0, dragId);
      onReorder(list);
    }
  });
  railEl.addEventListener('dragend', () => {
    dragId = null;
    railEl.querySelectorAll('.is-drag, .is-drop-before, .is-drop-after').forEach((n) => n.classList.remove('is-drag', 'is-drop-before', 'is-drop-after'));
  });
}
