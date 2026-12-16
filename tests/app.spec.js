import { test, expect } from '@playwright/test'
import table from '../db/table.json' with { type: 'json' }
import data from '../db/catalog.json' with { type: 'json' }
import cloud from '../db/cloud.json' with { type: 'json' }
const button = (page, name) => page.getByRole('button', { name, exact: true })
const click = (page, name) => button(page, name).click()
test.beforeEach(async ({ page }) => {
  await page.route(cloud.url + '/**', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/rest/v1/rpc/catalog_snapshot') return route.fulfill({ json: data })
    return route.fulfill({ status: 403, json: { message: 'Blocked during CI' } })
  })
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
async function login(page, name) {
  await click(page, 'Войти')
  await page.getByLabel('Логин').fill(name)
  await page.getByLabel('Пароль').fill('mock-input')
  await click(page.locator('dialog'), 'Войти')
}
function fakeAuth(page, editor) {
  return page.route(cloud.url + '/auth/v1/**', (r) => {
    const req = r.request()
    if (req.url().includes('/logout')) return r.fulfill({ status: 204 })
    expect(req.postDataJSON().email).toBe('tester@carsellers.example.com')
    return r.fulfill({
      json: {
        access_token: 'mock-access',
        refresh_token: 'mock-refresh',
        expires_in: 3600,
        token_type: 'bearer',
        user: {
          id: 'test-editor',
          app_metadata: { catalog_editor: editor },
          user_metadata: { catalog_editor: true },
        },
      },
    })
  })
}
test('password login saves only one new record and sign out clears the session', async ({ page }) => {
  await fakeAuth(page, true)
  const updated = structuredClone(data)
  await page.route(cloud.url + '/rest/v1/rpc/catalog_snapshot', (r) => r.fulfill({ json: updated }))
  let writes = 0
  await page.route(cloud.url + '/rest/v1/brands**', (r) => {
    const req = r.request()
    expect(req.method()).toBe('POST')
    expect(req.postDataJSON()).toEqual({ name: 'Тестовая марка' })
    expect(req.headers().authorization).toBe('Bearer mock-access')
    writes++
    updated.brands.push({ id: 9900, name: 'Тестовая марка' })
    return r.fulfill({ status: 201, json: [{ id: 9900 }] })
  })
  await login(page, 'Tester')
  await expect(page.locator('#login')).toHaveText('tester')
  await click(page, 'Справочники')
  await page.locator('[name=name]').fill('Тестовая марка')
  await click(page, 'Добавить')
  await expect(page.locator('.record')).toHaveCount(data.brands.length + 1)
  expect(writes).toBe(1)
  await click(page, 'Закрыть')
  await click(page, 'tester')
  await click(page, 'Выйти')
  await expect(page.locator('#login')).toHaveText('Войти')
  await click(page, 'Справочники')
  await expect(page.locator('.record')).toHaveCount(data.brands.length + 1)
  await expect(page.locator('#manage')).toBeVisible()
})
test('unprivileged account cannot write, including with editable profile flag', async ({ page }) => {
  await fakeAuth(page, false)
  await login(page, 'tester')
  await expect(page.locator('#login')).toHaveText('tester')
  await expect(page.locator('#status')).toHaveText('Только просмотр')
  await expect(page.locator('#add')).toBeHidden()
  await expect(page.locator('.remove:visible')).toHaveCount(0)
  await click(page, 'Справочники')
  await expect(page.locator('dialog .record').first()).toBeVisible()
  await expect(page.locator('dialog .remove:visible, dialog input[name=name]')).toHaveCount(0)
  await click(page, 'Закрыть')
  await click(page, 'tester')
  await click(page, 'Выйти')
  await expect(page.locator('#login')).toHaveText('Войти')
})
test('mobile layout, wrong password and cleared input', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375)
  await page.route(cloud.url + '/auth/v1/**', (r) =>
    r.fulfill({ status: 400, json: { code: 'invalid_credentials', message: 'Invalid login credentials' } }),
  )
  await login(page, 'tester')
  await expect(page.getByRole('alert')).toContainText('Неверный логин или пароль')
  await expect(page.locator('[name=password]')).toHaveValue('')
})
test('database unavailable shows a clearly labeled snapshot', async ({ page }) => {
  await page.route(cloud.url + '/rest/v1/rpc/catalog_snapshot', (r) =>
    r.fulfill({ status: 403, json: { message: 'Offline' } }),
  )
  await page.reload()
  await expect(page.locator('#status')).toContainText('Нет связи')
  await expect(page.locator('#count')).toHaveText(String(data.cars.length))
})
