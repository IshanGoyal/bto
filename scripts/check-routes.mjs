// Read-only production smoke test. Run with Node 22 and Chrome installed.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const origin = 'https://p99.fyi'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: 820 },
      serviceWorkers: 'block',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    page.on('request', (r) => {
      const path = new URL(r.url()).pathname
      if (['/directory.json', '/api/v1/directory', '/api/v1/owner-reviews'].includes(path))
        errors.push('Guest requested ' + path)
    })
    const active = async (name) => {
      await page.locator('nav a[aria-current="page"]').filter({ hasText: name }).waitFor()
      assert.equal(await page.locator('dialog.explorer-login[open]').count(), 0)
      assert(await page.locator('.ex-page').evaluate((el) => el.scrollWidth <= el.clientWidth))
    }
    const visit = async (path) => {
      const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
      assert.equal(response.status(), 200)
      assert.equal(new URL(page.url()).origin, origin)
    }
    const person = page.locator('.ex-person').first()
    const profile = page.locator('dialog.ex-profile[open]')
    await page.goto('https://www.p99.fyi/people?q=Stripe', { waitUntil: 'domcontentloaded' })
    await active('People')
    assert.equal(page.url(), origin + '/people?q=Stripe')
    await person.waitFor()
    await visit('/#explore?view=Companies')
    await active('Companies')
    assert.equal(page.url(), origin + '/companies')
    await page.locator('.ex-companies button').first().click()
    await active('People')
    assert.match(page.url(), /\/people\?team=/)
    await person.click()
    await profile.waitFor()
    const shared = new URL(page.url())
    assert(shared.searchParams.get('id'))
    assert.deepEqual([...shared.searchParams.keys()].sort(), ['id', 'team'])
    await page.reload({ waitUntil: 'domcontentloaded' })
    await profile.waitFor()
    await page.goBack()
    await profile.waitFor({ state: 'hidden' })
    await page.goForward()
    await profile.waitFor()
    await page.keyboard.press('Escape')
    await profile.waitFor({ state: 'hidden' })
    await visit('/people?id=' + encodeURIComponent(shared.searchParams.get('id')))
    await profile.waitFor()
    await page.getByRole('button', { name: 'Close profile' }).click()
    await page.waitForURL(origin + '/people')
    await visit('/networks')
    await active('Networks')
    await page.locator('.ex-network').first().click()
    await person.waitFor()
    assert.match(page.url(), /\/people\?group=/)
    await visit('/people')
    await active('People')
    const input = page.locator('input:visible').first()
    await input.fill('C++ & ML')
    await page.waitForURL(origin + '/people?q=C%2B%2B+%26+ML')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await input.waitFor()
    assert.equal(await input.inputValue(), 'C++ & ML')
    await input.fill('Stripe')
    await person.waitFor()
    await visit('/')
    await active('Home')
    await person.waitFor()
    await input.fill('Stripe')
    await input.press('Enter')
    await page.waitForURL(origin + '/people?q=Stripe')
    await person.waitFor()
    await visit('/workspace')
    await page.locator('dialog.explorer-login[open]').waitFor()
    assert.deepEqual(errors, [])
    if (width === 1280) {
      const checks = await page.evaluate(async () => {
        const results = {}
        for (const path of [
          '/api/v1/directory',
          '/api/v1/owner-reviews',
          '/directory.json',
          '/manifest.webmanifest',
        ]) {
          const response = await fetch(path, { credentials: 'omit', cache: 'no-store' })
          if (path === '/manifest.webmanifest') results[path] = (await response.json()).start_url
          else {
            results[path] = response.status
            await response.body?.cancel()
          }
        }
        return results
      })
      assert.deepEqual(checks, {
        '/api/v1/directory': 401,
        '/api/v1/owner-reviews': 401,
        '/directory.json': 404,
        '/manifest.webmanifest': '/',
      })
    }
    await page.close()
    console.log('Passed guest navigation and owner gate at width', width)
  }
} finally {
  await browser.close()
}
