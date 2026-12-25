import type { AppBrowser } from './erase';

type Waiting = { exclusive: boolean; go: NoneToVoidFunction };

/** Web Locks for one name, as browsers grant them: in order, shared together, exclusive alone. */
function fakeLocks() {
  let shared = 0;
  let isExclusive = false;
  const queue: Waiting[] = [];

  function pump() {
    while (queue.length) {
      const { exclusive, go } = queue[0];
      if (isExclusive || (exclusive && shared)) return;
      queue.shift();
      if (exclusive) {
        isExclusive = true;
      } else {
        shared++;
      }
      go();
    }
  }

  return {
    request: async (
      _name: string, options: { mode?: string; signal?: AbortSignal }, run: () => Promise<unknown>,
    ) => {
      const exclusive = options.mode !== 'shared';
      await new Promise<void>((resolve, reject) => {
        const waiting = { exclusive, go: resolve };
        queue.push(waiting);
        options.signal?.addEventListener('abort', () => {
          const index = queue.indexOf(waiting);
          if (index < 0) return;
          queue.splice(index, 1);
          reject(new Error('aborted'));
          pump();
        });
        pump();
      });
      try {
        return await run();
      } finally {
        if (exclusive) {
          isExclusive = false;
        } else {
          shared--;
        }
        pump();
      }
    },
  };
}

function fakeStorage(log: string[], name: string) {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    clear: () => {
      log.push(`${name} cleared`);
      values.clear();
    },
  };
}

/** One browser profile holding a signed-in chat app. `open()` is one more tab on it. */
export function fakeBrowser({ hasFiles = true }: { hasFiles?: boolean } = {}) {
  const log: string[] = [];
  const databases = new Set(['tt-data', 'tt-passcode']);
  const blocked = new Set<string>();
  const cacheNames = new Set(['tt-media']);
  const files = new Set(['downloads']);
  const local = fakeStorage(log, 'local');
  const session = fakeStorage(log, 'session');
  const listeners = new Set<NoneToVoidFunction>();
  let workers = 1;

  const browser = {
    timeoutMs: 40,
    locks: fakeLocks(),
    local,
    session,
    announceErase: () => listeners.forEach((listener) => listener()),
    caches: {
      keys: () => Promise.resolve([...cacheNames]),
      delete: (name: string) => Promise.resolve(cacheNames.delete(name)),
    },
    unregisterWorkers: () => {
      workers = 0;
      return Promise.resolve();
    },
    listDatabases: () => Promise.resolve([...databases]),
    deleteDatabase: (name: string) => (blocked.has(name)
      ? new Promise<void>(() => {})
      : Promise.resolve().then(() => {
        databases.delete(name);
        log.push(`${name} deleted`);
      })),
    files: hasFiles ? {
      keys: () => Promise.resolve([...files]),
      remove: (name: string) => Promise.resolve(void files.delete(name)),
    } : undefined,
  } as unknown as AppBrowser;

  return {
    browser, log, databases, blocked, cacheNames, files, local, session, listeners,
    get workers() {
      return workers;
    },
  };
}
