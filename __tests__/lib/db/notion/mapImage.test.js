/** @jest-environment node */

import { mapNotionImage } from '@/lib/db/notion/mapImage'

jest.mock('@/blog.config', () => ({
  __esModule: true,
  default: { NOTION_HOST: 'https://cdn.mcoi.top' }
}))

const id = '11111111-2222-3333-4444-555555555555'
const fileId = '77777777-8888-9999-aaaa-bbbbbbbbbbbb'
const attachment = `attachment:${fileId}:cover photo.png`
const path = `/image/${encodeURIComponent(attachment)}?table=block&id=${id}`

test('maps a signed Notion file URL to a stable attachment path', () => {
  const signedFile = `https://file.notion.com/f/f/${id}/${fileId}/cover%20photo.png?expirationTimestamp=1&signature=example`
  expect(mapNotionImage(signedFile, { id })).toBe(`https://cdn.mcoi.top${path}`)
})

test('maps existing Notion image paths and stock covers to the configured proxy', () => {
  expect(mapNotionImage(`https://www.notion.so${path}`, { id })).toBe(`https://cdn.mcoi.top${path}`)
  expect(mapNotionImage('/images/page-cover/cover.png', { id })).toBe('https://cdn.mcoi.top/images/page-cover/cover.png')
})

test('preserves external image URLs and Notion icons outside the proxy paths', () => {
  const external = 'https://images.example.org/picx.png'
  expect(mapNotionImage(external, { id, type: 'bookmark' })).toBe(external)
  expect(mapNotionImage('/icons/document.svg', { id })).toBe('https://www.notion.so/icons/document.svg')
})

test('only sends an existing upload URL through the proxy with a usable block ID', () => {
  const unsigned = `https://www.notion.so/image/${encodeURIComponent(attachment)}`
  expect(mapNotionImage(unsigned)).toBe(unsigned)
  const mapped = new URL(mapNotionImage(unsigned, { id }))
  expect(mapped.origin).toBe('https://cdn.mcoi.top')
  expect(mapped.searchParams.get('id')).toBe(id)
})
