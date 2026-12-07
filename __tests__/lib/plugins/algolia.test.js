/** @jest-environment node */

import BLOG from '@/blog.config'
import algoliasearch from 'algoliasearch'
import {
  checkDataFromAlgolia,
  uploadDataToAlgolia
} from '@/lib/plugins/algolia'

jest.mock('@/blog.config', () => ({
  __esModule: true,
  default: {
    ALGOLIA_APP_ID: 'app',
    ALGOLIA_INDEX: 'articles',
    ALGOLIA_SEARCH_ONLY_APP_KEY: 'search-only',
    ALGOLIA_ADMIN_APP_KEY: null
  }
}))
jest.mock('algoliasearch', () => jest.fn())
jest.mock('@/lib/db/notion/getPageContentText', () => ({
  getPageContentText: () => 'Article body'
}))

test('preview search configuration does not start index writes', async () => {
  await uploadDataToAlgolia({ id: 'published' })
  await checkDataFromAlgolia({ allPages: [{ id: 'draft', status: 'Draft' }] })
  expect(algoliasearch).not.toHaveBeenCalled()
})

test('admin credentials enable the existing article indexing flow', async () => {
  BLOG.ALGOLIA_ADMIN_APP_KEY = 'admin'
  const index = {
    getObject: jest.fn().mockResolvedValue(null),
    saveObject: jest.fn().mockReturnValue({ wait: () => Promise.resolve() })
  }
  algoliasearch.mockReturnValue({ initIndex: () => index })
  await uploadDataToAlgolia({ id: 'published', title: 'Article' })
  expect(algoliasearch).toHaveBeenCalledWith('app', 'admin')
  expect(index.saveObject).toHaveBeenCalledWith(expect.objectContaining({
    objectID: 'published',
    title: 'Article'
  }))
})
