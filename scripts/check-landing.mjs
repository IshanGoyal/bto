// Run against a hosted build with Chrome. Hold both APIs until the page is usable.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const origin = process.argv[2] || 'https://p99.fyi'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: 820 },
      serviceWorkers: 'block',
    })
    const hold = Promise.withResolvers()
    const requested = new Set()
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      requested.add(path)
      await hold.promise
      if (path === '/api/v1/session')
        return route.fulfill({ json: { authenticated: false, cloud: true } })
      return route.fulfill({
        json: {
          sectors: [{ id: 'ai', name: 'Artificial intelligence' }],
          counts: { ai: 12 },
          people: [],
          total: 12,
        },
      })
    })
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' })
      const search = page.locator('.home-search input')
      await search.waitFor({ timeout: 5000 })
      assert.equal(await page.locator('.home-fields button').count(), 4)
      assert.doesNotMatch(
        await page.locator('body').innerText(),
        /Opening workspace|Loading|Sign in/
      )
      await search.fill('robotics')
      assert(requested.has('/api/v1/session'))
      assert(!requested.has('/api/v1/directory'))
      hold.resolve()
      await page.getByText('12 people', { exact: true }).first().waitFor({ timeout: 5000 })
      assert.equal(await search.inputValue(), 'robotics')
      assert(await search.evaluate((el) => document.activeElement === el))
      console.log('Home usable before session and search responses at width', width)
    } finally {
      hold.resolve()
      await page.close()
    }
  }
} finally {
  await browser.close()
}
