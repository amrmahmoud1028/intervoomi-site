# Intervoomi website

The public site at intervoomi.com, served by Cloudflare Workers (static assets).

- `site/` holds every page and file that gets published.
- `wrangler.jsonc` tells Cloudflare where the files are and to use `site/404.html` for missing pages.

Pushing to `main` deploys automatically once the repository is connected in Cloudflare (Workers & Pages → intervoomi → Settings → Builds).
