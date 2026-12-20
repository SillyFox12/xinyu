import {gameRegistry} from '../../../lib/packRegistry';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const registry = await gameRegistry();
  const asset = await registry.readAsset(params.get('pack') ?? '', params.get('file') ?? '');
  if (!asset) return new Response(null, {status: 404});
  return new Response(asset.bytes, {headers: {
    'Content-Type': asset.contentType, 'X-Content-Type-Options': 'nosniff'
  }});
}
