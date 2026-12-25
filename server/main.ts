import { join } from 'node:path';

import { createHandler, readFleetSpotOrigin } from './serve';

const DEFAULT_PORT = 3005;

const server = Bun.serve({
  fetch: await createHandler({
    fleetspotOrigin: readFleetSpotOrigin(process.env.FLEETSPOT_ORIGIN),
    root: join(process.cwd(), 'dist'),
  }),
  hostname: '0.0.0.0',
  port: Number(process.env.PORT || DEFAULT_PORT),
});

const shutdown = async () => {
  await server.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// eslint-disable-next-line no-console -- The container's start line
console.log(`[fleetspot-chat] listening on ${server.port}`);
