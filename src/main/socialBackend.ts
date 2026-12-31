// Социальный слой Electron: бейджи, бусты, теги и каталог Путешествия.
// Сначала сайт /api/messenger, пока эндпоинта нет — локальный social.json.

import fs from 'node:fs';
import path from 'node:path';
import { ipcMain } from 'electron';
import { getApiBase } from '../shared/apiBase';
import { getMessengerSessionToken } from './messenger-api';
import { getLauncherDataDir } from './paths';
import { BADGES, findBadge, type BadgeDef } from './socialCatalog';

type GuildTag = { name: string; icon: string; color: string };
type BoostSlot = { serverId: string; appliedAt: number };
type ProfileLinks = { youtube: string | null; telegram: string | null; namemc: string | null };
type UserSocial = {
  badges: string[];
  subscription: string | null;
  guildTagServer: string | null;
  bannerUrl: string | null;
  bio: string;
  links: ProfileLinks;
  primeGifts: string[];
  boostSlots: BoostSlot[];
};

const BOOST_HOLD_MS = 30 * 24 * 60 * 60 * 1000;
const PRIME_GIFT_LIMIT = 10;
const PRIME_BOOST_SLOTS = 2;
type ServerSocial = {
  id: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  membersTotal: number;
  membersOnline: number;
  ownerId: string | null;
  public: boolean;
  community: boolean;
  boosts: number;
  boostCollectEnabled: boolean;
  boostWidgetVisible: boolean;
  badges: string[];
  tags: string[];
  tag: GuildTag | null;
};
type SocialFile = {
  users: Record<string, UserSocial>;
  servers: Record<string, ServerSocial>;
  clearedGuildTagsV1: boolean;
};

type RemoteGet = { kind: 'ok'; value: unknown } | { kind: 'missing' } | { kind: 'failed' };

let remoteLive = false;

function emptyLinks(): ProfileLinks {
  return { youtube: null, telegram: null, namemc: null };
}

function emptyUser(): UserSocial {
  return {
    badges: [],
    subscription: null,
    guildTagServer: null,
    bannerUrl: null,
    bio: '',
    links: emptyLinks(),
    primeGifts: [],
    boostSlots: [],
  };
}

function hasPrime(user: UserSocial | null | undefined): boolean {
  return user?.subscription === 'prime' || user?.subscription === 'prime_creators';
}

function cleanBio(raw: unknown): string {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .slice(0, 500);
}

function safeProfileLink(kind: 'youtube' | 'telegram' | 'namemc', raw: unknown): string | null {
  const value = textOf(raw).trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    throw new Error('Ссылка указана неверно.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Ссылка должна начинаться с http или https.');
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (kind === 'youtube' && host !== 'youtube.com' && host !== 'youtu.be' && host !== 'm.youtube.com') {
    throw new Error('Для YouTube нужна ссылка youtube.com или youtu.be.');
  }
  if (kind === 'telegram' && host !== 't.me' && host !== 'telegram.me' && host !== 'telegram.org') {
    throw new Error('Для Telegram нужна ссылка t.me.');
  }
  if (kind === 'namemc' && host !== 'namemc.com') throw new Error('Для NameMC нужна ссылка namemc.com.');
  url.protocol = 'https:';
  return url.toString();
}

function cleanLinks(raw: unknown): ProfileLinks {
  const src = asRecord(raw) || {};
  return {
    youtube: safeProfileLink('youtube', src.youtube),
    telegram: safeProfileLink('telegram', src.telegram),
    namemc: safeProfileLink('namemc', src.namemc),
  };
}

function boostSlotsOf(user: UserSocial | null | undefined): BoostSlot[] {
  return (Array.isArray(user?.boostSlots) ? user!.boostSlots : [])
    .filter((slot) => slot && typeof slot.serverId === 'string' && slot.serverId)
    .slice(0, PRIME_BOOST_SLOTS)
    .map((slot) => ({ serverId: String(slot.serverId), appliedAt: Number(slot.appliedAt) || 0 }));
}

function userBoostCount(users: Record<string, UserSocial>, serverId: string): number {
  let count = 0;
  for (const user of Object.values(users)) {
    for (const slot of boostSlotsOf(user)) if (slot.serverId === serverId) count += 1;
  }
  return count;
}

function emptyServer(id: string): ServerSocial {
  return {
    id,
    name: '',
    description: '',
    avatarUrl: null,
    bannerUrl: null,
    membersTotal: 0,
    membersOnline: 0,
    ownerId: null,
    public: false,
    community: false,
    boosts: 0,
    boostCollectEnabled: true,
    boostWidgetVisible: false,
    badges: [],
    tags: [],
    tag: null,
  };
}

function socialPath(): string {
  return path.join(getLauncherDataDir(), 'social.json');
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function loadSocial(): SocialFile {
  let data: SocialFile = { users: {}, servers: {}, clearedGuildTagsV1: false };
  try {
    const raw = JSON.parse(fs.readFileSync(socialPath(), 'utf8')) as Partial<SocialFile>;
    data = {
      users: raw.users && typeof raw.users === 'object' ? raw.users : {},
      servers: raw.servers && typeof raw.servers === 'object' ? raw.servers : {},
      clearedGuildTagsV1: Boolean(raw.clearedGuildTagsV1),
    };
  } catch {
    /* файла ещё нет */
  }
  for (const [id, user] of Object.entries(data.users)) {
    data.users[id] = {
      badges: Array.isArray(user?.badges) ? user.badges.filter((item) => typeof item === 'string') : [],
      subscription: typeof user?.subscription === 'string' ? user.subscription : null,
      guildTagServer: typeof user?.guildTagServer === 'string' ? user.guildTagServer : null,
      bannerUrl: typeof user?.bannerUrl === 'string' ? user.bannerUrl : null,
      bio: cleanBio(user?.bio),
      links: {
        youtube: typeof user?.links?.youtube === 'string' ? user.links.youtube : null,
        telegram: typeof user?.links?.telegram === 'string' ? user.links.telegram : null,
        namemc: typeof user?.links?.namemc === 'string' ? user.links.namemc : null,
      },
      primeGifts: Array.isArray(user?.primeGifts) ? user.primeGifts.filter((item) => typeof item === 'string') : [],
      boostSlots: boostSlotsOf(user as UserSocial),
    };
  }
  for (const [id, server] of Object.entries(data.servers)) {
    const base = emptyServer(id);
    data.servers[id] = {
      ...base,
      ...server,
      id,
      boostCollectEnabled: server?.boostCollectEnabled !== false,
      badges: Array.isArray(server?.badges) ? server.badges.filter((item) => typeof item === 'string') : [],
      tags: Array.isArray(server?.tags) ? server.tags.filter((item) => typeof item === 'string') : [],
    };
  }
  // Один раз снимаем выбранный тег у людей. Текст, значок и цвет тега сервера остаются.
  if (!data.clearedGuildTagsV1) {
    for (const user of Object.values(data.users)) user.guildTagServer = null;
    data.clearedGuildTagsV1 = true;
    try {
      saveSocial(data);
    } catch {
      /* запись не должна ронять чтение */
    }
  }
  return data;
}

function saveSocial(data: SocialFile): void {
  fs.mkdirSync(getLauncherDataDir(), { recursive: true });
  fs.writeFileSync(socialPath(), JSON.stringify(data, null, 2));
}

function boostLevel(boosts: number): number {
  if (boosts <= 1) return 0;
  if (boosts <= 6) return 1;
  if (boosts <= 13) return 2;
  return 3;
}

function tagUnlocked(server: ServerSocial, users?: Record<string, UserSocial>): boolean {
  const boosts = server.boosts + (users ? userBoostCount(users, server.id) : 0);
  return server.boostCollectEnabled && boosts >= 1;
}

function journeyEligible(server: ServerSocial): boolean {
  return server.public && server.boostCollectEnabled && server.boosts > 0;
}

function grantedServerBadges(server: ServerSocial): string[] {
  const badges: string[] = [];
  for (const id of server.badges) {
    if (findBadge(id)?.kind !== 'server') continue;
    if (!badges.includes(id)) badges.push(id);
    if (badges.length === 1) break;
  }
  return badges;
}

function userBadgeIds(user: UserSocial): string[] {
  // Founder снят: даже если id остался в social.json, в карточку его не отдаём.
  const badges = user.badges.filter((id) => id !== 'uc_founder' && id !== 'uc_prime' && id !== 'uc_prime_creators');
  if (user.subscription) {
    const id =
      user.subscription === 'prime'
        ? 'uc_prime'
        : user.subscription === 'prime_creators' || user.subscription === 'prime-creators'
          ? 'uc_prime_creators'
          : user.subscription;
    if (!badges.includes(id)) badges.push(id);
  }
  return badges;
}

function badgeView(id: string): BadgeDef | { id: string; label: string; asset: string; kind: string } {
  return findBadge(id) || { id, label: id, asset: '', kind: 'user' };
}

function serverCard(server: ServerSocial, users?: Record<string, UserSocial>): Record<string, unknown> {
  const badges = grantedServerBadges(server).map(badgeView);
  const boosts = server.boosts + (users ? userBoostCount(users, server.id) : 0);
  return {
    id: server.id,
    name: server.name,
    description: server.description,
    avatarUrl: server.avatarUrl,
    bannerUrl: server.bannerUrl,
    membersTotal: server.membersTotal,
    membersOnline: server.membersOnline,
    ownerId: server.ownerId,
    public: server.public,
    community: server.community,
    boosts,
    boostLevel: boostLevel(boosts),
    boostCollectEnabled: server.boostCollectEnabled,
    boostWidgetVisible: server.boostWidgetVisible,
    tagUnlocked: tagUnlocked(server, users),
    tags: server.tags,
    tag: server.tag,
    badges,
    primaryBadge: badges[0] || null,
  };
}

function localSubscription(data: SocialFile, keys: string[]): string | null {
  for (const key of keys) {
    const plan = data.users[key.trim()]?.subscription;
    if (plan) return plan;
  }
  const numeric = Object.entries(data.users).filter(
    ([id, user]) => /^\d+$/.test(id) && Boolean(user.subscription),
  );
  if (numeric.length === 1) return numeric[0][1].subscription;
  return null;
}

function localUser(data: SocialFile, id: string): UserSocial | null {
  if (data.users[id]) return data.users[id];
  if (!(id.startsWith('msa:') || id.startsWith('ely:') || /^\d+$/.test(id))) return null;
  const numeric = Object.entries(data.users).filter(([key]) => /^\d+$/.test(key));
  if (numeric.length === 1) return numeric[0][1];
  return null;
}

function userCard(id: string, user: UserSocial, servers: Record<string, ServerSocial>, users?: Record<string, UserSocial>): Record<string, unknown> {
  const badges = userBadgeIds(user).map(badgeView);
  let tag: Record<string, unknown> | null = null;
  if (user.guildTagServer) {
    const server = servers[user.guildTagServer];
    if (server && tagUnlocked(server, users) && server.tag) {
      tag = {
        serverId: server.id,
        serverName: server.name,
        name: server.tag.name,
        icon: server.tag.icon,
        iconAsset: findBadge(server.tag.icon)?.asset || '',
        color: server.tag.color,
        server: serverCard(server, users),
      };
    }
  }
  return {
    id,
    badges,
    subscription: user.subscription,
    guildTag: tag,
    bannerUrl: user.bannerUrl,
    // Обложка на карточке только при подписке: без неё карточка остаётся компактной.
    hasBanner: Boolean(user.subscription),
    bio: cleanBio(user.bio),
    links: user.links || emptyLinks(),
    boostSlots: hasPrime(user)
      ? boostSlotsOf(user).map((slot) => ({ ...slot, movableAt: slot.appliedAt + BOOST_HOLD_MS }))
      : [],
    primeGiftsLeft: hasPrime(user) ? Math.max(0, PRIME_GIFT_LIMIT - (user.primeGifts || []).length) : 0,
  };
}

/** Пока сайт не отдаёт новые поля, подмешиваем локальное описание, ссылки и бусты. */
function overlayLocalUser(card: unknown): unknown {
  const row = asRecord(card);
  if (!row || row.bio !== undefined) return card;
  const data = loadSocial();
  const local = localUser(data, textOf(row.id));
  if (!local) return card;
  return {
    ...row,
    bio: cleanBio(local.bio),
    links: local.links || emptyLinks(),
    boostSlots: hasPrime(local) ? boostSlotsOf(local).map((slot) => ({ ...slot, movableAt: slot.appliedAt + BOOST_HOLD_MS })) : [],
    primeGiftsLeft: hasPrime(local) ? Math.max(0, PRIME_GIFT_LIMIT - (local.primeGifts || []).length) : 0,
  };
}

function overlayLocalSnapshot(remote: unknown): unknown {
  const snap = asRecord(remote);
  if (!snap || !Array.isArray(snap.users)) return remote;
  return {
    ...snap,
    users: snap.users.map((user) => overlayLocalUser(user)),
  };
}

/** Официальный чат проекта остаётся публичным сообществом с тегом UCLIENT. */
function decorateOfficial(entry: ServerSocial): void {
  if (entry.id !== 'project-official' && entry.name !== 'Чат проекта') return;
  entry.public = true;
  entry.community = true;
  // Значок официального чата выдаёт админ, автоматически его не навешиваем.
  entry.badges = grantedServerBadges(entry);
  if (!entry.tag) entry.tag = { name: 'UCLIENT', icon: 'tag_1', color: '#ff3232' };
  if (entry.boosts === 0) entry.boosts = 1;
}

function missingEndpoints(): string[] {
  return [
    'GET /api/messenger/social/catalog',
    'GET /api/messenger/users/{id}/social',
    'PATCH /api/messenger/me/guild-tag',
    'PATCH /api/messenger/me/banner',
    'GET /api/messenger/conversations/{id}/social',
    'PATCH /api/messenger/conversations/{id}/social',
    'PATCH /api/messenger/conversations/{id}/tag',
    'POST /api/messenger/conversations/{id}/boosts',
    'GET /api/messenger/discover',
    'POST /api/messenger/admin/users/{id}/badges',
    'POST /api/messenger/admin/users/{id}/subscription',
    'POST /api/messenger/admin/conversations/{id}/badges',
    'POST /api/messenger/admin/conversations/{id}/boosts',
  ];
}

async function messengerFetch(method: string, route: string, body?: unknown): Promise<{ status: number; data: unknown } | null> {
  const token = getMessengerSessionToken();
  if (!token) return null;
  const headers: Record<string, string> = {
    'User-Agent': 'Undefined-Client',
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
  };
  let payload: string | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  try {
    const res = await fetch(`${getApiBase().replace(/\/$/, '')}/api/messenger${route}`, {
      method,
      headers,
      body: payload,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  } catch {
    return null;
  }
}

async function getRemote(route: string): Promise<RemoteGet> {
  const res = await messengerFetch('GET', route);
  if (!res) return { kind: 'failed' };
  if (res.status === 404 || res.status === 405) return { kind: 'missing' };
  if (res.status < 200 || res.status >= 300 || res.data == null) return { kind: 'failed' };
  return { kind: 'ok', value: res.data };
}

async function tryGet(route: string): Promise<unknown | null> {
  const remote = await getRemote(route);
  return remote.kind === 'ok' ? remote.value : null;
}

async function trySend(method: string, route: string, body: unknown): Promise<unknown | null> {
  const res = await messengerFetch(method, route, body);
  if (!res || res.status === 404 || res.status === 405 || res.status < 200 || res.status >= 300) return null;
  return res.data;
}

/** Отправка с текстом ошибки сайта: для обложки нельзя молча глотать 403. */
async function sendRemote(method: string, route: string, body: unknown): Promise<unknown> {
  const token = getMessengerSessionToken();
  if (!token) throw new Error('Нет сессии мессенджера.');
  const res = await messengerFetch(method, route, body);
  if (!res) throw new Error('Сайт недоступен.');
  if (res.status === 404 || res.status === 405) throw new Error('missing');
  if (res.status < 200 || res.status >= 300) {
    const payload = asRecord(res.data);
    const message = textOf(payload?.error) || textOf(payload?.message) || 'Не удалось сохранить обложку.';
    throw new Error(message);
  }
  return res.data;
}

async function isAdmin(): Promise<boolean> {
  if (process.env.UCLIENT_SOCIAL_ADMIN === '1') return true;
  const me = asRecord(await tryGet('/me'));
  if (me) {
    const user = asRecord(me.user);
    const role = textOf(user?.site_role) || textOf(me.site_role) || textOf(user?.siteRole);
    if (role === 'owner' || role === 'admin') return true;
    if (user?.admin === true || me.admin === true) return true;
  }
  // Пока сайт не отдаёт social API, локальная админка профиля остаётся рабочей.
  return (await tryGet('/social/snapshot')) == null;
}

function requireAdmin(admin: boolean): void {
  if (!admin) throw new Error('Недостаточно прав администратора платформы.');
}

async function currentSiteUserId(): Promise<string | null> {
  const me = asRecord(await tryGet('/me'));
  if (!me) return null;
  const user = asRecord(me.user);
  const id = textOf(user?.id) || textOf(me.id);
  return id.trim() || null;
}

async function snapshot(): Promise<unknown> {
  const remote = await getRemote('/social/snapshot');
  if (remote.kind === 'ok') {
    remoteLive = true;
    return overlayLocalSnapshot(remote.value);
  }
  if (remoteLive) throw new Error('Социальный снимок сайта временно недоступен.');
  const data = loadSocial();
  for (const server of Object.values(data.servers)) decorateOfficial(server);
  return {
    users: Object.entries(data.users).map(([id, user]) => userCard(id, user, data.servers, data.users)),
    servers: Object.values(data.servers).map((server) => serverCard(server, data.users)),
    admin: await isAdmin(),
    missingEndpoints: missingEndpoints(),
    backend: 'local-fallback',
  };
}

async function userView(id: string): Promise<unknown> {
  if (!id) throw new Error('Не указан пользователь.');
  const remote = await getRemote(`/users/${encodeURIComponent(id)}/social`);
  if (remote.kind === 'ok') {
    remoteLive = true;
    return overlayLocalUser(remote.value);
  }
  if (remoteLive && remote.kind === 'failed') throw new Error('Социальная карточка сайта временно недоступна.');
  if (remoteLive && remote.kind === 'missing') throw new Error('Пользователь не найден в социальном слое сайта.');
  const data = loadSocial();
  // Сайт оперирует UUID, а старый social.json мог оставить карточку под числовым id.
  return userCard(id, localUser(data, id) || emptyUser(), data.servers, data.users);
}

async function serverView(id: string): Promise<unknown> {
  if (!id) throw new Error('Не указан сервер.');
  const remote = await getRemote(`/conversations/${encodeURIComponent(id)}/social`);
  if (remote.kind === 'ok') {
    remoteLive = true;
    return remote.value;
  }
  if (remoteLive) throw new Error('Социальная карточка сервера временно недоступна.');
  const data = loadSocial();
  const server = data.servers[id] || emptyServer(id);
  decorateOfficial(server);
  return serverCard(server, data.users);
}

async function discover(): Promise<unknown> {
  const remote = await getRemote('/discover');
  if (remote.kind === 'ok') {
    remoteLive = true;
    return remote.value;
  }
  if (remoteLive) throw new Error('Каталог Путешествия временно недоступен.');
  const data = loadSocial();
  return {
    servers: Object.values(data.servers)
      .filter((server) => server.public && server.boostCollectEnabled && server.boosts + userBoostCount(data.users, server.id) > 0)
      .map((server) => serverCard(server, data.users)),
    backend: 'local-fallback',
    missingEndpoints: missingEndpoints(),
  };
}

function syncServers(payload: unknown): { ok: true; count: number } {
  const data = loadSocial();
  const rows = Array.isArray(asRecord(payload)?.servers) ? (asRecord(payload)!.servers as unknown[]) : [];
  for (const row of rows) {
    const item = asRecord(row);
    if (!item) continue;
    const id = typeof item.id === 'number' ? String(item.id) : textOf(item.id);
    if (!id) continue;
    const entry = data.servers[id] || emptyServer(id);
    if (typeof item.name === 'string') entry.name = item.name;
    if (typeof item.description === 'string') entry.description = item.description;
    const avatar = textOf(item.avatarUrl) || textOf(item.avatar_url);
    if (avatar) entry.avatarUrl = avatar;
    const banner = textOf(item.bannerUrl) || textOf(item.banner_url);
    if (banner) entry.bannerUrl = banner;
    const total = item.membersTotal ?? item.members_total;
    if (typeof total === 'number') entry.membersTotal = total;
    const online = item.membersOnline ?? item.members_online;
    if (typeof online === 'number') entry.membersOnline = online;
    const owner = textOf(item.ownerId) || textOf(item.owner_id);
    if (owner) entry.ownerId = owner;
    decorateOfficial(entry);
    data.servers[id] = entry;
  }
  saveSocial(data);
  return { ok: true, count: Object.keys(data.servers).length };
}

async function setGuildTag(userId: string, serverId: string): Promise<unknown> {
  if (!userId) throw new Error('Не указан пользователь.');
  try {
    const remote = await sendRemote('PATCH', '/me/guild-tag', { serverId });
    remoteLive = true;
    return remote;
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'missing') throw error;
  }
  const data = loadSocial();
  if (serverId) {
    const server = data.servers[serverId];
    if (!server) throw new Error('Сервер не найден в социальном каталоге.');
    if (!tagUnlocked(server, data.users)) throw new Error('Тег сервера сейчас недоступен.');
    if (!server.tag) throw new Error('У сервера ещё не настроен тег.');
  }
  const user = data.users[userId] || emptyUser();
  user.guildTagServer = serverId || null;
  data.users[userId] = user;
  saveSocial(data);
  return userView(userId);
}

async function setUserBanner(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const requested = textOf(body.userId).trim();
  // Обложку можно менять только себе: чужой userId из UI отбрасываем.
  const userId = (await currentSiteUserId()) || requested;
  if (!userId) throw new Error('Не указан пользователь.');
  const dataUrl = textOf(body.dataUrl).trim();
  if (dataUrl) {
    if (!/^data:image\/(jpeg|jpg|png|webp|gif)/.test(dataUrl)) throw new Error('Обложка должна быть изображением.');
    if (dataUrl.length > 1_800_000) throw new Error('Файл обложки слишком большой.');
  }
  try {
    const remote = await sendRemote('PATCH', '/me/banner', { dataUrl });
    remoteLive = true;
    return remote;
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'missing') throw error;
  }
  const data = loadSocial();
  // Подписка с сайта уже могла быть в UI, а локальный файл всё ещё держит ключ «1».
  const localSub = localSubscription(data, [userId, requested]);
  if (!localSub) throw new Error('Обложка карточки доступна с подпиской.');
  const user = data.users[userId] || emptyUser();
  user.subscription = localSub;
  user.bannerUrl = dataUrl || null;
  data.users[userId] = user;
  saveSocial(data);
  return userCard(userId, user, data.servers, data.users);
}

async function setVisibility(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const id = textOf(body.id);
  if (!id) throw new Error('Не указан сервер.');
  await trySend('PATCH', `/conversations/${encodeURIComponent(id)}/social`, body);
  const data = loadSocial();
  const server = data.servers[id] || emptyServer(id);
  if (typeof body.public === 'boolean') {
    server.public = body.public;
    if (!body.public) server.community = false;
  }
  if (typeof body.community === 'boolean') server.community = body.community && server.public;
  if (typeof body.description === 'string') server.description = body.description;
  if (Array.isArray(body.tags)) server.tags = body.tags.filter((item): item is string => typeof item === 'string');
  if (typeof body.boostCollectEnabled === 'boolean') server.boostCollectEnabled = body.boostCollectEnabled;
  if (typeof body.boostWidgetVisible === 'boolean') server.boostWidgetVisible = body.boostWidgetVisible;
  data.servers[id] = server;
  saveSocial(data);
  return serverView(id);
}

async function setServerTag(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const id = textOf(body.id);
  if (!id) throw new Error('Не указан сервер.');
  await trySend('PATCH', `/conversations/${encodeURIComponent(id)}/tag`, body);
  const data = loadSocial();
  const server = data.servers[id] || emptyServer(id);
  if (!server.boostCollectEnabled) throw new Error('Сбор бустов на этом сервере выключен.');
  if (!tagUnlocked(server, data.users)) throw new Error('Настройка тега открывается после буста сервера.');
  const name = textOf(body.name).trim();
  if (!name || [...name].length > 8) throw new Error('Короткое имя тега: от 1 до 8 символов.');
  const icon = textOf(body.icon) || 'tag_1';
  if (findBadge(icon)?.kind !== 'tag') throw new Error('Неизвестный значок тега.');
  server.tag = { name, icon, color: textOf(body.color) || '#ff3232' };
  data.servers[id] = server;
  saveSocial(data);
  return serverView(id);
}

async function adminGrantBadge(payload: unknown): Promise<unknown> {
  requireAdmin(await isAdmin());
  const body = asRecord(payload) || {};
  const userId = textOf(body.userId);
  const badge = textOf(body.badge);
  if (!userId || !badge) throw new Error('Нужны userId и badge.');
  if (findBadge(badge)?.kind !== 'user') throw new Error('Этот бейдж нельзя выдать пользователю.');
  await trySend('POST', `/admin/users/${encodeURIComponent(userId)}/badges`, { badge });
  const data = loadSocial();
  const user = data.users[userId] || emptyUser();
  if (!user.badges.includes(badge)) user.badges.push(badge);
  data.users[userId] = user;
  saveSocial(data);
  return userView(userId);
}

async function adminRevokeBadge(payload: unknown): Promise<unknown> {
  requireAdmin(await isAdmin());
  const body = asRecord(payload) || {};
  const userId = textOf(body.userId);
  const badge = textOf(body.badge);
  const data = loadSocial();
  if (data.users[userId]) data.users[userId].badges = data.users[userId].badges.filter((item) => item !== badge);
  saveSocial(data);
  return userView(userId);
}

async function adminSubscription(payload: unknown): Promise<unknown> {
  requireAdmin(await isAdmin());
  const body = asRecord(payload) || {};
  const userId = textOf(body.userId);
  const plan = typeof body.plan === 'string' ? body.plan : null;
  if (!userId) throw new Error('Не указан пользователь.');
  await trySend('POST', `/admin/users/${encodeURIComponent(userId)}/subscription`, { plan });
  const data = loadSocial();
  const user = data.users[userId] || emptyUser();
  user.subscription = plan || null;
  data.users[userId] = user;
  saveSocial(data);
  return userView(userId);
}

async function setProfile(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const userId = (await currentSiteUserId()) || textOf(body.userId).trim();
  if (!userId) throw new Error('Не указан пользователь.');
  const patch: Record<string, unknown> = {};
  if (body.bio !== undefined) patch.bio = cleanBio(body.bio);
  if (body.links !== undefined) patch.links = cleanLinks(body.links);
  try {
    const remote = await sendRemote('PATCH', '/me/profile', patch);
    remoteLive = true;
    return remote;
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'missing') throw error;
  }
  const data = loadSocial();
  const user = data.users[userId] || emptyUser();
  if (patch.bio !== undefined) user.bio = String(patch.bio);
  if (patch.links !== undefined) user.links = patch.links as ProfileLinks;
  data.users[userId] = user;
  saveSocial(data);
  return userCard(userId, user, data.servers, data.users);
}

async function giftPrime(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const fromId = (await currentSiteUserId()) || textOf(body.fromId).trim();
  const toId = textOf(body.userId).trim();
  if (!fromId || !toId) throw new Error('Нужны отправитель и получатель.');
  if (fromId === toId) throw new Error('Нельзя подарить Prime самому себе.');
  try {
    const remote = await sendRemote('POST', '/me/prime-gift', { userId: toId });
    remoteLive = true;
    return remote;
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'missing') throw error;
  }
  const data = loadSocial();
  const giver = data.users[fromId] || emptyUser();
  const receiver = data.users[toId] || emptyUser();
  if (!hasPrime(giver)) throw new Error('Подарок Prime доступен только с подпиской.');
  if ((giver.primeGifts || []).length >= PRIME_GIFT_LIMIT) throw new Error('Уже подарено 10 подписок Prime.');
  if ((giver.primeGifts || []).includes(toId)) throw new Error('Этому другу Prime уже подарен.');
  if (hasPrime(receiver)) throw new Error('У этого друга уже есть Prime.');
  receiver.subscription = 'prime';
  giver.primeGifts = [...(giver.primeGifts || []), toId];
  data.users[fromId] = giver;
  data.users[toId] = receiver;
  saveSocial(data);
  return {
    giver: userCard(fromId, giver, data.servers, data.users),
    receiver: userCard(toId, receiver, data.servers, data.users),
    giftsLeft: PRIME_GIFT_LIMIT - giver.primeGifts.length,
  };
}

async function applyBoost(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const userId = (await currentSiteUserId()) || textOf(body.userId).trim();
  const serverId = textOf(body.serverId).trim();
  if (!userId || !serverId) throw new Error('Нужны пользователь и сервер.');
  try {
    const remote = await sendRemote('POST', '/me/boosts', { serverId });
    remoteLive = true;
    return remote;
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'missing') throw error;
  }
  const data = loadSocial();
  const user = data.users[userId] || emptyUser();
  if (!hasPrime(user)) throw new Error('Бусты доступны с подпиской Prime.');
  const server = data.servers[serverId];
  if (!server) throw new Error('Сервер не найден в социальном каталоге.');
  if (!server.boostCollectEnabled) throw new Error('Сбор бустов на этом сервере выключен.');
  const slots = boostSlotsOf(user);
  if (slots.length >= PRIME_BOOST_SLOTS) throw new Error('Оба буста уже отданы.');
  slots.push({ serverId, appliedAt: Date.now() });
  user.boostSlots = slots;
  data.users[userId] = user;
  saveSocial(data);
  return { user: userCard(userId, user, data.servers, data.users), server: serverCard(server, data.users) };
}

async function releaseBoost(payload: unknown): Promise<unknown> {
  const body = asRecord(payload) || {};
  const userId = (await currentSiteUserId()) || textOf(body.userId).trim();
  const serverId = textOf(body.serverId).trim();
  const appliedAt = Number(body.appliedAt) || 0;
  if (!userId) throw new Error('Не указан пользователь.');
  try {
    const remote = await sendRemote('POST', '/me/boosts/release', { serverId, appliedAt });
    remoteLive = true;
    return remote;
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'missing') throw error;
  }
  const data = loadSocial();
  const user = data.users[userId] || emptyUser();
  const slots = boostSlotsOf(user);
  const index = slots.findIndex((slot) => slot.serverId === serverId && (!appliedAt || slot.appliedAt === appliedAt));
  if (index < 0) throw new Error('Этот буст не найден.');
  if (Date.now() < slots[index].appliedAt + BOOST_HOLD_MS) throw new Error('Буст можно забрать через месяц после передачи.');
  slots.splice(index, 1);
  user.boostSlots = slots;
  data.users[userId] = user;
  saveSocial(data);
  const server = data.servers[serverId];
  return { user: userCard(userId, user, data.servers, data.users), server: server ? serverCard(server, data.users) : null };
}

async function adminBoosts(payload: unknown): Promise<unknown> {
  requireAdmin(await isAdmin());
  const body = asRecord(payload) || {};
  const id = textOf(body.id);
  const boosts = typeof body.boosts === 'number' ? Math.max(0, Math.floor(body.boosts)) : 0;
  if (!id) throw new Error('Не указан сервер.');
  await trySend('POST', `/admin/conversations/${encodeURIComponent(id)}/boosts`, { boosts });
  const data = loadSocial();
  const server = data.servers[id] || emptyServer(id);
  server.boosts = boosts;
  data.servers[id] = server;
  saveSocial(data);
  return serverView(id);
}

async function adminServerBadge(payload: unknown): Promise<unknown> {
  requireAdmin(await isAdmin());
  const body = asRecord(payload) || {};
  const id = textOf(body.id);
  const badge = textOf(body.badge);
  const grant = body.grant !== false;
  if (!id || !badge) throw new Error('Нужны id сервера и badge.');
  if (findBadge(badge)?.kind !== 'server') throw new Error('Этот значок нельзя выдать серверу.');
  await trySend('POST', `/admin/conversations/${encodeURIComponent(id)}/badges`, { badge, grant });
  const data = loadSocial();
  const server = data.servers[id] || emptyServer(id);
  if (grant) server.badges = [badge];
  else {
    server.badges = server.badges.filter((item) => item !== badge);
    server.badges = grantedServerBadges(server);
  }
  data.servers[id] = server;
  saveSocial(data);
  return serverView(id);
}

/** Эмоции формата emote.json, которые уже лежат у пользователя. */
export function listUserEmotes(): Array<Record<string, unknown>> {
  const dirs = [path.join(getLauncherDataDir(), 'emotes')];
  const appdata = process.env.APPDATA;
  if (appdata) {
    dirs.push(path.join(appdata, '.minecraft', 'emotes'));
    dirs.push(path.join(appdata, '.minecraft', 'config', 'emotecraft'));
    dirs.push(path.join(appdata, 'emotecraft'));
  }
  const out: Array<Record<string, unknown>> = [];
  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (out.length >= 40) break;
      if (!name.toLowerCase().endsWith('.json')) continue;
      const file = path.join(dir, name);
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size > 256_000) continue;
        const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
        const emote = asRecord(doc.emote);
        const moves = emote?.moves;
        if (!Array.isArray(moves) || moves.length === 0) continue;
        out.push({
          id: `user-${out.length}`,
          name: typeof doc.name === 'string' ? doc.name : 'Emote',
          author: typeof doc.author === 'string' ? doc.author : '',
          document: doc,
        });
      } catch {
        /* битый файл пропускаем */
      }
    }
  }
  return out;
}

export function registerSocialIpc(): void {
  ipcMain.handle('social:catalog', () => ({
    badges: BADGES,
    missingEndpoints: missingEndpoints(),
    backend: 'local-fallback',
  }));
  ipcMain.handle('social:snapshot', () => snapshot());
  ipcMain.handle('social:user', (_event, id: unknown) => userView(textOf(id)));
  ipcMain.handle('social:server', (_event, id: unknown) => serverView(textOf(id)));
  ipcMain.handle('social:discover', () => discover());
  ipcMain.handle('social:sync-servers', (_event, payload: unknown) => syncServers(payload));
  ipcMain.handle('social:set-guild-tag', (_event, userId: unknown, serverId: unknown) =>
    setGuildTag(textOf(userId), textOf(serverId)),
  );
  ipcMain.handle('social:set-visibility', (_event, payload: unknown) => setVisibility(payload));
  ipcMain.handle('social:set-server-tag', (_event, payload: unknown) => setServerTag(payload));
  ipcMain.handle('social:set-user-banner', (_event, payload: unknown) => setUserBanner(payload));
  ipcMain.handle('social:set-profile', (_event, payload: unknown) => setProfile(payload));
  ipcMain.handle('social:gift-prime', (_event, payload: unknown) => giftPrime(payload));
  ipcMain.handle('social:apply-boost', (_event, payload: unknown) => applyBoost(payload));
  ipcMain.handle('social:release-boost', (_event, payload: unknown) => releaseBoost(payload));
  ipcMain.handle('social:admin-grant-badge', (_event, payload: unknown) => adminGrantBadge(payload));
  ipcMain.handle('social:admin-revoke-badge', (_event, payload: unknown) => adminRevokeBadge(payload));
  ipcMain.handle('social:admin-subscription', (_event, payload: unknown) => adminSubscription(payload));
  ipcMain.handle('social:admin-boosts', (_event, payload: unknown) => adminBoosts(payload));
  ipcMain.handle('social:admin-server-badge', (_event, payload: unknown) => adminServerBadge(payload));
  ipcMain.handle('social:admin-status', async () => ({ admin: await isAdmin() }));
  // Нативное окно социального слоя есть только в GPUI. Веб-чаты Electron его не открывают.
  ipcMain.handle('social:native-open', () => ({ ok: true }));
  ipcMain.handle('social:native-close', () => ({ ok: true }));
  ipcMain.handle('launcher:emotes:list', () => listUserEmotes());
}
