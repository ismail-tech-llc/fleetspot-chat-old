export type FromFleetSpot = { type: 'fleetspot:person'; owner: string };

export type ToFleetSpot =
  | { type: 'fleetspot:ready'; version: 1 }
  | { type: 'fleetspot:erased'; ok: boolean };

const OWNER = /^[0-9a-f]{64}$/;

/** The message, if it came from the FleetSpot page holding this frame and is well formed. */
export function readFromFleetSpot(event: MessageEvent, origin: string, parent: Window): FromFleetSpot | undefined {
  if (event.origin !== origin || event.source !== parent) return undefined;
  const { type, owner } = (event.data ?? {}) as Partial<FromFleetSpot>;
  if (type !== 'fleetspot:person' || typeof owner !== 'string' || !OWNER.test(owner)) return undefined;
  return { type, owner };
}

/** The address of the FleetSpot site this app belongs to. */
export async function loadFleetSpotOrigin(): Promise<string> {
  const response = await fetch('./fleetspot.json', { cache: 'no-store' });
  const { fleetspotOrigin } = await response.json() as { fleetspotOrigin: string };
  return new URL(fleetspotOrigin).origin;
}
