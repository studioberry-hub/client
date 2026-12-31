// Экран «Путешествие»: каталог публичных серверов с обложкой, значком и описанием.

import { S } from '../store';
import { assetUrl, avatarHtml, cssUrl, esc } from '../util';
import { badgeUrl, discoverServers } from '../social';

export function renderTravelHead(): string {
  return `<div class="cv2-head__title"><span class="cv2-head__name">Путешествие</span></div>`;
}

function coverUrl(server: { id: string; bannerUrl?: string | null; avatarUrl?: string | null }): string {
  const room = S.rooms.find((item) => String(item.site_id || item.id) === server.id);
  // Сначала обложка сервера, затем обложка из списка комнат. Пустая карточка остаётся только если обложки нет.
  return assetUrl(server.bannerUrl || room?.banner_url);
}

function avatarOf(server: { id: string; avatarUrl?: string | null }): string | null {
  const room = S.rooms.find((item) => String(item.site_id || item.id) === server.id);
  return server.avatarUrl || room?.avatar_url || null;
}

export function renderTravelBody(): string {
  const servers = discoverServers();
  const cards = servers
    .map((server) => {
      const badge = server.primaryBadge || server.badges?.[0] || null;
      const cover = coverUrl(server);
      return `<article class="cv2-travel__card" data-act="travel-open" data-sid="${esc(server.id)}">
        <div class="cv2-travel__cover ${cover ? 'has-img' : ''}" ${cover ? `style="background-image:url('${cssUrl(cover)}')"` : ''}></div>
        <div class="cv2-travel__body">
          <div class="cv2-travel__title">
            ${avatarHtml(server.name, avatarOf(server), null, { size: 32, letters: true, cls: 'is-square' })}
            <strong>${esc(server.name)}</strong>
            ${badge ? `<img class="cv2-travel__badge" src="${esc(badgeUrl(badge.asset))}" alt="${esc(badge.label)}" data-tip="${esc(badge.label)}">` : ''}
          </div>
          <p>${esc(server.description || 'Публичный сервер')}</p>
          <div class="cv2-travel__meta"><span class="is-on">${server.membersOnline || 0} в сети</span><span>${server.membersTotal || 0} участников</span></div>
        </div>
      </article>`;
    })
    .join('');
  return `<div class="cv2-travel">
    <div class="cv2-travel__hero">
      <h1>Найдите сообщество себе по душе</h1>
      <p>Здесь собраны публичные серверы с бустами. Без бустов сервер сюда не попадает.</p>
    </div>
    <h2>Рекомендуемые серверы</h2>
    <div class="cv2-travel__grid">${cards || '<div class="cv2-empty"><div class="cv2-empty__text">Подходящих серверов пока нет. В Путешествие попадают публичные серверы с бустами.</div></div>'}</div>
  </div>`;
}
