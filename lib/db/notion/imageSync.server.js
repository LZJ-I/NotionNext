import { getOrSetDataWithCustomCache } from '@/lib/cache/cache_manager'
import { parseHttpsUrl } from '@/cloudflare/notion-image-proxy/source.mjs'
import { mapNotionImage } from './mapImage'
import { getNotionImageSource } from './imageMirrors'

export function isPublicImageSyncPost(post) {
  return post?.type === 'Post' &&
    post.status === 'Published' &&
    !post.password &&
    typeof post.slug === 'string' &&
    /^[^:/#?]+(?:\/[^:/#?]+)*$/.test(post.slug)
}

export function getNotionPostImageSources(post, recordMap) {
  const images = [post.pageCover, post.pageCoverThumbnail]
  const remaining = [post.id]
  const visited = new Set()

  while (remaining.length) {
    const id = remaining.pop()
    if (visited.has(id)) continue
    visited.add(id)
    const block = recordMap?.block?.[id]?.value
    if (!block || block.alive === false) continue
    if (id !== post.id && (block.type === 'page' || block.type === 'collection_view_page')) {
      continue
    }
    if (block.type === 'image') {
      const source = block.properties?.source?.[0]?.[0]
      const signed = recordMap.signed_urls?.[id]
      const display = block.format?.display_source
      const image = signed?.includes('file.notion.so') && !signed.includes('.gif')
        ? source
        : signed || source || display
      images.push(mapNotionImage(image, block))
    }
    if (Array.isArray(block.content)) remaining.push(...block.content)
  }

  return Object.fromEntries(images.map(getNotionImageSource).filter(Boolean))
}

export async function selectNotionImageMirrors(sources) {
  const manifestUrl = parseHttpsUrl(process.env.NOTION_IMAGE_SYNC_MAP_URL)
  if (!manifestUrl || manifestUrl.hostname !== 'raw.githubusercontent.com') return {}
  const repoPath = /^\/([\w.-]+\/[\w.-]+)\/[^/]+\/notion-image-map\.json$/.exec(manifestUrl.pathname)
  if (!repoPath) return {}

  const keys = new Set(sources.map(source => getNotionImageSource(source)?.[0]).filter(Boolean))
  if (!keys.size) return {}

  const prefix = `/gh/${repoPath[1]}@`
  const mirrors = await getOrSetDataWithCustomCache('notion-image-sync-map', 60, async () => {
    const response = await fetch(manifestUrl, {
      signal: AbortSignal.timeout(1800),
      redirect: 'error'
    })
    if (!response.ok) return null
    const data = await response.json()
    return data?.version === 1 && data.images && typeof data.images === 'object'
      ? data.images
      : null
  }).catch(() => null)
  if (!mirrors) return {}

  const selected = {}
  for (const key of keys) {
    const mirror = parseHttpsUrl(mirrors[key])
    if (mirror?.hostname === 'cdn.jsdmirror.com' &&
        !mirror.search && !mirror.hash &&
        mirror.pathname.startsWith(prefix) &&
        /^[a-f0-9]{40}\/images\/notion-sync\/[a-f0-9]{64}\.[a-z0-9]+$/.test(mirror.pathname.slice(prefix.length))) {
      selected[key] = mirror.href
    }
  }
  return selected
}
