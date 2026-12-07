import {
  isNotionId,
  isNotionImagePath,
  isNotionImageRedirect,
  NOTION_ORIGIN,
  parseHttpsUrl
} from './source.mjs'

const EDGE_TTL_SECONDS = 60 * 60 * 24 * 7
const BROWSER_TTL_SECONDS = 60 * 60 * 24
const MAX_REDIRECTS = 6
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)

    if (!isNotionImagePath(url.pathname) ||
      (url.pathname.startsWith('/image/') && !isNotionId(url.searchParams.get('id')))) {
      return errorResponse(404, 'Not found')
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed')
    }

    const cache = caches.default
    const cacheKey = new Request(request.url, { method: 'GET' })
    const cached = await cache.match(cacheKey)
    if (cached) {
      const hitHeaders = new Headers(cached.headers)
      hitHeaders.set('X-Notion-Image-Proxy-Cache', 'HIT')
      return new Response(request.method === 'HEAD' ? null : cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: hitHeaders
      })
    }

    const upstreamUrl = new URL(NOTION_ORIGIN)
    upstreamUrl.pathname = url.pathname
    upstreamUrl.search = url.search
    const response = await fetchNotionImage(upstreamUrl).catch(() => null)
    if (!response) return errorResponse(502, 'Notion image unavailable')

    if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('image/')) {
      await response.body?.cancel()
      const status = [401, 403, 404, 410].includes(response.status) ? 404 : 502
      return errorResponse(status, 'Notion image unavailable')
    }

    const headers = new Headers()
    for (const name of ['content-type', 'content-length', 'content-encoding', 'etag', 'last-modified']) {
      const value = response.headers.get(name)
      if (value) headers.set(name, value)
    }
    headers.set(
      'Cache-Control',
      `public, max-age=${BROWSER_TTL_SECONDS}, s-maxage=${EDGE_TTL_SECONDS}`
    )
    headers.set('X-Notion-Image-Proxy', '1')
    headers.set('X-Notion-Image-Proxy-Cache', 'MISS')
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")

    const proxied = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    })
    if (request.method === 'HEAD') {
      await proxied.body?.cancel()
      return new Response(null, proxied)
    }
    ctx.waitUntil(cache.put(cacheKey, proxied.clone()).catch(() => {}))
    return proxied
  }
}

function errorResponse(status, body) {
  return new Response(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function fetchNotionImage(url) {
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
      }
    })
    if (!REDIRECT_STATUSES.has(response.status)) return response

    const location = response.headers.get('location')
    const next = location && parseHttpsUrl(location, url)
    await response.body?.cancel()
    if (!next || !isNotionImageRedirect(next)) return null
    url = next
  }
  return null
}
