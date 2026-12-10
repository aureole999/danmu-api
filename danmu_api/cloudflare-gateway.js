// This fork exposes only the three read endpoints used by the TV app.
// Credentialed requests still go through upstream authentication and admin checks.
export function createReadOnlyGateway(upstream) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const token = typeof env.TOKEN === 'string' ? env.TOKEN : '';
      if (!token) return Response.json({ success: false, errorMessage: 'Service unavailable' }, { status: 503 });
      const credentials = [token, env.ADMIN_TOKEN].filter(value => typeof value === 'string' && value);
      if (credentials.some(value => url.pathname.startsWith('/' + encodeURIComponent(value) + '/'))) {
        return upstream.fetch(request, env, ctx);
      }
      const readPath = /^\/api\/v2\/(?:search\/anime|bangumi\/[1-9]\d*|comment\/[1-9]\d*)$/.test(url.pathname);
      if (readPath && request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        } });
      }
      if (!readPath || request.method !== 'GET') {
        return Response.json({ success: false, errorMessage: 'Authentication required' }, { status: 401 });
      }
      url.pathname = '/' + encodeURIComponent(token) + url.pathname;
      return upstream.fetch(new Request(url, request), env, ctx);
    }
  };
}
