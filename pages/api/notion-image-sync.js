import BLOG from '@/blog.config'
import { getPostBlocks, getSiteDataByPageId } from '@/lib/db/SiteDataApi'
import { formatNotionBlock } from '@/lib/db/notion/getPostBlocks'
import {
  getNotionPostImageSources,
  isPublicImageSyncPost
} from '@/lib/db/notion/imageSync.server'
import { adapterNotionBlockMap } from '@/lib/utils/notion.util'
import { extractLangId } from '@/lib/utils/pageId'

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.status(405).end()
    return
  }
  if (!process.env.NOTION_IMAGE_SYNC_MAP_URL) {
    res.status(404).end()
    return
  }

  try {
    const from = 'notion-image-sync'
    const pageId = extractLangId(BLOG.NOTION_PAGE_ID.split(',')[0])
    const { allPages, collectionId } = await getSiteDataByPageId({ pageId, from })
    if (!collectionId) {
      res.status(503).end()
      return
    }
    const posts = (allPages || []).filter(isPublicImageSyncPost)
    const { slug } = req.query
    if (slug === undefined) {
      res.json({
        posts: posts.map(post => ({
          slug: post.slug,
          updated: Math.max(
            new Date(post.lastEditedDate ?? 0).getTime() || 0,
            new Date(post.publishDate ?? 0).getTime() || 0
          )
        }))
      })
      return
    }
    const post = posts.find(item => item.slug === slug)
    if (!post) {
      res.status(404).end()
      return
    }

    const raw = await getPostBlocks(post.id, from, { cacheVersion: post.lastEditedDate })
    if (!raw?.block) {
      res.status(503).end()
      return
    }
    const recordMap = adapterNotionBlockMap(raw)
    recordMap.block = formatNotionBlock(recordMap.block)
    if (!recordMap.block?.[post.id]?.value) {
      res.status(503).end()
      return
    }
    res.json({ images: getNotionPostImageSources(post, recordMap) })
  } catch {
    res.status(503).end()
  }
}
