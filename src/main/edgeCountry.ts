// Маршрут API: Россия идёт на московский origin, Европа — на eu.uprojects.site.
//
// Публичный DNS uprojects.site и www.uprojects.site смотрит на Германию.
// Имя хоста оставляем: сертификат Москвы выписан на uprojects.site, меняется только адрес.

import { app } from 'electron';
import dns from 'node:dns';
import { readConnectionRoute } from './edge-route';

const MOSCOW_ORIGIN = '46.149.68.113';
const PIN_HOSTS = new Set(['uprojects.site', 'www.uprojects.site']);

let russiaPin = false;
let lookupPatched = false;

function pinnedAddress(hostname: string): string | null {
  if (!russiaPin) return null;
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return PIN_HOSTS.has(host) ? MOSCOW_ORIGIN : null;
}

function installLookupPin(): void {
  if (lookupPatched) return;
  lookupPatched = true;
  const original = dns.lookup.bind(dns);
  // Node fetch резолвит имя через dns.lookup. Адрес подменяем, имя для TLS остаётся прежним.
  (dns as { lookup: typeof dns.lookup }).lookup = ((hostname: string, options?: unknown, callback?: unknown) => {
    const ip = pinnedAddress(hostname);
    const cb = (typeof options === 'function' ? options : callback) as
      | ((err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void)
      | undefined;
    if (!ip || typeof cb !== 'function') {
      return (original as (...args: unknown[]) => void)(hostname, options, callback);
    }
    const opts = typeof options === 'object' && options ? (options as dns.LookupOptions) : {};
    const family = typeof options === 'number' ? options : opts.family;
    if (family === 6) return (original as (...args: unknown[]) => void)(hostname, options, callback);
    process.nextTick(() => {
      if (opts.all) cb(null, [{ address: ip, family: 4 }]);
      else cb(null, ip, 4);
    });
  }) as typeof dns.lookup;

  const originalPromise = dns.promises.lookup.bind(dns.promises);
  dns.promises.lookup = (async (hostname: string, options?: unknown) => {
    const ip = pinnedAddress(hostname);
    const opts = typeof options === 'object' && options ? (options as dns.LookupOptions) : {};
    if (!ip || opts.family === 6) return originalPromise(hostname, options as never);
    if (opts.all) return [{ address: ip, family: 4 }];
    return { address: ip, family: 4 };
  }) as typeof dns.promises.lookup;
}

/** Включает или снимает привязку uprojects.site к московскому origin. */
export function setRussiaPin(on: boolean): void {
  russiaPin = on;
  installLookupPin();
}

/**
 * До app.ready. Chromium получает правило резолвера, Node — подмену lookup.
 * Оба нужны: окно часть HTTPS отдаёт основному процессу, а EventSource и картинки резолвит Chromium.
 */
export function applyCountryEdge(): void {
  const preferred = readConnectionRoute();
  process.env.UC_EDGE_BY_COUNTRY = preferred === 'eu' ? 'eu' : 'msk';
  process.env.UC_EDGE_KEEP_CHOICE = '1';
  setRussiaPin(preferred !== 'eu');
  if (preferred !== 'eu') {
    app.commandLine.appendSwitch(
      'host-resolver-rules',
      `MAP uprojects.site ${MOSCOW_ORIGIN}, MAP www.uprojects.site ${MOSCOW_ORIGIN}`,
    );
  }
}
