/**
 * The Content-Security-Policy of every page. `inlineScripts` says which inline
 * scripts may run: pages that go through proxy.ts get a nonce made for that one
 * request, so a script injected into the page is blocked by the browser.
 */
export function contentSecurityPolicy(inlineScripts: string): string {
  const development = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  return [
    "default-src 'self'",
    `script-src 'self' ${inlineScripts}${development}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.supabase.co",
    "font-src 'self' data:",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "media-src 'self' blob: https://*.supabase.co",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://claude.ai https://claude.com",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}
