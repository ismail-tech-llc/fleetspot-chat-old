import { extname, join } from 'node:path';

const FOREVER = 'public, max-age=31536000, immutable';
/** The build puts a hash of the content in the name of every file here. */
const VERSIONED = '/assets/';
const COMPRESSIBLE: ReadonlySet<string> = new Set([
  '.css',
  '.js',
  '.json',
  '.svg',
  '.wasm',
]);
/** Matches an Accept-Encoding that names gzip, unless its weight is zero. */
const TAKES_GZIP = /\bgzip\b(?!\s*;\s*q=0(?:\.0*)?\s*(?:,|$))/i;

interface Asset {
  readonly body: Bun.BunFile;
  readonly gzipped?: Uint8Array<ArrayBuffer>;
  readonly headers: Record<string, string>;
}

/** The FleetSpot site that may show this app; refuses to go on without one. */
export function readFleetSpotOrigin(value: string | undefined): string {
  const address = URL.parse(value?.trim() ?? '');
  if (address?.protocol !== 'https:' && address?.protocol !== 'http:') {
    throw new Error('FLEETSPOT_ORIGIN must be an http(s) address');
  }
  return address.origin;
}

async function readAsset(
  root: string,
  name: string,
  origin: string,
): Promise<Asset> {
  const body = Bun.file(join(root, name));
  const extension = extname(name);
  const isCompressible = COMPRESSIBLE.has(extension);
  return {
    body,
    gzipped: isCompressible ? Bun.gzipSync(await body.bytes()) : undefined,
    headers: {
      'Cache-Control': `/${name}`.startsWith(VERSIONED) ? FOREVER : 'no-cache',
      'Content-Type': body.type,
      'X-Content-Type-Options': 'nosniff',
      ...(extension === '.html' && {
        'Content-Security-Policy': `frame-ancestors ${origin}`,
      }),
      ...(isCompressible && { Vary: 'Accept-Encoding' }),
    },
  };
}

/** Every built file by its address. Only these are ever served, so no address can reach outside the folder. */
async function readAssets(
  root: string,
  origin: string,
): Promise<ReadonlyMap<string, Asset>> {
  const names = await Array.fromAsync(
    new Bun.Glob('**/*').scan({ cwd: root, dot: true }),
  );
  const assets = new Map<string, Asset>();
  for (const name of names) {
    assets.set(`/${name}`, await readAsset(root, name, origin));
  }
  const page = assets.get('/index.html');
  if (!page) throw new Error('The build has no index.html');
  return assets.set('/', page);
}

function decodePath(pathname: string): string | undefined {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
}

const refuse = (status: number, message: string) =>
  new Response(message, { headers: { 'Cache-Control': 'no-store' }, status });

function sendAsset(asset: Asset, request: Request): Response {
  if (
    !asset.gzipped ||
    !TAKES_GZIP.test(request.headers.get('accept-encoding') ?? '')
  ) {
    return new Response(asset.body, { headers: asset.headers });
  }
  return new Response(asset.gzipped, {
    headers: { ...asset.headers, 'Content-Encoding': 'gzip' },
  });
}

/** Serves the built app in `root` to the one FleetSpot site it belongs to. */
export async function createHandler({
  fleetspotOrigin,
  root,
}: {
  readonly fleetspotOrigin: string;
  readonly root: string;
}): Promise<(request: Request) => Response> {
  const assets = await readAssets(root, fleetspotOrigin);
  return (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return refuse(405, 'Method not allowed');
    }
    const path = decodePath(new URL(request.url).pathname);
    if (path === '/health') return new Response('ok');
    if (path === '/fleetspot.json') {
      return Response.json(
        { fleetspotOrigin },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const asset = path === undefined ? undefined : assets.get(path);
    return asset ? sendAsset(asset, request) : refuse(404, 'Not found');
  };
}
