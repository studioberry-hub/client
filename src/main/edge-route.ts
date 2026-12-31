// Сайт один, входов два. Маршрут выбирается в настройках: Россия или Европа.
// Оба входа — имена хостов. Сырой IP Москвы в резолвер не подставляем.

import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { API_EDGE_EU, API_EDGE_MSK, getApiBase, lockApiEdge, setApiBase } from '../shared/apiBase';

export const EDGE_MSK = API_EDGE_MSK;
export const EDGE_EU = API_EDGE_EU;

type Edge = { id: 'msk' | 'eu'; base: string };

const EDGES: Edge[] = [
  { id: 'msk', base: EDGE_MSK },
  { id: 'eu', base: EDGE_EU },
];

const PROBE_MS = 1500;

function preferencePath(): string {
  return path.join(app.getPath('userData'), 'edge.json');
}

function readPreference(): string | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(preferencePath(), 'utf8'));
    return EDGES.some((edge) => edge.id === parsed?.id) ? String(parsed.id) : null;
  } catch {
    return null;
  }
}

function writePreference(id: string): void {
  try {
    fs.writeFileSync(preferencePath(), JSON.stringify({ id, at: Date.now() }));
  } catch {
    /* выбор входа не обязан переживать ошибку диска */
  }
}

async function probe(base: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_MS);
  const started = Date.now();
  try {
    // Проверяем сам сайт, не реле: здоровье реле бывает быстрым, пока API молчит.
    const res = await fetch(`${base}/api/news?lang=ru&limit=1`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { 'x-uc-no-failover': '1' },
    });
    if (!res.ok) return null;
    await res.body?.cancel();
    return Date.now() - started;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** База реле, на котором уже выдан адрес. Чужой край этой брони не видит. */
export function apiBaseForRelayHost(host: string | null | undefined): string {
  const name = String(host || '').trim().toLowerCase();
  if (name === 'eu.uprojects.site' || name.endsWith('.eu.uprojects.site')) return EDGE_EU;
  return EDGE_MSK;
}

const listeners = new Set<(base: string) => void>();
let pinned = false;
let failoverOff = false;
let watchTimer: ReturnType<typeof setInterval> | null = null;
let failStreak = 0;

export function isEdgePinned(): boolean {
  return pinned || failoverOff;
}

function connectionPath(): string {
  return path.join(app.getPath('userData'), 'connection.json');
}

/** Ручной маршрут. Пока файл не записан — Россия: лаунчер и так сидит на местном адресе. */
export function readConnectionRoute(): 'ru' | 'eu' {
  try {
    const parsed = JSON.parse(fs.readFileSync(connectionPath(), 'utf8'));
    return parsed?.route === 'eu' ? 'eu' : 'ru';
  } catch {
    return 'ru';
  }
}

function writeConnectionRoute(route: 'ru' | 'eu'): void {
  try {
    fs.writeFileSync(connectionPath(), JSON.stringify({ route }));
  } catch {
    /* выбор маршрута не обязан переживать ошибку диска */
  }
}

export function onEdgeChange(fn: (base: string) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Переключает вход сайта. Повтор того же адреса окна не беспокоит. */
export function adoptEdge(base: string, reason: string): boolean {
  if (pinned) return false;
  const next = EDGES.find((edge) => edge.base === String(base || '').trim().replace(/\/+$/, ''));
  if (!next) return false;
  const changed = getApiBase() !== next.base;
  process.env.UC_API_BASE = next.base;
  setApiBase(next.base);
  writePreference(next.id);
  failStreak = 0;
  if (!changed) return false;
  console.log(`[edge] ${next.id} (${reason})`);
  for (const fn of listeners) fn(next.base);
  return true;
}

/** Включает маршрут. save=false — запасной вход на этот запуск, настройка в файле не меняется. */
export function applyConnectionRoute(route: 'ru' | 'eu', save = true): string {
  const id = route === 'eu' ? 'eu' : 'ru';
  if (save) writeConnectionRoute(id);
  failoverOff = true;
  const edge = EDGES.find((item) => item.id === (id === 'eu' ? 'eu' : 'msk')) || EDGES[0];
  const note = id === 'ru' ? 'маршрут: Россия' : 'маршрут: Европа';
  const changed = adoptEdge(edge.base, note);
  if (!changed) console.log(`[edge] ${edge.id} (${note})`);
  lockApiEdge();
  return edge.base;
}

export async function selectEdge(): Promise<string> {
  const byCountry = process.env.UC_EDGE_BY_COUNTRY;
  if (byCountry === 'msk' || byCountry === 'eu') {
    const save = process.env.UC_EDGE_KEEP_CHOICE !== '0';
    return applyConnectionRoute(byCountry === 'eu' ? 'eu' : 'ru', save);
  }

  const forced = String(process.env.UC_API_BASE || process.env.UC_NEWS_API_BASE || '').trim();
  if (forced && forced !== EDGE_MSK && forced !== EDGE_EU) {
    pinned = true;
    setApiBase(forced);
    return forced;
  }

  const closer = await pickCloserEdge();
  if (closer) {
    const changed = adoptEdge(closer.edge.base, closer.note);
    if (!changed) console.log(`[edge] ${closer.edge.id} (${closer.note})`);
    return closer.edge.base;
  }

  const preferred = readPreference();
  const fallback = EDGES.find((edge) => edge.id === preferred) || EDGES[0];
  const note = preferred ? 'оба входа молчат, сохранённый' : 'оба входа молчат';
  const changed = adoptEdge(fallback.base, note);
  if (!changed) console.log(`[edge] ${fallback.id} (${note})`);
  return getApiBase();
}

/** Первый успешный ответ и есть более близкий вход. Молчащий край решение не держит. */
function pickCloserEdge(): Promise<{ edge: Edge; note: string } | null> {
  return new Promise((resolve) => {
    let pending = EDGES.length;
    let settled = false;
    const finish = (value: { edge: Edge; note: string } | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    for (const edge of EDGES) {
      void probe(edge.base).then((ms) => {
        if (settled) return;
        pending -= 1;
        if (ms != null) {
          finish({ edge, note: `${edge.id} ближе, ${ms} мс` });
          return;
        }
        if (pending === 0) finish(null);
      });
    }
    setTimeout(() => finish(null), PROBE_MS + 50);
  });
}

/** Если выбранный вход перестал отвечать, сайт переходит на второй. */
export function startEdgeWatch(): void {
  if (pinned || failoverOff || watchTimer) return;
  watchTimer = setInterval(() => {
    void checkEdge();
  }, 20000);
}

async function checkEdge(): Promise<void> {
  if (pinned || failoverOff) return;
  const current = EDGES.find((edge) => edge.base === getApiBase()) || EDGES[0];
  const other = EDGES.find((edge) => edge.id !== current.id) || EDGES[1];
  const ms = await probe(current.base);
  if (ms != null) {
    failStreak = 0;
    return;
  }
  failStreak += 1;
  if (failStreak < 2) return;
  const alt = await probe(other.base);
  if (alt == null) return;
  adoptEdge(other.base, `${current.id} недоступен, ${other.id}=${alt}ms`);
}
