import type { ToFleetSpot } from './protocol';

import { currentBrowser, eraseTelegram } from './erase';
import { loadFleetSpotOrigin } from './protocol';

async function run() {
  const ok = await eraseTelegram(currentBrowser());
  const message: ToFleetSpot = { type: 'fleetspot:erased', ok };
  window.parent.postMessage(message, await loadFleetSpotOrigin());
}

void run();
