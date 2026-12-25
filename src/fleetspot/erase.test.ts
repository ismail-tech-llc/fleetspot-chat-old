import { describe, expect, it } from 'vitest';

import { APP_LOCK, decideStart, eraseTelegram, OWNER_KEY } from './erase';
import { fakeBrowser } from './fakeBrowser';

const ANN = 'a'.repeat(64);
const BOB = 'b'.repeat(64);

function signedIn(options?: Parameters<typeof fakeBrowser>[0]) {
  const fake = fakeBrowser(options);
  fake.local.values.set(OWNER_KEY, ANN);
  [1, 2, 3].forEach((slot) => fake.local.values.set(`account${slot}`, '{"dcId":2}'));
  fake.session.values.set('tab', '1');
  return fake;
}

describe('decideStart', () => {
  it('opens only for the FleetSpot sign-in the login belongs to', () => {
    expect(decideStart({ saved: ANN, owner: ANN })).toBe('open');
    expect(decideStart({ saved: ANN, owner: BOB })).toBe('erase-first');
    expect(decideStart({ saved: undefined, owner: ANN })).toBe('erase-first');
  });
});

describe('eraseTelegram', () => {
  it('removes every account and everything kept beside them', async () => {
    const fake = signedIn();
    expect(await eraseTelegram(fake.browser)).toBe(true);
    expect(fake.local.values.size).toBe(0);
    expect(fake.session.values.size).toBe(0);
    expect(fake.databases.size).toBe(0);
    expect(fake.cacheNames.size).toBe(0);
    expect(fake.files.size).toBe(0);
    expect(fake.workers).toBe(0);
  });

  it('clears the login last, once the databases are gone', async () => {
    const fake = signedIn();
    await eraseTelegram(fake.browser);
    expect(fake.log.at(-1)).toBe('local cleared');
    expect(fake.log).toContain('tt-data deleted');
  });

  it('reports a database that will not go, and still removes the login', async () => {
    const fake = signedIn();
    fake.blocked.add('tt-data');
    expect(await eraseTelegram(fake.browser, BOB)).toBe(false);
    expect(fake.local.values.size).toBe(0);
  });

  it('works in a browser without private files', async () => {
    expect(await eraseTelegram(signedIn({ hasFiles: false }).browser)).toBe(true);
  });

  it('waits for another open copy to close, so its last writes are erased too', async () => {
    const fake = signedIn();
    let close: NoneToVoidFunction = () => {};
    void fake.browser.locks.request(APP_LOCK, { mode: 'shared' }, () => new Promise<void>((resolve) => {
      close = resolve;
    }));
    fake.listeners.add(() => setTimeout(() => {
      fake.local.values.set('account1', '{"dcId":2}');
      close();
    }, 5));
    expect(await eraseTelegram(fake.browser)).toBe(true);
    expect(fake.local.values.size).toBe(0);
  });

  it('reports a copy that never closes', async () => {
    const fake = signedIn();
    void fake.browser.locks.request(APP_LOCK, { mode: 'shared' }, () => new Promise(() => {}));
    expect(await eraseTelegram(fake.browser, BOB)).toBe(false);
    expect(fake.local.values.size).toBe(0);
  });

  it('writes the new owner only after a full erase', async () => {
    const fake = signedIn();
    expect(await eraseTelegram(fake.browser, BOB)).toBe(true);
    expect([...fake.local.values]).toEqual([[OWNER_KEY, BOB]]);
  });

  it('keeps a login another tab has just started for the same owner', async () => {
    const fake = signedIn();
    expect(await eraseTelegram(fake.browser, ANN)).toBe(true);
    expect(fake.local.values.has('account1')).toBe(true);
  });
});
