// Локальный ответ сайту: Electron сейчас запущен и можно ли отдать ему ссылку.
// Слушаем только петлю, без токенов и без данных аккаунта.

import * as http from 'http';
import type { BrowserWindow } from 'electron';

export const ELECTRON_PRESENCE_PORT = 17831;

const ALLOWED_ORIGINS = new Set([
  'https://uprojects.site',
  'https://www.uprojects.site',
  'https://eu.uprojects.site',
]);

let lastFocusAt = 0;
let server: http.Server | null = null;

export function noteClientFocus(): void {
  lastFocusAt = Date.now();
}

function corsOrigin(origin: string | undefined): string {
  if (origin && ALLOWED_ORIGINS.has(origin)) return origin;
  return 'https://uprojects.site';
}

function writeCors(res: http.ServerResponse, origin: string | undefined): void {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin(origin));
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Access-Control-Request-Private-Network');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
}

export function startClientPresence(getWindow: () => BrowserWindow | null): void {
  if (server) return;
  server = http.createServer((req, res) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    writeCors(res, origin);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const pathName = (req.url || '').split('?')[0];
    if (req.method !== 'GET' || pathName !== '/presence') {
      res.writeHead(404);
      res.end();
      return;
    }
    const win = getWindow();
    const focused = Boolean(win && !win.isDestroyed() && win.isFocused());
    if (focused) lastFocusAt = Date.now();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      client: 'electron',
      scheme: 'uclient',
      focused,
      focusedAt: lastFocusAt,
    }));
  });
  server.on('error', () => {
    server = null;
  });
  server.listen(ELECTRON_PRESENCE_PORT, '127.0.0.1');
}
