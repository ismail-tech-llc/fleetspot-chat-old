// eslint-disable-next-line import-x/no-unresolved -- Built into Bun
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createHandler, readFleetSpotOrigin } from './serve';

const ORIGIN = 'https://fleetspot.test';
let root = '';
let handle: (request: Request) => Response;

const get = (path: string, init?: RequestInit) =>
  handle(new Request(`http://chat.test${path}`, init));

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'chat-server-'));
  await Bun.write(join(root, 'index.html'), '<title>app</title>');
  await Bun.write(join(root, 'erase.html'), '<title>erase</title>');
  await Bun.write(
    join(root, 'fleetspot.json'),
    '{"fleetspotOrigin":"http://localhost:3001"}',
  );
  await Bun.write(
    join(root, 'assets/index-abc.js'),
    'console.log("app")'.repeat(50),
  );
  await Bun.write(join(root, 'service.worker-abc.js'), 'self');
  await Bun.write(join(root, 'icon-192x192.png'), 'png');
  handle = await createHandler({ fleetspotOrigin: ORIGIN, root });
});

afterAll(() => rm(root, { recursive: true }));

describe('readFleetSpotOrigin', () => {
  test('keeps only the origin of an http(s) address', () => {
    expect(readFleetSpotOrigin(' https://fleetspot.test/dashboard ')).toBe(
      ORIGIN,
    );
    expect(readFleetSpotOrigin('http://localhost:3001')).toBe(
      'http://localhost:3001',
    );
  });

  test.each([undefined, '', 'fleetspot.test', 'ftp://fleetspot.test', '*'])(
    'refuses %p',
    (value) => {
      expect(() => readFleetSpotOrigin(value)).toThrow('FLEETSPOT_ORIGIN');
    },
  );
});

describe('the server', () => {
  test('answers its health check', async () => {
    const response = get('/health');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
  });

  test('names the FleetSpot address it was started with, not the built one', async () => {
    const response = get('/fleetspot.json');
    expect(await response.json()).toEqual({ fleetspotOrigin: ORIGIN });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  test.each(['/', '/index.html', '/erase.html'])(
    'lets only FleetSpot frame %s',
    (path) => {
      const { headers, status } = get(path);
      expect(status).toBe(200);
      expect(headers.get('content-type')).toContain('text/html');
      expect(headers.get('content-security-policy')).toBe(
        `frame-ancestors ${ORIGIN}`,
      );
      expect(headers.get('x-content-type-options')).toBe('nosniff');
      expect(headers.has('x-frame-options')).toBe(false);
      expect(headers.get('cache-control')).toBe('no-cache');
    },
  );

  test('serves the app at / and the erase page at its own address', async () => {
    expect(await get('/').text()).toContain('app');
    expect(await get('/erase.html').text()).toContain('erase');
  });

  test('caches only files named by their content', () => {
    expect(get('/assets/index-abc.js').headers.get('cache-control')).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(get('/service.worker-abc.js').headers.get('cache-control')).toBe(
      'no-cache',
    );
    expect(get('/icon-192x192.png').headers.get('cache-control')).toBe(
      'no-cache',
    );
  });

  test('compresses scripts for a browser that takes gzip', async () => {
    const response = get('/assets/index-abc.js', {
      headers: { 'accept-encoding': 'gzip, br' },
    });
    expect(response.headers.get('content-encoding')).toBe('gzip');
    expect(
      new TextDecoder().decode(Bun.gunzipSync(await response.bytes())),
    ).toContain('console.log');
    const plain = get('/assets/index-abc.js', {
      headers: { 'accept-encoding': 'gzip;q=0' },
    });
    expect(plain.headers.has('content-encoding')).toBe(false);
  });

  test.each([
    '/../package.json',
    '/%2e%2e/package.json',
    '/%2e%2e%2fpackage.json',
    '/%',
    '/missing',
  ])('finds nothing at %s', (path) => {
    expect(get(path).status).toBe(404);
  });

  test('refuses anything but reading', () => {
    expect(get('/', { method: 'POST' }).status).toBe(405);
  });
});
