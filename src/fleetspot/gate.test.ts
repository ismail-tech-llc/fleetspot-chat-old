import { describe, expect, it, vi } from 'vitest';

import { OWNER_KEY } from './erase';
import { fakeBrowser } from './fakeBrowser';
import { startChatApp } from './gate';

const ORIGIN = 'https://fleetspot.test';
const ANN = 'a'.repeat(64);
const BOB = 'b'.repeat(64);

function setUp({ isFramed = true, owner = BOB, origin = ORIGIN } = {}) {
  const fake = fakeBrowser();
  fake.local.values.set(OWNER_KEY, ANN);
  fake.local.values.set('account1', '{"dcId":2}');
  let seen: string | undefined;
  const openApp = vi.fn(() => {
    seen = fake.local.values.get('account1');
    return Promise.resolve();
  });
  const show = vi.fn();
  const parent = {
    postMessage: vi.fn(),
  };
  // jsdom only takes real windows as a message source
  const target = new EventTarget();
  parent.postMessage.mockImplementation((data: { type: string }) => {
    if (data.type !== 'fleetspot:ready') return;
    queueMicrotask(() => target.dispatchEvent(Object.assign(new Event('message'), {
      data: { type: 'fleetspot:person', owner }, origin, source: parent,
    })));
  });
  const start = () => startChatApp({
    browser: fake.browser,
    target: target as Window,
    parent: isFramed ? parent as unknown as Window : undefined,
    loadOrigin: () => Promise.resolve(ORIGIN),
    onEraseAsked: (listener) => fake.listeners.add(listener),
    leave: vi.fn(),
    openApp,
    show,
  });
  return { fake, openApp, parent, show, start, seen: () => seen };
}

const settle = () => new Promise((resolve) => {
  setTimeout(resolve, 80);
});

describe('startChatApp', () => {
  it('opens the saved login for the same FleetSpot sign-in', async () => {
    const t = setUp({ owner: ANN });
    void t.start();
    await settle();
    expect(t.openApp).toHaveBeenCalledOnce();
    expect(t.seen()).toBe('{"dcId":2}');
    expect(t.parent.postMessage).toHaveBeenCalledWith({ type: 'fleetspot:ready', version: 1 }, ORIGIN);
  });

  it('erases another sign-in\'s login before the app loads', async () => {
    const t = setUp({ owner: BOB });
    void t.start();
    await settle();
    expect(t.openApp).toHaveBeenCalledOnce();
    expect(t.seen()).toBeUndefined();
    expect(t.fake.local.values.get(OWNER_KEY)).toBe(BOB);
  });

  it('never loads the app when the erase fails', async () => {
    const t = setUp({ owner: BOB });
    t.fake.blocked.add('tt-data');
    void t.start();
    await settle();
    expect(t.openApp).not.toHaveBeenCalled();
    expect(t.show).toHaveBeenCalledWith('not-cleared', ORIGIN);
  });

  it('never loads the app for a message from another site', async () => {
    const t = setUp({ owner: ANN, origin: 'https://evil.test' });
    void t.start();
    await settle();
    expect(t.openApp).not.toHaveBeenCalled();
  });

  it('shows a way back when opened outside FleetSpot', async () => {
    const t = setUp({ isFramed: false });
    void t.start();
    await settle();
    expect(t.openApp).not.toHaveBeenCalled();
    expect(t.show).toHaveBeenCalledWith('outside', ORIGIN);
  });
});
