import { type NextRequest } from 'next/server'
import { contentSecurityPolicy } from '@/lib/csp'
import { updateSession } from '@/lib/supabase/middleware'

export async function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(`'nonce-${btoa(crypto.randomUUID())}'`)
  // Next.js reads the nonce from the request and puts it on its own scripts.
  // That happens while rendering, so a page built ahead of time would not work.
  request.headers.set('Content-Security-Policy', policy)
  const response = await updateSession(request)
  response.headers.set('Content-Security-Policy', policy)
  return response
}

export const config = {
  // sw.js and offline MUST stay excluded. A service worker script served behind
  // a redirect is rejected by the browser outright ("The script resource is
  // behind a redirect, which is disallowed"), so routing /sw.js through the auth
  // redirect stops the worker registering at all — which silently disables web
  // push too, since push requires a registered worker. /offline is the worker's
  // navigation fallback and is fetched with no session by definition.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icons|sw.js|offline|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
