const TRACKING_CODES = {
  track_source: ['utm_source', 'ref'],
  track_medium: ['utm_medium'],
  track_campaign: ['utm_campaign'],
  track_term: ['utm_term'],
  track_content: ['utm_content'],
};

/**
 * Counts a page request in SimpleStats without holding up the response.
 *
 * Nothing is sent without the API token, which keeps local runs quiet: `wrangler dev` presents
 * every request under the production host. Preview URLs are kept out by SIMPLESTATS_HOST.
 */
export function trackPageView(request, response, env, ctx) {
  const url = new URL(request.url);

  if (!env.SIMPLESTATS_API_TOKEN || url.hostname !== env.SIMPLESTATS_HOST || !isPageView(request, response)) {
    return;
  }

  ctx.waitUntil(
    sendPageView(request, url, env).catch((error) => {
      console.error('SimpleStats tracking failed', { error: String(error), path: url.pathname });
    }),
  );
}

/**
 * Follows the rules of the SimpleStats Laravel client: only a browser opening a page counts,
 * never a prefetch, an asset, a redirect or the 404 page.
 */
function isPageView(request, response) {
  const headers = request.headers;

  if (
    request.method !== 'GET' ||
    !headers.has('User-Agent') ||
    isSpeculative(headers) ||
    !isDocumentRequest(headers) ||
    isScriptedBrowser(headers)
  ) {
    return false;
  }

  const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase();
  const isHtml = contentType.startsWith('text/html');

  // Pages must be revalidated on every visit, so a repeat view is answered with a 304, which may
  // come without a Content-Type.
  return response.status === 200 ? isHtml : response.status === 304 && (isHtml || contentType === '');
}

function isSpeculative(headers) {
  return (
    /prefetch|prerender/.test(headers.get('Sec-Purpose') ?? '') ||
    headers.get('Purpose') === 'prefetch' ||
    headers.get('X-Moz') === 'prefetch'
  );
}

// Browsers that send no Sec-Fetch headers (old ones) are judged by what they accept.
function isDocumentRequest(headers) {
  const destination = headers.get('Sec-Fetch-Dest');

  return destination === null ? (headers.get('Accept') ?? '').includes('text/html') : destination === 'document';
}

// Chrome sends Sec-Fetch headers with every request, so a Chrome user agent without them is a script.
function isScriptedBrowser(headers) {
  const chromeVersion = /Chrome\/(\d+)/.exec(headers.get('User-Agent'));

  return chromeVersion !== null && Number(chromeVersion[1]) >= 80 && !headers.has('Sec-Fetch-Mode');
}

/**
 * The Worker keeps no state, so the visitor is sent with every view. SimpleStats stores only the
 * first one of a day, and its answer carries the visitor hash the view has to reference.
 */
async function sendPageView(request, url, env) {
  const now = new Date();

  const visitor = await send(env, 'stats-visitor', {
    ip: request.headers.get('CF-Connecting-IP'),
    // SimpleStats decodes the user agent, as its own client sends it encoded
    user_agent: encodeURIComponent(request.headers.get('User-Agent')),
    track_referer: externalReferer(request.headers.get('Referer'), url),
    ...trackingCodes(url.searchParams),
    page_entry: url.pathname,
    time: `${now.toISOString().slice(0, 19).replace('T', ' ')} +00:00`,
  });

  // a bot or referrer spam is answered without a hash, and has no views
  if (!visitor.visitor_hash) {
    return;
  }

  await send(env, 'stats-views', {
    batch_id: crypto.randomUUID(),
    views: [{ h: visitor.visitor_hash, t: Math.floor(now.getTime() / 60000) * 60, n: 1, p: url.pathname }],
    meta: { mode: 'direct' },
  });
}

function externalReferer(referer, url) {
  const host = bareHost(referer);

  return host !== null && host !== bareHost(url) ? host : null;
}

function bareHost(value) {
  try {
    return new URL(value).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function trackingCodes(params) {
  return Object.fromEntries(
    Object.entries(TRACKING_CODES).map(([field, names]) => [
      field,
      names.map((name) => params.get(name)).find(Boolean) ?? null,
    ]),
  );
}

// One attempt, no retry: a view that SimpleStats does not take is lost.
async function send(env, route, payload) {
  const response = await fetch(new URL(route, env.SIMPLESTATS_API_URL), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.SIMPLESTATS_API_TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`SimpleStats ${route} answered ${response.status}`);
  }

  return response.json();
}
