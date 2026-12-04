/**
 * 報價用 CORS 代理 — 部署到 Cloudflare Workers（免費方案即可）
 *
 * 1. 到 https://dash.cloudflare.com → Workers & Pages → Create → Hello World
 * 2. 把這個檔案的內容貼上，Deploy
 * 3. 在 App「設定」頁的「報價代理」填入：https://<你的worker>.workers.dev/?url=
 *
 * 只轉發 Yahoo Finance 的請求，避免被當成公開代理濫用。
 */
const ALLOWED_HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

export default {
  async fetch(request) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

    const target = new URL(request.url).searchParams.get('url');
    let url;
    try { url = new URL(target); } catch { return new Response('Missing or invalid ?url=', { status: 400, headers: cors }); }
    if (url.protocol !== 'https:' || !ALLOWED_HOSTS.includes(url.hostname)) {
      return new Response('Host not allowed', { status: 403, headers: cors });
    }

    const upstream = await fetch(url.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 (ledger-quote-proxy)' },
      cf: { cacheTtl: 60, cacheEverything: true },
    });
    const headers = new Headers(cors);
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json');
    headers.set('Cache-Control', 'public, max-age=60');
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
