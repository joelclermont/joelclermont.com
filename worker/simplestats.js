// Only these request headers are needed, never send cookies or credentials.
const HEADERS = ['referer', 'accept', 'sec-fetch-dest', 'sec-fetch-mode', 'sec-purpose', 'purpose', 'x-moz', 'x-requested-with'];

/**
 * Forwards a request to SimpleStats without holding up the response. SimpleStats decides whether
 * it was a page view, so this file holds no tracking rules.
 *
 * Nothing is sent without the API token, which keeps local runs quiet: `wrangler dev` presents
 * every request under the production host. Preview URLs are kept out by SIMPLESTATS_HOST.
 */
export function trackPageView(request, response, env, ctx) {
  const url = new URL(request.url);

  if (!env.SIMPLESTATS_API_TOKEN || url.hostname !== env.SIMPLESTATS_HOST) {
    return;
  }

  ctx.waitUntil(
    sendHit(request, response, env).catch((error) => {
      console.error('SimpleStats tracking failed', { error: String(error), path: url.pathname });
    }),
  );
}

// One attempt, no retry: a hit that SimpleStats does not take is lost.
async function sendHit(request, response, env) {
  const headers = Object.fromEntries(
    HEADERS.map((name) => [name, request.headers.get(name)]).filter(([, value]) => value !== null),
  );

  const answer = await fetch(new URL('stats-hit', env.SIMPLESTATS_API_URL), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.SIMPLESTATS_API_TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: request.url,
      method: request.method,
      status: response.status,
      content_type: response.headers.get('Content-Type'),
      ip: request.headers.get('CF-Connecting-IP'),
      user_agent: request.headers.get('User-Agent'),
      headers,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!answer.ok) {
    throw new Error(`SimpleStats answered ${answer.status}`);
  }
}
