import BLOG from '@/blog.config'
import {
  isNotionId,
  isNotionImagePath,
  parseHttpsUrl
} from '@/cloudflare/notion-image-proxy/source.mjs'

const notionImageOrigin = parseHttpsUrl(BLOG.NOTION_HOST)?.origin

function parseNotionImage(value) {
  if (typeof value !== 'string') return null
  const url = parseHttpsUrl(value)
  if (!url || url.origin !== notionImageOrigin || !isNotionImagePath(url.pathname)) {
    return null
  }
  if (url.pathname.startsWith('/image/') && !isNotionId(url.searchParams.get('id'))) {
    return null
  }
  return url
}

export function getNotionImageSource(value) {
  const url = parseNotionImage(value)
  if (!url) return null

  const id = url.searchParams.get('id')
  const table = url.searchParams.get('table')
  url.search = ''
  url.hash = ''
  if (id) url.searchParams.set('id', id)
  if (table) url.searchParams.set('table', table)
  return [url.pathname, url.href]
}

export function getNotionImageMirror(value, mirrors) {
  if (!mirrors) return null
  const url = parseNotionImage(value)
  return url ? mirrors[url.pathname] || null : null
}
