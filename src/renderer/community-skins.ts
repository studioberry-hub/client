// Сетка скинов сообщества: своя база описаний и MineSkin.
export interface CommunitySkin {
  name: string;
  profile: string;
  texture: string;
}

export interface CommunityPage {
  ok?: boolean;
  code?: string;
  items?: CommunitySkin[];
  next?: string | null;
}

export interface CommunityHost {
  t: (key: string, params?: Record<string, unknown>) => string;
  escapeHtml: (value: string) => string;
  isOffline: () => boolean;
  search: (query: string, cursor: string) => Promise<CommunityPage | null | undefined> | undefined;
  fetchImage: (url: string) => Promise<string | null | undefined> | undefined;
  renderPreview: (canvas: HTMLCanvasElement, dataUrl: string) => void;
  addSkin: (name: string, dataUrl: string) => Promise<void>;
}

const PLUS_SVG = '<svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M6 1C6 0.447716 6.44772 0 7 0C7.55228 0 8 0.447715 8 1V13C8 13.5523 7.55228 14 7 14C6.44772 14 6 13.5523 6 13V1Z" fill="currentColor"/><path d="M1 8C0.447716 8 0 7.55228 0 7C0 6.44772 0.447715 6 1 6H13C13.5523 6 14 6.44772 14 7C14 7.55228 13.5523 8 13 8H1Z" fill="currentColor"/></svg>';

let host: CommunityHost | null = null;
let query = '';
let nextCursor: string | null = '';
let loading = false;
let bound = false;
let generation = 0;
let sentinelObserver: IntersectionObserver | null = null;
const seen = new Set<string>();

function grid(): HTMLElement | null {
  return document.getElementById('skin-community-grid');
}

function status(text: string, isError = false): void {
  const node = document.getElementById('skin-community-status');
  if (!node) return;
  node.textContent = text;
  node.classList.toggle('is-error', isError && Boolean(text));
  node.hidden = !text;
}

async function paintCard(card: HTMLElement, item: CommunitySkin): Promise<void> {
  const canvas = card.querySelector('canvas');
  if (!canvas || !host?.fetchImage || !item.texture) return;
  const b64 = await host.fetchImage(item.texture);
  if (!b64 || !card.isConnected) return;
  card.dataset.dataUrl = `data:image/png;base64,${b64}`;
  host.renderPreview(canvas, card.dataset.dataUrl);
}

function appendItems(items: CommunitySkin[]): void {
  const root = grid();
  if (!root || !host) return;
  const api = host;
  const html = items.map((item) => {
    const key = item.texture || item.profile;
    if (!key || seen.has(key)) return '';
    seen.add(key);
    return `<article class="skin-community-card" data-texture="${api.escapeHtml(item.texture)}" data-profile="${api.escapeHtml(item.profile)}" data-name="${api.escapeHtml(item.name)}" title="${api.escapeHtml(item.name)}">
      <button type="button" class="skin-community-add" data-community-add title="${api.escapeHtml(api.t('skins.communityAdd'))}" aria-label="${api.escapeHtml(api.t('skins.communityAdd'))}">${PLUS_SVG}</button>
      <canvas width="160" height="160"></canvas>
    </article>`;
  }).join('');
  root.insertAdjacentHTML('beforeend', html);
  root.querySelectorAll<HTMLElement>('.skin-community-card').forEach((card) => {
    if (card.dataset.painted) return;
    card.dataset.painted = '1';
    void paintCard(card, {
      name: card.dataset.name || '',
      profile: card.dataset.profile || '',
      texture: card.dataset.texture || '',
    });
  });
}

function bindSentinel(): void {
  sentinelObserver?.disconnect();
  sentinelObserver = null;
  const root = grid();
  if (!root) return;
  root.querySelector('.skin-community-sentinel')?.remove();
  if (nextCursor == null) return;
  root.insertAdjacentHTML('beforeend', '<div class="skin-community-sentinel" aria-hidden="true"></div>');
  const sentinel = root.querySelector('.skin-community-sentinel');
  if (!sentinel) return;
  sentinelObserver = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting) || loading || nextCursor == null) return;
    void loadPage(false);
  }, { root, rootMargin: '280px 0px', threshold: 0 });
  sentinelObserver.observe(sentinel);
}

async function loadPage(reset: boolean): Promise<void> {
  if (!host) return;
  if (host.isOffline()) {
    status(host.t('skins.offlineLocked'), true);
    return;
  }
  if (!reset && (loading || nextCursor == null)) return;
  if (reset) generation += 1;
  const gen = generation;
  const pageNo = reset ? '' : (nextCursor || '');
  loading = true;
  if (reset) {
    seen.clear();
    nextCursor = '';
    sentinelObserver?.disconnect();
    const root = grid();
    if (root) root.innerHTML = '';
    status(host.t('common.loading'));
  }
  try {
    const page = await host.search(query, pageNo);
    if (gen !== generation) return;
    if (!page || page.ok === false || page.code === 'network') {
      status(host.t('skins.communityError'), true);
      nextCursor = null;
      return;
    }
    const items = Array.isArray(page.items) ? page.items : [];
    appendItems(items);
    nextCursor = typeof page.next === 'string' && page.next ? page.next : null;
    if (!grid()?.querySelector('.skin-community-card')) status(host.t('skins.communityEmpty'), true);
    else status('');
  } catch {
    if (gen !== generation) return;
    if (reset) {
      const root = grid();
      if (root) root.innerHTML = '';
    }
    status(host.t('skins.communityError'), true);
    nextCursor = null;
  } finally {
    if (gen === generation) {
      loading = false;
      bindSentinel();
    }
  }
}

export function mountCommunitySkins(api: CommunityHost): void {
  host = api;
  if (bound) return;
  bound = true;
  document.getElementById('skin-community-refresh')?.addEventListener('click', () => {
    void loadPage(true);
  });
  document.getElementById('skin-community-search')?.addEventListener('input', (event) => {
    query = String((event.target as HTMLInputElement).value || '').trim();
    window.clearTimeout((mountCommunitySkins as { timer?: number }).timer);
    (mountCommunitySkins as { timer?: number }).timer = window.setTimeout(() => {
      void loadPage(true);
    }, 320);
  });
  document.getElementById('skin-community-grid')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-community-add]');
    if (!button || !host) return;
    event.preventDefault();
    event.stopPropagation();
    const card = button.closest<HTMLElement>('.skin-community-card');
    const dataUrl = card?.dataset.dataUrl;
    const name = card?.dataset.name || 'skin';
    if (!dataUrl) return;
    button.setAttribute('disabled', 'true');
    void host.addSkin(name, dataUrl).finally(() => button.removeAttribute('disabled'));
  });
  document.querySelectorAll<HTMLElement>('[data-skin-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const id = tab.getAttribute('data-skin-tab');
      document.querySelectorAll<HTMLElement>('[data-skin-tab]').forEach((node) => {
        node.classList.toggle('is-active', node === tab);
        node.setAttribute('aria-selected', node === tab ? 'true' : 'false');
      });
      document.querySelectorAll<HTMLElement>('[data-skin-panel]').forEach((panel) => {
        panel.classList.toggle('hidden', panel.getAttribute('data-skin-panel') !== id);
      });
      if (id === 'community' && !grid()?.childElementCount && !loading) void loadPage(true);
    });
  });
}

export function refreshCommunitySkins(): void {
  const panel = document.querySelector<HTMLElement>('[data-skin-panel="community"]');
  if (!panel || panel.classList.contains('hidden')) return;
  void loadPage(true);
}
