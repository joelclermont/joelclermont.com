# Blog instructions

Built with [Hugo](https://gohugo.io) (extended, current release) and hosted on Cloudflare Workers with static assets. The theme lives in `themes/nuo` as plain files (it was previously a submodule).

`hugo server` from the repo root builds and serves on http://localhost:1313

To test the contact form Worker locally, run `npm install` once, then `npm run dev` (serves on http://localhost:8787). The development config and `.dev.vars` use Cloudflare's always-pass Turnstile test keys.

## Writing a new post

- `hugo new post/YYYY-MM/blog-post-title.md` to write a new post
- set tags
- set a cover image (look in static/images for available)
- remove author, draft metadata

If you have images, put them in `static/images/blog-post-title`.

## Deploying

Cloudflare Workers Builds deploys on push to master (build command `npm run build`). Other branches get preview URLs.

Hugo is pinned through the `hugo-extended` npm package, so `npm run build` uses the same version locally and in CI. `npm run deploy` builds and deploys from your machine if needed.

Old URL redirects live in `static/_redirects`.

## Analytics

Page views go to our own [SimpleStats](https://simplestats.io) instance at `ss.masteringlaravel.io`. The pages carry no script: the Worker (`worker/simplestats.js`) forwards each request it serves for `SIMPLESTATS_HOST` to `POST stats-hit` of the [Ingest API](https://simplestats.io/docs/ingest-api.html) after the visitor has their response. It sends one call per request, with the URL, the method, the status and content type of the response, the IP, the user agent and eight request headers. The code follows the [Cloudflare Workers guide](https://simplestats.io/docs/cloudflare-workers.html) of SimpleStats. The server needs SimpleStats 7.17.0 or later.

- `SIMPLESTATS_API_TOKEN` is the API token of the joelclermont.com project in SimpleStats, stored as a Worker secret (`npx wrangler secret put SIMPLESTATS_API_TOKEN`). Nothing is sent without it, which is what keeps `npm run dev` quiet. Do not add it to `.dev.vars`.
- `SIMPLESTATS_API_URL` and `SIMPLESTATS_HOST` are in `wrangler.jsonc`. Only requests for `SIMPLESTATS_HOST` are forwarded, so preview URLs do not report.

SimpleStats decides whether a request is a page view, with the same rules as its Laravel client, so the Worker holds no tracking rules. Only a browser opening a page counts: no prefetch, redirect, 404 page, feed or asset. SimpleStats also drops bots. A reload counts as another view of the page, and never as another visitor.

Every request for `SIMPLESTATS_HOST` that reaches the Worker causes one API call, including a request that is not a page view. The one exception is a contact form submission, which is not forwarded.

A failed call is logged in Workers Logs ("SimpleStats tracking failed") and is not retried. If the request was a page view, that view is lost. The log line can also appear for a request that was never a page view, for example a URL that the API rejects with status 422.

`run_worker_first` in `wrangler.jsonc` sends every request through the Worker except the asset folders. The files and folders excluded there never reach the Worker and cause no API call. Add a new top-level asset folder to that list, so its files keep being served without running the Worker.
