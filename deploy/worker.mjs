// Portable public JSON is stored in a dedicated bucket. No API or recovery binding.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith('/data/')) return env.ASSETS.fetch(request);
    const headers = {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    };
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    const key = path.slice('/data/'.length);
    if (key !== 'manifest.json' && !/^objects\/[a-f0-9]{64}\.json$/.test(key)) return new Response(null, { status: 404, headers });
    const object = request.method === 'HEAD' ? await env.PUBLIC_DATA.head(key) : await env.PUBLIC_DATA.get(key);
    if (!object) return new Response(null, { status: 404, headers });
    if (key !== 'manifest.json') headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    headers.ETag = object.httpEtag;
    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
  },
};
