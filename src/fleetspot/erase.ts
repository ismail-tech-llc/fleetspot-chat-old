/** Names the FleetSpot sign-in that the saved Telegram login belongs to. */
export const OWNER_KEY = 'fleetspot:owner';

/** Held shared by every running copy of the app, and alone by an erase. */
export const APP_LOCK = 'fleetspot-app';

const ERASE_CHANNEL = 'fleetspot-erase';
const TIMEOUT_MS = 5000;

/** The parts of a browser that hold, or may still write, a Telegram login. */
export interface AppBrowser {
  timeoutMs: number;
  locks: Pick<LockManager, 'request'>;
  local: Pick<Storage, 'getItem' | 'setItem' | 'clear'>;
  session: Pick<Storage, 'clear'>;
  announceErase: NoneToVoidFunction;
  caches: Pick<CacheStorage, 'keys' | 'delete'>;
  unregisterWorkers: () => Promise<void>;
  listDatabases: () => Promise<string[]>;
  deleteDatabase: (name: string) => Promise<void>;
  /** Missing where the browser has no private file storage. */
  files?: {
    keys: () => Promise<string[]>;
    remove: (name: string) => Promise<void>;
  };
}

export function decideStart({ saved, owner }: { saved?: string; owner: string }) {
  return saved === owner ? 'open' as const : 'erase-first' as const;
}

export function readOwner(browser: AppBrowser) {
  return browser.local.getItem(OWNER_KEY) || undefined;
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out')), ms);
    void work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

async function eraseStores(browser: AppBrowser) {
  await browser.unregisterWorkers();
  const cacheNames = await browser.caches.keys();
  await Promise.all(cacheNames.map((name) => browser.caches.delete(name)));
  const databases = await browser.listDatabases();
  await Promise.all(databases.map((name) => browser.deleteDatabase(name)));
  const files = await browser.files?.keys() ?? [];
  await Promise.all(files.map((name) => browser.files!.remove(name)));
}

/**
 * Closes every open copy of the app, then removes all it keeps in this browser.
 * With `nextOwner`, a full erase hands the browser to that FleetSpot sign-in.
 * Answers whether everything is gone. The login itself is removed either way.
 */
export async function eraseTelegram(browser: AppBrowser, nextOwner?: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(browser.timeoutMs);
    browser.announceErase();
    return await browser.locks.request(APP_LOCK, { signal }, async () => {
      if (nextOwner && readOwner(browser) === nextOwner) return true;
      let isErased = true;
      try {
        await within(browser.timeoutMs, eraseStores(browser));
      } catch {
        isErased = false;
      }
      browser.session.clear();
      browser.local.clear();
      if (isErased && nextOwner) browser.local.setItem(OWNER_KEY, nextOwner);
      return isErased;
    });
  } catch {
    browser.session.clear();
    browser.local.clear();
    return false;
  }
}

export function onEraseAsked(listener: NoneToVoidFunction) {
  new BroadcastChannel(ERASE_CHANNEL).addEventListener('message', listener);
}

export function currentBrowser(): AppBrowser {
  return {
    timeoutMs: TIMEOUT_MS,
    locks: navigator.locks,
    local: localStorage,
    session: sessionStorage,
    announceErase: () => {
      const channel = new BroadcastChannel(ERASE_CHANNEL);
      channel.postMessage('erase');
      channel.close();
    },
    caches,
    unregisterWorkers: async () => {
      const registrations = await navigator.serviceWorker?.getRegistrations() ?? [];
      await Promise.all(registrations.map((registration) => registration.unregister()));
    },
    listDatabases: async () => (await indexedDB.databases()).flatMap(({ name }) => name ?? []),
    deleteDatabase: (name) => new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error('Could not delete a database'));
    }),
    files: navigator.storage?.getDirectory ? {
      keys: async () => {
        const directory = await navigator.storage.getDirectory();
        return Array.fromAsync(directory.keys());
      },
      remove: async (name) => {
        const directory = await navigator.storage.getDirectory();
        await directory.removeEntry(name, { recursive: true });
      },
    } : undefined,
  };
}
