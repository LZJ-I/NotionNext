/** @jest-environment node */

import { getNotionImageMirror, getNotionImageSource } from '@/lib/db/notion/imageMirrors'
import {
  getNotionPostImageSources,
  isPublicImageSyncPost,
  selectNotionImageMirrors
} from '@/lib/db/notion/imageSync.server'

jest.mock('@/blog.config', () => ({
  __esModule: true,
  default: { NOTION_HOST: 'https://cdn.mcoi.top' }
}))
jest.mock('@/lib/cache/cache_manager', () => ({
  getOrSetDataWithCustomCache: (_key, _ttl, read) => read()
}))

const articleId = '11111111-2222-3333-4444-555555555555'
const imageId = '77777777-8888-9999-aaaa-bbbbbbbbbbbb'
const file = 'attachment:bbbbbbbb-cccc-dddd-eeee-ffffffffffff:photo.png'
const key = `/image/${encodeURIComponent(file)}`
const original = `https://cdn.mcoi.top${key}?id=${imageId}&table=block`
const mirror = `https://cdn.jsdmirror.com/gh/LZJ-I/picx-images-hosting@${'a'.repeat(40)}/images/notion-sync/${'b'.repeat(64)}.png`
const post = { id: articleId, slug: 'article/photo', type: 'Post', status: 'Published' }

test('IDs and size parameters identify different views of the same Notion image', () => {
  const variant = `${original}&width=800&cache=v2&t=1`
  expect(getNotionImageSource(variant)).toEqual([key, original])
  expect(getNotionImageMirror(variant, { [key]: mirror })).toBe(mirror)
  expect(getNotionImageMirror(original.replace('cdn.mcoi.top', 'example.org'), { [key]: mirror })).toBeNull()
  expect(getNotionImageSource(`https://cdn.mcoi.top${key}`)).toBeNull()
})

test('the export accepts published articles without a password', () => {
  expect(isPublicImageSyncPost(post)).toBe(true)
  expect(isPublicImageSyncPost({ ...post, status: 'Invisible' })).toBe(false)
  expect(isPublicImageSyncPost({ ...post, password: 'hash' })).toBe(false)
  expect(isPublicImageSyncPost({ ...post, slug: 'https://example.org' })).toBe(false)
  expect(isPublicImageSyncPost({ ...post, type: 'Page' })).toBe(false)
})

test('exports covers and visible attachment blocks while skipping foreign images and nested pages', () => {
  const cover = 'https://cdn.mcoi.top/images/page-cover/cover.png'
  const recordMap = {
    block: {
      [articleId]: { value: { type: 'page', content: ['column', 'external', 'nested'] } },
      column: { value: { type: 'column', content: [imageId] } },
      [imageId]: { value: { id: imageId, type: 'image', properties: { source: [[file]] } } },
      external: { value: { type: 'image', properties: { source: [['https://example.org/photo.png']] } } },
      nested: { value: { type: 'page', content: ['private-image'] } },
      'private-image': { value: { id: imageId, type: 'image', properties: { source: [[file.replace('photo', 'private')]] } } }
    }
  }

  expect(getNotionPostImageSources({ ...post, pageCover: cover }, recordMap)).toEqual({
    '/images/page-cover/cover.png': cover,
    [key]: original
  })
})

test('selects only manifest URLs pinned to a commit of the configured gallery', async () => {
  const previousUrl = process.env.NOTION_IMAGE_SYNC_MAP_URL
  process.env.NOTION_IMAGE_SYNC_MAP_URL =
    'https://raw.githubusercontent.com/LZJ-I/picx-images-hosting/main/notion-image-map.json'
  const fetch = jest.spyOn(global, 'fetch')
  try {
    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ version: 1, images: { [key]: mirror } })
    })
    expect(await selectNotionImageMirrors([original])).toEqual({ [key]: mirror })

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ version: 1, images: { [key]: mirror.replace('@' + 'a'.repeat(40), '@main') } })
    })
    expect(await selectNotionImageMirrors([original])).toEqual({})

    fetch.mockRejectedValueOnce(new Error('Not available'))
    expect(await selectNotionImageMirrors([original])).toEqual({})
  } finally {
    if (previousUrl === undefined) delete process.env.NOTION_IMAGE_SYNC_MAP_URL
    else process.env.NOTION_IMAGE_SYNC_MAP_URL = previousUrl
    fetch.mockRestore()
  }
})
