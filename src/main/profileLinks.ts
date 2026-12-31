// Загрузка публичных страниц ссылок профиля: только YouTube, Telegram и NameMC.
import { BrowserWindow, ipcMain, net } from 'electron';

const PAGE_LIMIT = 1_500_000;
const IMAGE_LIMIT = 800_000;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let pageQueue: Promise<unknown> = Promise.resolve();

function allowedPage(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    const ok = host === 'youtube.com' || host === 'youtu.be' || host === 'm.youtube.com'
      || host === 't.me' || host === 'telegram.me'
      || host === 'namemc.com';
    return ok ? url : null;
  } catch {
    return null;
  }
}

function allowedImage(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    const ok = host.endsWith('ytimg.com') || host.endsWith('googleusercontent.com') || host.endsWith('ggpht.com')
      || host.endsWith('telegram.org') || host.endsWith('telesco.pe') || host.endsWith('t.me')
      || host.endsWith('namemc.com') || host.endsWith('minecraft.net') || host.endsWith('mojang.com')
      || host === 'mc-heads.net' || host.endsWith('minotar.net');
    return ok ? url : null;
  } catch {
    return null;
  }
}

function challenged(html: string): boolean {
  return /Just a moment|cf-browser-verification|challenge-platform/i.test(html);
}

async function fetchText(url: string): Promise<{ url: string; html: string } | null> {
  try {
    const res = await net.fetch(url, {
      headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (!html || html.length > PAGE_LIMIT || challenged(html)) return null;
    return { url: res.url || url, html };
  } catch {
    return null;
  }
}

async function fetchHtmlWindow(url: string): Promise<{ url: string; html: string } | null> {
  const win = new BrowserWindow({
    show: false,
    width: 1100,
    height: 800,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  try {
    await win.loadURL(url, { userAgent: BROWSER_UA });
    const started = Date.now();
    let html = '';
    while (Date.now() - started < 12000) {
      html = String(await win.webContents.executeJavaScript('document.documentElement.outerHTML') || '');
      if (html && !challenged(html) && win.getTitle() !== 'Just a moment...') break;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (!html || challenged(html) || html.length > PAGE_LIMIT) return null;
    return { url: win.webContents.getURL() || url, html };
  } catch {
    return null;
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

function enqueuePage<T>(job: () => Promise<T>): Promise<T> {
  const run = pageQueue.then(job, job);
  pageQueue = run.then(() => undefined, () => undefined);
  return run;
}

export function registerProfileLinkIpc(): void {
  ipcMain.handle('profile:link-page', async (_event, raw: unknown) => {
    const url = allowedPage(String(raw || ''));
    if (!url) return null;
    const direct = await fetchText(url.toString());
    if (direct) return direct;
    // NameMC закрыт Cloudflare, обычный fetch отдаёт заглушку.
    return enqueuePage(() => fetchHtmlWindow(url.toString()));
  });

  ipcMain.handle('profile:link-image', async (_event, raw: unknown) => {
    const url = allowedImage(String(raw || ''));
    if (!url) return null;
    try {
      const res = await net.fetch(url.toString(), { headers: { 'user-agent': BROWSER_UA } });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > IMAGE_LIMIT) return null;
      const type = res.headers.get('content-type') || 'image/jpeg';
      if (!type.startsWith('image/')) return null;
      return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  });
}
