export const NOTION_ORIGIN = 'https://www.notion.so'

const PAGE_HOSTS = new Set([
  'notion.so',
  'www.notion.so',
  'notion.com',
  'www.notion.com',
  'app.notion.com'
])
const SIGNED_FILE_HOSTS = new Set(['file.notion.com', 'file.notion.so'])
const STORAGE_HOSTS = new Set([
  'secure.notion-static.com',
  'prod-files-secure.s3.amazonaws.com',
  'prod-files-secure.s3.us-west-2.amazonaws.com',
  'prod-files-secure.s3-us-west-2.amazonaws.com'
])
const S3_HOSTS = new Set([
  's3.amazonaws.com',
  's3.us-west-2.amazonaws.com',
  's3-us-west-2.amazonaws.com'
])

export function isNotionId(value) {
  return typeof value === 'string' &&
    /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(value)
}

export function parseHttpsUrl(value, base) {
  try {
    const url = new URL(value, base)
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) {
      return url
    }
  } catch {}
  return null
}

function isAttachment(source) {
  const match = /^attachment:([^:]+):[^/\\\x00-\x1f]+$/.exec(source)
  return Boolean(match && isNotionId(match[1]))
}

export function isNotionPageHost(hostname) {
  return PAGE_HOSTS.has(hostname)
}

export function isNotionStorageUrl(url) {
  return STORAGE_HOSTS.has(url.hostname) ||
    (S3_HOSTS.has(url.hostname) &&
      /^\/(?:secure\.notion-static\.com|prod-files-secure)\/.+/.test(url.pathname))
}

export function getStableNotionSource(source) {
  if (isAttachment(source)) return source

  const url = parseHttpsUrl(source)
  if (!url) return null

  if (isNotionStorageUrl(url)) {
    url.search = ''
    url.hash = ''
    return url.href
  }

  if (SIGNED_FILE_HOSTS.has(url.hostname)) {
    const match = /^\/f\/f\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(url.pathname)
    if (match && isNotionId(match[1]) && isNotionId(match[2])) {
      try {
        const attachment = `attachment:${match[2]}:${decodeURIComponent(match[3])}`
        if (isAttachment(attachment)) return attachment
      } catch {}
    }
  }

  return null
}

export function isNotionImagePath(pathname) {
  if (pathname.startsWith('/images/')) return pathname.length > '/images/'.length
  if (!pathname.startsWith('/image/')) return false

  try {
    const source = decodeURIComponent(pathname.slice('/image/'.length))
    if (isAttachment(source)) return true

    const url = parseHttpsUrl(source)
    return Boolean(url && !url.search && !url.hash && isNotionStorageUrl(url))
  } catch {
    return false
  }
}

export function isNotionImageRedirect(url) {
  if (isNotionPageHost(url.hostname)) return isNotionImagePath(url.pathname)

  if (SIGNED_FILE_HOSTS.has(url.hostname)) return url.pathname.startsWith('/f/')

  return url.hostname === 'img.notionusercontent.com' || isNotionStorageUrl(url)
}
