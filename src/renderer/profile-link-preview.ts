// Карточки ссылок профиля: данные приходят с сервера, клиент только показывает ответ.

export type ProfileLinkPreview = {
  kind: 'youtube' | 'telegram' | 'namemc';
  href: string;
  title: string;
  subtitle: string;
  avatar: string;
};

type LinkApi = {
  profileLinkPreview?: (kind: ProfileLinkPreview['kind'], url: string) => Promise<ProfileLinkPreview | null>;
};

function fallbackPreview(kind: ProfileLinkPreview['kind'], href: string): ProfileLinkPreview {
  const nick = kind === 'telegram'
    ? ((href.match(/(?:t\.me|telegram\.me)\/([A-Za-z0-9_]+)/i) || [])[1] || '')
    : kind === 'namemc'
      ? ((href.match(/namemc\.com\/(?:profile\/)?([^/?#]+)/i) || [])[1] || '').replace(/\.\d+$/, '')
      : '';
  return {
    kind,
    href,
    title: kind === 'youtube' ? 'YouTube' : kind === 'telegram' ? (nick ? `@${nick}` : 'Telegram') : (nick || 'NameMC'),
    subtitle: kind === 'youtube' ? 'Канал YouTube' : kind === 'telegram' ? 'Telegram' : 'NameMC',
    avatar: '',
  };
}

export async function loadProfileLinkPreview(
  api: LinkApi,
  kind: ProfileLinkPreview['kind'],
  href: string,
): Promise<ProfileLinkPreview> {
  const fallback = fallbackPreview(kind, href);
  if (!api.profileLinkPreview) return fallback;
  try {
    const preview = await api.profileLinkPreview(kind, href);
    if (!preview?.title) return fallback;
    return {
      kind,
      href: preview.href || href,
      title: preview.title,
      subtitle: preview.subtitle || fallback.subtitle,
      avatar: preview.avatar || '',
    };
  } catch {
    return fallback;
  }
}
