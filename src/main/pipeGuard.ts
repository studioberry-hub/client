// Глушит EPIPE на канале консоли. Иначе запись в уже закрытый stdout
// при старте или выходе сборки всплывает диалогом Electron и выглядит как падение.
//
// Здесь же фиксируется кривая TLS: этот файл подключается первым, до остальных
// модулей и до первого fetch. OpenSSL 3.5 начинает с X25519MLKEM768, и канал
// такой ClientHello обрывает. Один только X25519 Mojang отвергает (alert 40),
// поэтому в списке сначала P-256, затем X25519.

const nodeTls = require('tls') as typeof import('tls');
const tlsConnect = nodeTls.connect.bind(nodeTls);
nodeTls.connect = ((...args: unknown[]) => {
  for (const arg of args) {
    if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
      (arg as { ecdhCurve?: string }).ecdhCurve = 'prime256v1:X25519';
    }
  }
  return tlsConnect(...(args as Parameters<typeof nodeTls.connect>));
}) as typeof nodeTls.connect;
try {
  (nodeTls as { DEFAULT_ECDH_CURVE: string }).DEFAULT_ECDH_CURVE = 'prime256v1:X25519';
} catch {
  // Достаточно подмены в connect: свойство у части сборок только для чтения.
}

const nodeNet = require('net') as typeof import('net');
nodeNet.setDefaultAutoSelectFamily?.(false);

const fetchRoot = globalThis as { fetch?: typeof fetch; __ucNodeFetch?: typeof fetch };
if (typeof fetchRoot.fetch === 'function' && !fetchRoot.__ucNodeFetch) {
  // Обёртки API и Maven подменяют global fetch позже. Окну нужен исходный вызов,
  // иначе ошибка страницы снова входит в обёртку и рвёт остальные запросы.
  fetchRoot.__ucNodeFetch = fetchRoot.fetch.bind(globalThis);
}

const PIPE_CODES = new Set(['EPIPE', 'ERR_STREAM_DESTROYED']);

function isPipeError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return typeof code === 'string' && PIPE_CODES.has(code);
}

function ignoreBrokenPipe(stream: NodeJS.WriteStream | undefined): void {
  if (!stream || typeof stream.on !== 'function') return;
  stream.on('error', (err: NodeJS.ErrnoException) => {
    if (isPipeError(err)) return;
    process.nextTick(() => {
      throw err;
    });
  });
}

ignoreBrokenPipe(process.stdout);
ignoreBrokenPipe(process.stderr);

for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const) {
  const original = console[name].bind(console);
  console[name] = (...args: unknown[]) => {
    try {
      original(...args);
    } catch (err) {
      if (!isPipeError(err)) throw err;
    }
  };
}

// Свой обработчик отключает встроенный диалог Electron: его показываем сами,
// кроме обрыва канала, который процессом не является.
process.on('uncaughtException', (error: unknown) => {
  if (isPipeError(error)) return;
  const err = error instanceof Error ? error : new Error(String(error));
  try {
    const { dialog } = require('electron') as typeof import('electron');
    dialog?.showErrorBox(
      'A JavaScript error occurred in the main process',
      `Uncaught Exception:\n${err.stack || err.message}`,
    );
  } catch {
    /* диалог недоступен — исключение уже нечем показать */
  }
});
