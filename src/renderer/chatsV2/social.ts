// Клиентский слой бейджей, тегов, бустов и Путешествия: IPC social:* с запасным localStorage.

import { S, invalidate, roomById } from './store';
import type { Room } from './types';

let snapshotKey = '';

export type SocialBadge = { id: string; label: string; asset: string; kind?: string; group?: string };
export type GuildTag = { name: string; icon: string; color: string; iconAsset?: string; serverId?: string; serverName?: string; server?: SocialServer };
export type ProfileLinks = { youtube?: string | null; telegram?: string | null; namemc?: string | null };
export type BoostSlot = { serverId: string; appliedAt: number; movableAt?: number };
export type SocialUser = {
  id: string;
  badges: SocialBadge[];
  subscription?: string | null;
  guildTag?: GuildTag | null;
  bannerUrl?: string | null;
  hasBanner?: boolean;
  bio?: string | null;
  links?: ProfileLinks | null;
  boostSlots?: BoostSlot[];
  primeGiftsLeft?: number;
};
export type SocialServer = {
  id: string;
  name: string;
  description?: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  membersTotal?: number;
  membersOnline?: number;
  public?: boolean;
  community?: boolean;
  boosts?: number;
  boostLevel?: number;
  boostCollectEnabled?: boolean;
  boostWidgetVisible?: boolean;
  tagUnlocked?: boolean;
  tags?: string[];
  tag?: { name: string; icon: string; color: string } | null;
  badges?: SocialBadge[];
  primaryBadge?: SocialBadge | null;
};

type Api = {
  socialCatalog?: () => Promise<{ badges?: SocialBadge[]; missingEndpoints?: string[] }>;
  socialSnapshot?: () => Promise<{ admin?: boolean; servers?: SocialServer[]; users?: SocialUser[]; backend?: string }>;
  socialUser?: (id: string) => Promise<SocialUser>;
  socialServer?: (id: string) => Promise<SocialServer>;
  socialDiscover?: () => Promise<{ servers?: SocialServer[] }>;
  socialSyncServers?: (payload: unknown) => Promise<unknown>;
  socialSetGuildTag?: (userId: string, serverId: string) => Promise<SocialUser>;
  socialSetVisibility?: (payload: unknown) => Promise<SocialServer>;
  socialSetServerTag?: (payload: unknown) => Promise<SocialServer>;
  socialSetUserBanner?: (payload: unknown) => Promise<SocialUser>;
  socialSetProfile?: (payload: unknown) => Promise<SocialUser>;
  socialGiftPrime?: (payload: unknown) => Promise<{ giver?: SocialUser; receiver?: SocialUser; giftsLeft?: number }>;
  socialApplyBoost?: (payload: unknown) => Promise<{ user?: SocialUser; server?: SocialServer }>;
  socialReleaseBoost?: (payload: unknown) => Promise<{ user?: SocialUser; server?: SocialServer | null }>;
  socialAdminGrantBadge?: (payload: unknown) => Promise<SocialUser>;
  socialAdminRevokeBadge?: (payload: unknown) => Promise<SocialUser>;
  socialAdminSubscription?: (payload: unknown) => Promise<SocialUser>;
  socialAdminBoosts?: (payload: unknown) => Promise<SocialServer>;
  socialAdminServerBadge?: (payload: unknown) => Promise<SocialServer>;
  socialAdminStatus?: () => Promise<{ admin?: boolean }>;
  socialNativeOpen?: () => Promise<unknown>;
};

const api = (): Api => ((window as unknown as { electronAPI?: Api }).electronAPI || {}) as Api;

const users = new Map<string, SocialUser>();
const servers = new Map<string, SocialServer>();
const heldBadges = new Map<string, SocialBadge[]>();
const heldTags = new Map<string, GuildTag | null>();
const heldVerified = new Map<string, boolean>();
let catalog: SocialBadge[] = [];
let admin = false;
let loaded = false;
let remoteSnapshot = false;

export type BadgeCardInfo = {
  id: string;
  title: string;
  text: string;
  asset: string;
  tone: '' | 'prime' | 'creators';
  moreUrl: string;
};

/** Тексты карточки значка: те же формулировки, что на макете всплывающего описания. */
const BADGE_CARD_COPY: Record<string, { title: string; text: string; tone?: 'prime' | 'creators'; more?: boolean }> = {
  uc_admin: {
    title: 'Администратор',
    text: 'Является управляющим лицом платформы. Контролирует всю работу и порядок.\n\nПросто так администратором не стать: этот значок есть только у руководства проекта.',
  },
  uc_developer: {
    title: 'Разработчик',
    text: 'Создаёт этот проект и следит за исправлением всех багов.\n\nЕсть только у разработчиков проекта Undefined Client. Просто так не получить.',
  },
  uc_youtuber: {
    title: 'Ютубер',
    text: 'Медиа-лицо и блогер, создающий контент для большой аудитории. Важная и почитаемая персона в нашем проекте.\n\nСледите за ним, может вы попадёте в кадр.',
  },
  uc_prime: {
    title: 'Подписчик Prime',
    text: 'Является держателем подписки Prime, дающей множество функций Prime в Undefined Client.',
    tone: 'prime',
    more: true,
  },
  uc_prime_creators: {
    title: 'Подписчик Prime for Creators',
    text: 'Является держателем подписки Prime для креаторов, дающей множество функций Prime в Undefined Client.',
    tone: 'creators',
    more: true,
  },
  uc_undefined_team: {
    title: 'Undefined Team',
    text: 'Значок команды проекта Undefined Client.\n\nЕсть только у участников команды. Просто так не получить.',
  },
};

export function badgeCardInfo(badge: SocialBadge): BadgeCardInfo {
  const copy = BADGE_CARD_COPY[badge.id];
  return {
    id: badge.id,
    title: copy?.title || badge.label || 'Значок',
    text: copy?.text || `Значок «${badge.label || 'без названия'}».`,
    asset: badge.asset,
    tone: copy?.tone || '',
    moreUrl: copy?.more ? 'https://uprojects.site/client' : '',
  };
}

export function badgeUrl(asset: string | undefined): string {
  if (!asset) return '';
  if (/^(https?:|data:|blob:|\/)/.test(asset)) return asset;
  // Страница живёт в src/renderer, поэтому относительный путь совпадает с остальными иконками чата.
  if (asset.startsWith('assets/')) return `../../${asset}`;
  return asset;
}

/** Цвет тега только в формате #rrggbb, иначе запасной красный. */
export function tagCssColor(color: string | undefined): string {
  const raw = String(color || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#ff3232';
}

function tagMaskSrc(asset: string | undefined): string {
  return badgeUrl(asset || 'assets/badges/discord/guilds/1.svg').replace(/["\\]/g, '');
}

/** Значок тега: исходный рисунок остаётся, тон задаёт слой --tag через смешение color. */
export function tagIconHtml(asset: string | undefined, size = 14): string {
  const src = tagMaskSrc(asset);
  if (!src) return '';
  return `<span class="cv2-tag-ico" aria-hidden="true" style="width:${size}px;height:${size}px"><img src="${src}" alt=""><i class="cv2-tag-ico__tone" style="-webkit-mask-image:url(&quot;${src}&quot;);mask-image:url(&quot;${src}&quot;)"></i></span>`;
}

/** Смена значка в уже отрисованном превью: картинка и маска тона, цвет берётся из --tag. */
export function applyTagIconMask(el: HTMLElement | null, asset: string | undefined): void {
  if (!el) return;
  const src = tagMaskSrc(asset);
  const img = el.querySelector('img');
  if (img) img.setAttribute('src', src);
  const tone = el.querySelector<HTMLElement>('.cv2-tag-ico__tone');
  if (!tone) return;
  tone.style.setProperty('-webkit-mask-image', `url("${src}")`);
  tone.style.setProperty('mask-image', `url("${src}")`);
}

export function socialAdmin(): boolean {
  return admin || Boolean(S.me.admin);
}

export function socialCatalog(): SocialBadge[] {
  return catalog;
}

/** Ключи пользователя: сначала id сайта, потом числовой UI. Числовой ключ на сайте даёт 404. */
function userLookupKeys(id: string | number): string[] {
  const keys = new Set<string>();
  const n = Number(id);
  if (Number.isFinite(n)) {
    const site = S.userKeys.get(n);
    if (site) keys.add(site);
    if (S.me.id != null && n === S.me.id && S.me.key) keys.add(String(S.me.key));
  }
  const raw = String(id);
  if (raw) keys.add(raw);
  return [...keys];
}

function socialBlank(card: SocialUser | null | undefined): boolean {
  if (!card) return true;
  return !(card.badges || []).length && !card.guildTag && !card.subscription && !card.bannerUrl && !card.hasBanner && !card.bio && !card.links?.youtube && !card.links?.telegram && !card.links?.namemc;
}

function holdKey(id: string | number): string {
  return String(id);
}

function rememberUserAliases(card: SocialUser, keys: string[]): void {
  rememberUser(card);
  const stored = users.get(String(card.id)) || card;
  for (const key of keys) {
    if (key) users.set(key, stored);
  }
}

export function socialUser(id: string | number | null | undefined): SocialUser | null {
  if (id == null) return null;
  for (const key of userLookupKeys(id)) {
    const hit = users.get(key);
    if (hit) return hit;
  }
  return null;
}

export function socialServer(id: string | number | null | undefined): SocialServer | null {
  if (id == null) return null;
  return servers.get(String(id)) || null;
}

/** Сбор бустов включён, пока сервер явно его не выключил. */
export function boostCollectEnabled(server: SocialServer | null | undefined): boolean {
  return server?.boostCollectEnabled !== false;
}

export function boostWidgetVisible(server: SocialServer | null | undefined): boolean {
  return Boolean(server?.boostWidgetVisible) && boostCollectEnabled(server);
}

export function journeyEligible(server: SocialServer | null | undefined): boolean {
  return Boolean(server?.public) && boostCollectEnabled(server) && Number(server?.boosts || 0) > 0;
}

export function discoverServers(): SocialServer[] {
  return [...servers.values()]
    .filter((server) => journeyEligible(server))
    .map((server) => {
      const room = S.rooms.find((item) => String(item.site_id || item.id) === server.id);
      return {
        ...server,
        bannerUrl: server.bannerUrl || room?.banner_url || null,
        avatarUrl: server.avatarUrl || room?.avatar_url || null,
        description: server.description || room?.description || '',
      };
    });
}

function rememberUser(card: SocialUser | null | undefined, authoritative = false): void {
  if (!card?.id) return;
  const badges = (card.badges || []).filter((badge) => badge.id !== 'uc_founder' && badge.id !== 'uc_prime' && badge.id !== 'uc_prime_creators');
  const next = { ...card, badges };
  const prev = users.get(String(card.id));
  // Пустой промежуточный ответ не затирает уже известные значки, тег и подписку.
  if (!authoritative && prev && socialBlank(next) && !socialBlank(prev)) return;
  users.set(String(card.id), next);
  if (!socialBlank(next) || authoritative) {
    heldBadges.set(String(card.id), badges);
    heldTags.set(String(card.id), next.guildTag || null);
  }
}

function rememberServer(card: SocialServer | null | undefined): void {
  if (card?.id) servers.set(String(card.id), card);
}

/** Числовой id UI и строковый id сайта должны указывать на одну карточку. */
function rebindUserAliases(): void {
  for (const [num, site] of S.userKeys) {
    const card = users.get(String(site)) || users.get(String(num));
    if (!card) continue;
    users.set(String(site), card);
    users.set(String(num), card);
  }
  if (S.me.id != null && S.me.key) {
    const card = users.get(String(S.me.key)) || users.get(String(S.me.id));
    if (card) {
      users.set(String(S.me.key), card);
      users.set(String(S.me.id), card);
    }
  }
}

export async function loadSocial(): Promise<void> {
  try {
    const cat = await api().socialCatalog?.();
    if (Array.isArray(cat?.badges)) catalog = (cat!.badges as SocialBadge[]).filter((item) => item.id !== 'uc_founder');
  } catch {
    /* каталог подтянется позже */
  }
  try {
    const snap = await api().socialSnapshot?.();
    if (snap && (Array.isArray(snap.users) || Array.isArray(snap.servers))) {
      admin = Boolean(snap.admin);
      const fromRemote = snap.backend !== 'local-fallback';
      if (fromRemote) remoteSnapshot = true;
      // Локальный запасной снимок неполный: им нельзя стирать карточки, уже пришедшие с сайта.
      if (fromRemote || !remoteSnapshot) {
        for (const server of snap.servers || []) rememberServer(server);
        for (const user of snap.users || []) rememberUser(user, fromRemote);
        rebindUserAliases();
      }
    }
  } catch {
    /* локальный слой может быть ещё пуст */
  }
  loaded = true;
  // В ключ не кладём баннеры и описания целиком: снимок и так опрашивается, а длинные URL тормозят сравнение.
  const nextKey = [
    catalog.map((item) => item.id).join(','),
    [...servers.values()].map((server) => `${server.id}:${server.boosts || 0}:${server.boostLevel || 0}:${server.tag?.name || ''}:${server.avatarUrl || ''}:${(server.bannerUrl || '').length}`).join('|'),
    [...users.values()].map((user) => `${user.id}:${user.subscription || ''}:${(user.bannerUrl || '').length}:${user.guildTag?.serverId || ''}:${(user.bio || '').length}:${user.links?.youtube || ''}:${(user.boostSlots || []).length}:${(user.badges || []).map((b) => b.id).join(',')}`).join('|'),
  ].join('#');
  if (nextKey === snapshotKey) return;
  snapshotKey = nextKey;
  const membersOpen = (S.view.kind === 'server' || S.view.kind === 'group') && !S.ui.asidePanel;
  if (membersOpen) {
    // Значки и теги дописываются на месте: снимок social не должен пересобирать список участников.
    patchNicknameMarks(document.getElementById('cv2-aside'));
    patchNicknameMarks(document.getElementById('cv2-feed'));
    invalidate('rail', 'sidebar');
    return;
  }
  invalidate('rail', 'sidebar', 'aside', 'main');
}

export async function syncRooms(rooms: Room[]): Promise<void> {
  const payload = {
    servers: rooms
      .filter((room) => room.kind !== 'group')
      .map((room) => ({
        id: String(room.site_id || room.id),
        name: room.name,
        description: room.description || '',
        avatarUrl: room.avatar_url,
        bannerUrl: room.banner_url,
        membersTotal: room.members_total || room.members?.length || 0,
        membersOnline: room.members_online || 0,
        ownerId: room.creator_id != null ? String(room.creator_id) : undefined,
      })),
  };
  try {
    await api().socialSyncServers?.(payload);
  } catch {
    /* синхронизация необязательна для отрисовки чата */
  }
  await loadSocial();
}

export async function ensureUserSocial(id: string | number, force = false): Promise<SocialUser | null> {
  const keys = userLookupKeys(id);
  const cached = socialUser(id);
  // Без force оставляем кэш, чтобы список участников не долбил IPC на каждую карточку.
  if (!force && cached && loaded) return cached;
  let best: SocialUser | null = cached;
  for (const key of keys) {
    try {
      const card = await api().socialUser?.(key);
      if (!card) continue;
      const siteKey = keys[0];
      const authoritative = key === siteKey && key !== String(Number(key));
      // Пустая карточка по числовому id — промах, а не новый снимок.
      if (socialBlank(card) && best && !socialBlank(best) && !authoritative) continue;
      rememberUser(card, authoritative);
      rememberUserAliases(users.get(String(card.id)) || card, keys);
      best = socialUser(id) || card;
      if (((card.badges || []).length || card.guildTag || card.subscription) && (card.bio != null || card.links)) break;
    } catch {
      /* пробуем следующий ключ */
    }
  }
  if (best) rememberUserAliases(best, keys);
  return socialUser(id) || best;
}

export async function ensureServerSocial(id: string | number): Promise<SocialServer | null> {
  const key = String(id);
  try {
    const card = await api().socialServer?.(key);
    rememberServer(card);
    return card || null;
  } catch {
    return servers.get(key) || null;
  }
}

export async function refreshDiscover(): Promise<SocialServer[]> {
  try {
    const res = await api().socialDiscover?.();
    for (const server of res?.servers || []) rememberServer(server);
  } catch {
    /* остаётся локальный снимок */
  }
  return discoverServers();
}

export async function setMyGuildTag(serverId: string): Promise<void> {
  const uid = S.me.id != null ? String(S.me.id) : '';
  const siteId = String(S.me.key || uid);
  if (!siteId) return;
  const card = await api().socialSetGuildTag?.(siteId, serverId);
  if (!card) throw new Error('Не удалось сохранить тег');
  rememberUser(card, true);
  rememberUserAliases(card, userLookupKeys(uid || siteId));
  snapshotKey = '';
  invalidate('aside', 'main', 'sidebar');
}

export async function setServerVisibility(id: string, patch: Record<string, unknown>): Promise<void> {
  const card = await api().socialSetVisibility?.({ id, ...patch });
  rememberServer(card);
  snapshotKey = '';
  invalidate('sidebar', 'main', 'rail');
}

/** Сохранить свою обложку карточки. Показ обложки всё равно зависит от подписки. */
export function hasPrimePlan(id?: string | number | null): boolean {
  const social = id == null ? (S.me.id != null ? socialUser(S.me.id) : socialUser(S.me.key)) : socialUser(id);
  return social?.subscription === 'prime' || social?.subscription === 'prime_creators';
}

export async function setMyProfile(patch: { bio?: string; links?: ProfileLinks }): Promise<void> {
  const uid = S.me.id != null ? String(S.me.id) : '';
  const siteId = String(S.me.key || uid);
  if (!siteId) throw new Error('Нет текущего пользователя');
  const card = await api().socialSetProfile?.({ userId: siteId, ...patch });
  if (!card) throw new Error('Не удалось сохранить профиль');
  rememberUser(card, true);
  rememberUserAliases(card, userLookupKeys(uid || siteId));
  snapshotKey = '';
  invalidate('aside', 'main');
}

export async function giftPrime(userId: string): Promise<number> {
  const res = await api().socialGiftPrime?.({ userId });
  if (!res?.receiver) throw new Error('Не удалось подарить Prime');
  if (res.giver) rememberUser(res.giver, true);
  rememberUser(res.receiver, true);
  snapshotKey = '';
  invalidate('aside', 'main', 'sidebar');
  return Number(res.giftsLeft ?? 0);
}

export async function applyMyBoost(serverId: string): Promise<void> {
  const res = await api().socialApplyBoost?.({ serverId });
  if (!res?.user) throw new Error('Не удалось отдать буст');
  rememberUser(res.user, true);
  if (res.server) rememberServer(res.server);
  snapshotKey = '';
  invalidate('aside', 'main', 'sidebar');
}

export async function releaseMyBoost(serverId: string, appliedAt: number): Promise<void> {
  const res = await api().socialReleaseBoost?.({ serverId, appliedAt });
  if (!res?.user) throw new Error('Не удалось забрать буст');
  rememberUser(res.user, true);
  if (res.server) rememberServer(res.server);
  snapshotKey = '';
  invalidate('aside', 'main', 'sidebar');
}

export async function setUserBanner(dataUrl: string): Promise<void> {
  const uid = S.me.id != null ? String(S.me.id) : '';
  const siteId = String(S.me.key || uid);
  if (!siteId) throw new Error('Нет текущего пользователя');
  const card = await api().socialSetUserBanner?.({ userId: siteId, dataUrl });
  if (!card) throw new Error('Не удалось сохранить обложку');
  rememberUser(card, true);
  rememberUserAliases(card, userLookupKeys(uid || siteId));
  snapshotKey = '';
  invalidate('aside', 'main');
}

export async function setServerTag(id: string, name: string, icon: string, color: string): Promise<void> {
  const card = await api().socialSetServerTag?.({ id, name, icon, color });
  rememberServer(card);
  snapshotKey = '';
  // Карточка пользователя берёт актуальный тег сервера, а не устаревший снимок профиля.
  for (const user of users.values()) {
    if (user.guildTag?.serverId === id && card?.tag) {
      user.guildTag = {
        ...user.guildTag,
        name: card.tag.name,
        icon: card.tag.icon,
        color: card.tag.color,
        iconAsset: catalogAsset(card.tag.icon, 'assets/badges/discord/guilds/1.svg'),
        server: card,
      };
    }
  }
  invalidate('aside', 'main', 'sidebar');
}

export async function grantBadge(userId: string, badge: string): Promise<void> {
  rememberUser(await api().socialAdminGrantBadge?.({ userId, badge }), true);
  invalidate('aside');
}

export async function revokeBadge(userId: string, badge: string): Promise<void> {
  rememberUser(await api().socialAdminRevokeBadge?.({ userId, badge }), true);
  invalidate('aside');
}

export async function grantSubscription(userId: string, plan: string): Promise<void> {
  rememberUser(await api().socialAdminSubscription?.({ userId, plan }), true);
  invalidate('aside');
}

export async function grantBoosts(id: string, boosts: number): Promise<void> {
  rememberServer(await api().socialAdminBoosts?.({ id, boosts }));
  invalidate('sidebar', 'main');
}

export async function grantServerBadge(id: string, badge: string, grant: boolean): Promise<void> {
  rememberServer(await api().socialAdminServerBadge?.({ id, badge, grant }));
  invalidate('sidebar', 'main');
}

export function roomSiteId(roomId: number): string {
  return String(roomById(roomId)?.site_id || roomId);
}

export function tagIcons(): SocialBadge[] {
  return catalog.filter((item) => item.kind === 'tag' || item.id.startsWith('tag_'));
}

/** Тег, который сервер сам сохранил. Запасной тег официального чата сюда не входит. */
export function configuredServerTag(sid: string): { name: string; color: string; iconAsset: string } | null {
  const tag = socialServer(sid)?.tag;
  if (!tag?.name) return null;
  return {
    name: tag.name,
    color: tagCssColor(tag.color),
    iconAsset: catalogAsset(tag.icon, 'assets/badges/discord/guilds/1.svg'),
  };
}

export function userBadgeCatalog(): SocialBadge[] {
  return catalog.filter((item) => item.id !== 'uc_founder' && item.id !== 'uc_prime' && item.id !== 'uc_prime_creators' && (item.kind === 'user' || (!item.kind && !item.id.startsWith('server_') && !item.id.startsWith('tag_'))));
}

export function serverBadgeCatalog(): SocialBadge[] {
  return catalog.filter((item) => item.kind === 'server' || item.id.startsWith('server_'));
}

function catalogAsset(id: string, fallback: string): string {
  return catalog.find((item) => item.id === id)?.asset || fallback;
}

function knownBadge(id: string, label: string, asset: string): SocialBadge {
  return { id, label, asset: catalogAsset(id, asset), kind: 'user' };
}

/** Сопоставление старых текстовых ролей и slug профиля с иконками каталога. Founder больше не рисуем. */
function mapKnownBadge(raw: string): SocialBadge | null {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (/founder|основател/i.test(text)) return null;
  if (/undefined\s*team/i.test(text)) return knownBadge('uc_undefined_team', 'Undefined Team', 'assets/badges/uclient/undefined_team.svg');
  if (/youtub|ютуб/i.test(text)) return knownBadge('uc_youtuber', 'Ютубер', 'assets/badges/uclient/youtuber.svg');
  if (/develop|разработ/i.test(text)) return knownBadge('uc_developer', 'Разработчик', 'assets/badges/uclient/developer.svg');
  if (/admin|админ/i.test(text)) return knownBadge('uc_admin', 'Администратор', 'assets/badges/uclient/admin.svg');
  if (/prime.?creator/i.test(text)) return knownBadge('uc_prime_creators', 'Prime for Creators', 'assets/badges/uclient/prime_forcreators_subscribtion.svg');
  if (/\bprime\b/i.test(text)) return knownBadge('uc_prime', 'Prime', 'assets/badges/uclient/prime_subscribtion.svg');
  const fromCatalog = catalog.find((item) => item.id === text || item.label.toLowerCase() === text.toLowerCase());
  if (!fromCatalog || fromCatalog.id === 'uc_founder') return null;
  return fromCatalog;
}

function pushBadge(out: SocialBadge[], seen: Set<string>, badge: SocialBadge | null | undefined): void {
  if (!badge?.id || badge.id === 'uc_founder' || seen.has(badge.id)) return;
  const asset = badge.asset || mapKnownBadge(badge.id)?.asset || mapKnownBadge(badge.label)?.asset || '';
  if (!asset) return;
  seen.add(badge.id);
  out.push({ ...badge, asset });
}

export function isOfficialRoom(roomId: number | string | null | undefined): boolean {
  if (roomId == null) return false;
  const room = typeof roomId === 'number' ? roomById(roomId) : S.rooms.find((item) => String(item.site_id || item.id) === String(roomId));
  const site = String(room?.site_id || roomId);
  const name = String(room?.name || '').trim().toLowerCase();
  return site === 'project-official' || Boolean(room?.is_global) || name === 'чат проекта';
}

/** Обложка карточки: только подписка. Картинка своя, иначе спокойный тон аватара. */
export function userCardBanner(uid: number | string): { show: boolean; url: string } {
  const social = socialUser(uid);
  const show = Boolean(social?.subscription || social?.hasBanner);
  return { show, url: show ? String(social?.bannerUrl || '') : '' };
}

/** Prime на карточке: subscription или hasBanner с сайта. Числовой UI и UUID — одна карточка. */
export function canSetUserBanner(uid: string | number | null | undefined): boolean {
  const social = socialUser(uid) || (S.me.key ? socialUser(S.me.key) : null);
  return Boolean(social?.subscription || social?.hasBanner);
}

/** Иконки бейджей карточки: только социальный слой и подписка. Роли сервера значки больше не подставляют. */
export function iconBadgesFor(uid: number | string, _roomId?: number | null): SocialBadge[] {
  const out: SocialBadge[] = [];
  const seen = new Set<string>();
  const social = socialUser(uid);
  for (const badge of social?.badges || []) pushBadge(out, seen, badge);
  if (social?.subscription) pushBadge(out, seen, mapKnownBadge(social.subscription));
  const profile = S.profiles.get(Number(uid));
  for (const badge of profile?.badges || []) {
    pushBadge(out, seen, mapKnownBadge(badge.slug) || mapKnownBadge(badge.label));
  }
  const key = holdKey(uid);
  if (out.length) {
    heldBadges.set(key, out);
    return out;
  }
  // Пока нет нового полного снимка, держим последние известные значки.
  if (!social && heldBadges.get(key)?.length) return heldBadges.get(key)!;
  if (social && socialBlank(social) && heldBadges.get(key)?.length) return heldBadges.get(key)!;
  heldBadges.set(key, out);
  return out;
}

/** Синяя галочка у ника только при явной выдаче verified. Staff, роли, владелец и бейджи её не дают. */
export function nicknameVerified(uid: number, _roomId?: number | null): boolean {
  const user = S.users.get(uid);
  const key = holdKey(uid);
  if (user?.verified != null) {
    const on = Boolean(user.verified);
    heldVerified.set(key, on);
    return on;
  }
  // Пока флаг verified ещё не пришёл, не мигаем уже показанной галочкой.
  return Boolean(heldVerified.get(key));
}

export function nicknameVerifyHtml(uid: number, roomId?: number | null): string {
  if (!nicknameVerified(uid, roomId)) return '';
  return `<img class="cv2-nick-verify" src="../../assets/icons/verify.svg" alt="" width="16" height="16">`;
}

/** У ника оставляем одну галочку: лишние значки из старой разметки снимаем без перерисовки всей ленты. */
export function patchNicknameMarks(root: ParentNode | null | undefined): void {
  if (!root) return;
  for (const head of Array.from(root.querySelectorAll<HTMLElement>('.cv2-msg__head, .cv2-mrow__name'))) {
    const uidRaw = head.querySelector<HTMLElement>('[data-uid]')?.dataset.uid || head.closest<HTMLElement>('[data-uid]')?.dataset.uid;
    const uid = Number(uidRaw);
    const marks = Array.from(head.querySelectorAll<HTMLElement>('.cv2-nick-verify, .cv2-ucard__verify, .cv2-mrow__badges, .cv2-ucard__badges, .cv2-nick-tag'));
    const roomId = S.view.kind === 'server' || S.view.kind === 'group' ? S.view.roomId : null;
    const want = Number.isFinite(uid) && uid ? nicknameVerifyHtml(uid, roomId) : '';
    const wantTag = Number.isFinite(uid) && uid ? guildTagChipHtml(uid) : '';
    let kept = false;
    let keptTag = false;
    for (const node of marks) {
      if (!kept && node.classList.contains('cv2-nick-verify') && want) {
        kept = true;
        continue;
      }
      if (!keptTag && node.classList.contains('cv2-nick-tag') && wantTag) {
        keptTag = true;
        continue;
      }
      node.remove();
    }
    const name = head.querySelector('.cv2-msg__name, .cv2-mrow__nick, .cv2-ucard__name') || head;
    if (want && !kept) name.insertAdjacentHTML('afterend', want);
    if (wantTag && !keptTag) {
      const after = head.querySelector('.cv2-nick-verify') || name;
      after.insertAdjacentHTML('afterend', wantTag);
    }
  }
}

function tagFromServer(server: SocialServer | null, sid: string): GuildTag | null {
  if (server?.tag?.name) {
    return {
      name: server.tag.name,
      icon: server.tag.icon,
      color: server.tag.color || '#ff3232',
      iconAsset: catalogAsset(server.tag.icon, 'assets/badges/discord/guilds/1.svg'),
      serverId: server.id,
      serverName: server.name,
      server,
    };
  }
  if (isOfficialRoom(sid)) {
    return {
      name: 'UCLIENT',
      icon: 'tag_1',
      color: '#ff3232',
      iconAsset: catalogAsset('tag_1', 'assets/badges/discord/guilds/1.svg'),
      serverId: sid,
      serverName: server?.name || 'Чат проекта',
    };
  }
  return null;
}

/** Компактный тег рядом с ником: тон значка, рисунок не заливается сплошным цветом. Клик открывает карточку сервера. */
export function guildTagChipHtml(uid: number, cls = 'cv2-nick-tag'): string {
  const tag = visibleGuildTag(uid);
  if (!tag?.name) return '';
  const sid = String(tag.serverId || '');
  const act = sid ? ` data-act="server-card" data-sid="${escAttr(sid)}"` : '';
  return `<span class="${cls}" style="--tag:${escAttr(tagCssColor(tag.color))}" data-tip="${escAttr(tag.serverName || tag.name)}"${act}>${
    tag.iconAsset ? tagIconHtml(tag.iconAsset, 12) : ''
  }<span>${escAttr(tag.name)}</span></span>`;
}

/** Короткий тег сервера для карточки: свой сохранённый или запасной тег официального чата. */
export function serverTagView(sid: string): { name: string; color: string; iconAsset: string } | null {
  const live = configuredServerTag(sid);
  if (live) return live;
  if (!isOfficialRoom(sid)) return null;
  return {
    name: 'UCLIENT',
    color: '#ff3232',
    iconAsset: catalogAsset('tag_1', 'assets/badges/discord/guilds/1.svg'),
  };
}

function escAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Тег показывается только если человек сам выбрал его в модалке. */
export function visibleGuildTag(uid: number | string): GuildTag | null {
  const social = socialUser(uid);
  const chosen = social?.guildTag?.serverId;
  let tag: GuildTag | null = null;
  if (chosen) {
    const server = socialServer(chosen);
    if (server && !boostCollectEnabled(server)) tag = null;
    else {
      const live = tagFromServer(server, chosen);
      if (live) tag = live;
      else if (social?.guildTag?.name) tag = social.guildTag;
    }
  }
  const key = holdKey(uid);
  if (tag?.name) {
    heldTags.set(key, tag);
    return tag;
  }
  // Пока карточки нет в кэше, не держим старый тег после общего снятия.
  if (!social && heldTags.get(key)?.name) return heldTags.get(key)!;
  heldTags.set(key, tag);
  return tag;
}

/** Один явно выданный значок сервера. Публичность и сообщество сами значок не ставят. */
export function headerServerBadge(roomId: number): SocialBadge | null {
  const room = roomById(roomId);
  const social = socialServer(room?.site_id || roomId);
  const ready = social?.primaryBadge || social?.badges?.[0];
  if (ready?.asset) return ready;
  return null;
}
