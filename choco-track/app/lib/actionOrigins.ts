// Hosts allowed to submit actions (React Router 7.18.3+ compares the Origin header with the request URL, and behind
// Caddy the app sees plain http, so the public https origin has to be listed). Kept as narrow as possible:
// the production host, plus the host of SHOPIFY_APP_URL (the dev tunnel under `shopify app dev`). No wildcards.

export const PRODUCTION_HOST = 'chocotrack.franson.nyc';

export function actionOrigins(env: { readonly SHOPIFY_APP_URL?: string }): readonly string[] {
  const hosts = [PRODUCTION_HOST];
  try {
    if (env.SHOPIFY_APP_URL) {
      const { host } = new URL(env.SHOPIFY_APP_URL);
      if (host && !hosts.includes(host)) return [...hosts, host];
    }
  } catch {
    // A malformed value just means no extra host; the production host is still allowed.
  }
  return hosts;
}
