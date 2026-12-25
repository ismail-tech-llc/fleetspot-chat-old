import type { AppBrowser } from './erase';
import type { ToFleetSpot } from './protocol';

import { APP_LOCK, decideStart, eraseTelegram, readOwner } from './erase';
import { readFromFleetSpot } from './protocol';

export type GateNotice = 'outside' | 'not-cleared';

export interface GateOptions {
  browser: AppBrowser;
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  /** The page holding this frame; missing when the app is opened on its own. */
  parent?: Window;
  loadOrigin: () => Promise<string>;
  onEraseAsked: (listener: NoneToVoidFunction) => void;
  /** Unloads this copy of the app. */
  leave: NoneToVoidFunction;
  openApp: () => Promise<unknown>;
  show: (notice: GateNotice, origin: string) => void;
}

const never = () => new Promise<never>(() => {});

function askOwner({ target }: GateOptions, parent: Window, origin: string): Promise<string> {
  return new Promise((resolve) => {
    const listener = (event: MessageEvent) => {
      const message = readFromFleetSpot(event, origin, parent);
      if (!message) return;
      target.removeEventListener('message', listener);
      resolve(message.owner);
    };
    target.addEventListener('message', listener);
    const ready: ToFleetSpot = { type: 'fleetspot:ready', version: 1 };
    parent.postMessage(ready, origin);
  });
}

/** Loads the Telegram app only once the saved login is known to belong to this FleetSpot sign-in. */
export async function startChatApp(options: GateOptions): Promise<void> {
  const { browser, parent, loadOrigin, onEraseAsked, leave, openApp, show } = options;
  const origin = await loadOrigin();
  if (!parent) {
    show('outside', origin);
    return;
  }

  const owner = await askOwner(options, parent, origin);
  if (decideStart({ saved: readOwner(browser), owner }) === 'erase-first'
    && !await eraseTelegram(browser, owner)) {
    show('not-cleared', origin);
    return;
  }

  await browser.locks.request(APP_LOCK, { mode: 'shared' }, async () => {
    // Another tab can hand the browser to a different sign-in while this one waits for the lock
    if (decideStart({ saved: readOwner(browser), owner }) !== 'open') {
      show('not-cleared', origin);
      return;
    }
    onEraseAsked(leave);
    await openApp();
    await never();
  });
}
