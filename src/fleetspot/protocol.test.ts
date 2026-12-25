import { describe, expect, it } from 'vitest';

import { readFromFleetSpot } from './protocol';

const ORIGIN = 'https://fleetspot.test';
const OWNER = 'a1'.repeat(32);
const parent = {} as Window;

const event = (data: unknown, origin = ORIGIN, source: unknown = parent) => (
  { data, origin, source } as MessageEvent
);

describe('readFromFleetSpot', () => {
  it('reads who is signed in to FleetSpot', () => {
    const data = { type: 'fleetspot:person', owner: OWNER };
    expect(readFromFleetSpot(event(data), ORIGIN, parent)).toEqual(data);
  });

  it('refuses another site and another window', () => {
    const data = { type: 'fleetspot:person', owner: OWNER };
    expect(readFromFleetSpot(event(data, 'https://evil.test'), ORIGIN, parent)).toBeUndefined();
    expect(readFromFleetSpot(event(data, ORIGIN, {}), ORIGIN, parent)).toBeUndefined();
  });

  it.each([
    undefined,
    // eslint-disable-next-line no-null/no-null -- A page can post anything
    null,
    'fleetspot:person',
    { type: 'fleetspot:other', owner: OWNER },
    { type: 'fleetspot:person' },
    { type: 'fleetspot:person', owner: '' },
    { type: 'fleetspot:person', owner: `${OWNER}0` },
    { type: 'fleetspot:person', owner: OWNER.replace('a', 'z') },
    { type: 'fleetspot:person', owner: 5 },
  ])('refuses malformed data %#', (data) => {
    expect(readFromFleetSpot(event(data), ORIGIN, parent)).toBeUndefined();
  });
});
