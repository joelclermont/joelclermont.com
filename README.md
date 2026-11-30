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

Page views go to our own [SimpleStats](https://simplestats.io) instance at `ss.masteringlaravel.io`. The pages carry no script: the Worker (`worker/simplestats.js`) reports each page request to the [Ingest API](https://simplestats.io/docs/ingest-api.html) after the visitor has their response.

- `SIMPLESTATS_API_TOKEN` is the API token of the joelclermont.com project in SimpleStats, stored as a Worker secret (`npx wrangler secret put SIMPLESTATS_API_TOKEN`). Nothing is sent without it, which is what keeps `npm run dev` quiet. Do not add it to `.dev.vars`.
- `SIMPLESTATS_API_URL` and `SIMPLESTATS_HOST` are in `wrangler.jsonc`. Only requests for `SIMPLESTATS_HOST` are counted, so preview URLs do not report.

Only a browser opening a page counts: no prefetch, redirect, 404 page, feed or asset. SimpleStats itself drops bots. A reload counts as another view of the page, and never as another visitor.

If SimpleStats does not answer, the failure is logged in Workers Logs ("SimpleStats tracking failed") and that view is lost.

`run_worker_first` in `wrangler.jsonc` sends every request through the Worker except the asset folders. Add a new top-level asset folder to that list, so its files keep being served without running the Worker.
