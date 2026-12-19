/**
 * Cloudflare Worker + KV Global Counter for DocBuilder
 *
 * KV Namespace Binding Name: DOCBUILDER_STATS
 * Seed Defaults:
 *   visitors  -> 105
 *   documents -> 225
 *
 * Endpoints:
 *   GET  /stats              -> { visitors, documents }
 *   POST /hit/visitor        -> increments visitors by 1, returns { visitors, documents }
 *   POST /hit/document       -> increments documents by 1, returns { visitors, documents }
 */

const INITIAL_VISITORS = 105;
const INITIAL_DOCUMENTS = 225;

const ALLOWED_ORIGINS = [
  'https://docbuilder.mysalesforce.in',
  'http://localhost:5173',
  'http://localhost:4173',
];

function getCorsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };
}

async function readCount(env, key, fallback) {
  const raw = await env.DOCBUILDER_STATS.get(key);
  if (raw === null) return fallback;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= fallback ? parsed : fallback;
}

export default {
  async fetch(request, env) {
    const headers = getCorsHeaders(request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    try {
      if (url.pathname === '/stats' && request.method === 'GET') {
        const [visitors, documents] = await Promise.all([
          readCount(env, 'visitors', INITIAL_VISITORS),
          readCount(env, 'documents', INITIAL_DOCUMENTS),
        ]);
        return new Response(JSON.stringify({ visitors, documents }), { headers });
      }

      if (url.pathname === '/hit/visitor' && request.method === 'POST') {
        const current = await readCount(env, 'visitors', INITIAL_VISITORS);
        const next = current + 1;
        await env.DOCBUILDER_STATS.put('visitors', String(next));
        const documents = await readCount(env, 'documents', INITIAL_DOCUMENTS);
        return new Response(JSON.stringify({ visitors: next, documents }), { headers });
      }

      if (url.pathname === '/hit/document' && request.method === 'POST') {
        const current = await readCount(env, 'documents', INITIAL_DOCUMENTS);
        const next = current + 1;
        await env.DOCBUILDER_STATS.put('documents', String(next));
        const visitors = await readCount(env, 'visitors', INITIAL_VISITORS);
        return new Response(JSON.stringify({ visitors, documents: next }), { headers });
      }

      return new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers,
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: 'Counter service error' }), {
        status: 500,
        headers,
      });
    }
  },
};
