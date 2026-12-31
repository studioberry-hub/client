// Тёплый замер TCP :443 для окна «Проверка соединения».
// Первая удачная проба отбрасывается: это холодный DNS или рукопожатие.
// «@moscow» — прямой origin. Публичный DNS имени смотрит на Германию.
// Замер не подменяет резолвер окна и не меняет маршрут запросов.

import net from 'node:net';

const MOSCOW_ORIGIN = '46.149.68.113';
const TIMEOUT_MS = 700;

export async function probeHosts(raw: unknown): Promise<Array<number | null>> {
  const requested = Array.isArray(raw)
    ? raw
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 24)
    : [];
  const unique: string[] = [];
  for (const host of requested) {
    const resolved = resolveProbeHost(host);
    if (!hostOk(resolved) || unique.some((item) => item.toLowerCase() === resolved.toLowerCase())) continue;
    unique.push(resolved);
  }
  const probed = await Promise.all(
    unique.map(async (host) => [host, await warmTcpMedian(host, 443)] as const),
  );
  return requested.map((host) => {
    const resolved = resolveProbeHost(host);
    const hit = probed.find(([name]) => name.toLowerCase() === resolved.toLowerCase());
    return hit ? hit[1] : null;
  });
}

/** Тёплый TCP до Москвы и Европы. Пока проб меньше трёх, в ответе null. */
export async function regionRtt(): Promise<{ moscow: number | null; europe: number | null }> {
  const [moscow, europe] = await Promise.all([
    warmTcpMedian(MOSCOW_ORIGIN, 443),
    warmTcpMedian('eu.uprojects.site', 443),
  ]);
  return { moscow, europe };
}

function resolveProbeHost(host: string): string {
  return host.toLowerCase() === '@moscow' ? MOSCOW_ORIGIN : host;
}

function hostOk(host: string): boolean {
  if (!/^[a-z0-9.-]{1,253}$/i.test(host) || host.includes('..')) return false;
  if (host === MOSCOW_ORIGIN) return true;
  return /[a-z]/i.test(host);
}

function warmMedian(samples: number[]): number | null {
  if (samples.length < 3) return null;
  const warm = samples.slice(1).sort((a, b) => a - b);
  return warm[Math.floor(warm.length / 2)] ?? null;
}

async function warmTcpMedian(host: string, port: number): Promise<number | null> {
  await connectOnce(host, port);
  const samples: number[] = [];
  for (let index = 0; index < 5; index += 1) {
    const ms = await connectOnce(host, port);
    if (ms != null) samples.push(ms);
  }
  return warmMedian(samples);
}

function connectOnce(host: string, port: number): Promise<number | null> {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = net.connect({ host, port, family: 4 });
    let settled = false;
    const finish = (ms: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(ms);
    };
    const timer = setTimeout(() => finish(null), TIMEOUT_MS);
    socket.once('connect', () => {
      const ms = Math.min(10_000, Date.now() - started);
      finish(ms === 0 ? null : ms);
    });
    socket.once('error', () => finish(null));
  });
}
