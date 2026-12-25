import type { GateNotice } from './gate';

import { currentBrowser, onEraseAsked } from './erase';
import { startChatApp } from './gate';
import { loadFleetSpotOrigin } from './protocol';

const NOTICES: Record<GateNotice, string> = {
  outside: 'Open this from FleetSpot.',
  'not-cleared': 'Your last Telegram sign-in could not be cleared. Close other FleetSpot tabs and reload this page.',
};

function show(notice: GateNotice, origin: string) {
  const box = document.createElement('div');
  box.style.cssText = 'display:grid;place-content:center;gap:1rem;height:100vh;padding:1rem;text-align:center';
  const text = document.createElement('p');
  text.setAttribute('role', 'alert');
  text.textContent = NOTICES[notice];
  box.append(text);
  if (notice === 'outside') {
    const link = document.createElement('a');
    link.href = `${origin}/dashboard/telegram`;
    link.textContent = 'Go to FleetSpot';
    box.append(link);
  }
  document.body.replaceChildren(box);
}

void startChatApp({
  browser: currentBrowser(),
  target: window,
  parent: window.parent === window ? undefined : window.parent,
  loadOrigin: loadFleetSpotOrigin,
  onEraseAsked,
  leave: () => window.location.replace('about:blank'),
  openApp: () => import('../index'),
  show,
});
