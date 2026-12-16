import { test, expect } from '@playwright/test'
import table from '../db/table.json' with { type: 'json' }
import data from '../db/catalog.json' with { type: 'json' }
const button = (page, name) => page.getByRole('button', { name, exact: true })
const click = (page, name) => button(page, name).click()
test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('h1')).toHaveText(table.title)
  await expect(page.locator('#count')).toHaveText(String(data.cars.length))
})
test('search, clear and validate range', async ({ page }) => {
  expect(await page.locator('.wordmark img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0)
  await page.locator('#q').fill('q'.repeat(120))
  await expect(page.locator('#empty')).toBeVisible()
  await click(page, 'Сбросить фильтры')
  await click(page, 'Все фильтры')
  await page.locator('[name=min_year]').fill('2025')
  await page.locator('[name=max_year]').fill('2020')
  await click(page, 'Применить')
  await expect(page.getByRole('alert')).toContainText('граница')
  await page.locator('[name=max_year]').fill('2030')
  await click(page, 'Применить')
  await expect(page.locator('#count')).toHaveText(
    String(data.cars.filter((c) => c.year >= 2025 && c.year <= 2030).length),
  )
})
test('guest requires login, demo CRUD is isolated and escaped', async ({ page }) => {
  await click(page, 'Добавить авто')
  await click(page, 'Открыть деморежим')
  for (const [k, v] of Object.entries({
    brands: 'brand_id',
    body_types: 'body_type_id',
    transmission_types: 'transmission_type_id',
    engine_types: 'engine_type_id',
  })) {
    if (!data[k].length) {
      await expect(page.locator('[name=' + v + '] option')).toHaveCount(1)
      return
    }
    await page.locator('[name=' + v + ']').selectOption({ index: 1 })
  }
  await page.locator('[name=name]').fill('<strong>Demo</strong>')
  await page.locator('[name=price]').fill('222,50')
  await click(page, 'Добавить')
  await expect(page.locator('#count')).toHaveText(String(data.cars.length + 1))
  await expect(page.locator('tbody strong')).toHaveCount(0)
  await page.locator('.car').last().click()
  await expect(page.locator('#heading')).toContainText('<strong>Demo</strong>')
  await click(page, 'Удалить запись')
  await click(page, 'Удалить')
  await expect(page.locator('#count')).toHaveText(String(data.cars.length))
  await click(page, 'Справочники')
  await page.locator('[name=name]').fill('Demo ' + Date.now())
  await click(page, 'Добавить')
  await expect(page.locator('.list .record')).toHaveCount(data.brands.length + 1)
  await page.reload()
  await click(page, 'Справочники')
  await expect(page.locator('.list .record')).toHaveCount(data.brands.length)
})
test('GitHub API contract, Unicode save, SHA conflict and logout', async ({ page }) => {
  const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64')
  let saves = 0
  await page.route('https://api.github.com/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (req.method() === 'PUT') {
      const body = req.postDataJSON()
      expect(body.sha).toBe(saves ? 'second' : 'first')
      expect(JSON.parse(Buffer.from(body.content, 'base64')).brands.at(-1).name).toContain('Тест')
      if (saves++) return route.fulfill({ status: 409, json: {} })
      return route.fulfill({ json: { content: { sha: 'second' }, commit: { sha: 'abcdef123' } } })
    }
    const json =
      path === '/user'
        ? { login: 'Tester' }
        : path.endsWith('table.json')
          ? { content: enc(table) }
          : path.endsWith('catalog.json')
            ? { content: enc(data), sha: 'first' }
            : { permissions: { push: true } }
    return route.fulfill({ json })
  })
  await click(page, 'Войти')
  await page.locator('[name=token]').fill('github_pat_mock')
  await click(page, 'Войти через GitHub')
  await click(page, 'Справочники')
  for (const name of ['Тест A', 'Тест Б']) {
    await page.locator('[name=name]').fill(name)
    await click(page, 'Добавить')
  }
  await expect(page.getByRole('alert')).toContainText('Версия')
  await expect(page.locator('.record')).toHaveCount(data.brands.length + 1)
  await click(page, 'Закрыть')
  await click(page, 'Tester')
  await click(page, 'Выйти')
  await expect(button(page, 'Войти')).toBeVisible()
})
test('mobile layout and missing permission', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375)
  await page.route('https://api.github.com/**', (r) => r.fulfill({ json: { permissions: { push: false } } }))
  await click(page, 'Войти')
  await page.locator('[name=token]').fill('github_pat_mock')
  await click(page, 'Войти через GitHub')
  await expect(page.getByRole('alert')).toContainText('Нет прав')
})
