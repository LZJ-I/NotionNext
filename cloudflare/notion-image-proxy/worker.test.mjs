import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from './worker.mjs'

const id = '11111111-2222-3333-4444-555555555555'
const path = `/image/${encodeURIComponent(`attachment:${id}:cover.png`)}?id=${id}&table=block`
const request = new Request(`https://cdn.example.com${path}`, {
  headers: { Cookie: 'private-cookie', Authorization: 'Bearer private-token' }
})

function mockCache(t) {
  const cache = new Map()
  const jobs = []
  const previous = globalThis.caches
  globalThis.caches = {
    default: {
      match: async key => cache.get(key.url)?.clone(),
      put: async (key, response) => cache.set(key.url, response)
    }
  }
  t.after(() => { globalThis.caches = previous })
  const ctx = { waitUntil: job => jobs.push(job) }
  return { cache, ctx, jobs }
}

test('serves and caches a public image from a verified Notion redirect', async t => {
  const { ctx, jobs } = mockCache(t)
  const calls = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'manual')
    assert.equal(new Headers(options.headers).has('Cookie'), false)
    assert.equal(new Headers(options.headers).has('Authorization'), false)
    if (url.hostname === 'www.notion.so') {
      return new Response(null, {
        status: 307,
        headers: { Location: `https://app.notion.com${path}` }
      })
    }
    assert.equal(url.hostname, 'app.notion.com')
    return new Response('contents', {
      headers: { 'Content-Type': 'image/png', 'Set-Cookie': 'upstream=value' }
    })
  })

  const miss = await worker.fetch(request, {}, ctx)
  assert.equal(miss.headers.get('X-Notion-Image-Proxy-Cache'), 'MISS')
  assert.equal(miss.headers.get('Set-Cookie'), null)
  assert.equal(miss.headers.get('Content-Type'), 'image/png')
  assert.equal(await miss.text(), 'contents')
  await Promise.all(jobs)

  const hit = await worker.fetch(request, {}, ctx)
  assert.equal(hit.headers.get('X-Notion-Image-Proxy-Cache'), 'HIT')
  assert.equal(calls.mock.callCount(), 2)
})

test('rejects an external redirect without making another request', async t => {
  const { cache, ctx } = mockCache(t)
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 302,
    headers: { Location: 'https://example.org/photo.png' }
  }))

  const response = await worker.fetch(request, {}, ctx)
  assert.equal(response.status, 502)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  assert.equal(calls.mock.callCount(), 1)
  assert.equal(cache.size, 0)
})

test('rejects a non-image success response and arbitrary source URLs', async t => {
  const { cache, ctx } = mockCache(t)
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response('<html></html>', {
    headers: { 'Content-Type': 'text/html' }
  }))

  assert.equal((await worker.fetch(request, {}, ctx)).status, 502)
  const external = new Request(`https://cdn.example.com/image/${encodeURIComponent('https://example.org/photo.png')}?id=${id}`)
  assert.equal((await worker.fetch(external, {}, ctx)).status, 404)
  assert.equal(calls.mock.callCount(), 1)
  assert.equal(cache.size, 0)
})
