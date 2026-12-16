import test from 'node:test'
import assert from 'node:assert/strict'
import initSqlJs from 'sql.js'
import { openCatalog, refs, number } from '../src/catalog.js'
import data from '../db/catalog.json' with { type: 'json' }
import table from '../db/table.json' with { type: 'json' }
const SQL = await initSqlJs()
const sample = {
  name: 'Focus',
  brand_id: 1,
  body_type_id: 1,
  engine_type_id: 1,
  transmission_type_id: 1,
  year: 2020,
  price: 2500000,
  volume: 2,
}
const fixture = {
  cars: [{ id: 1, ...sample }],
  brands: [{ id: 1, name: 'Ford' }],
  body_types: [{ id: 1, name: 'Универсал' }],
  engine_types: [{ id: 1, name: 'Дизельный' }],
  transmission_types: [{ id: 1, name: 'Автоматическая' }],
}
const fresh = () => openCatalog(SQL, table, fixture)
test('Git data survives SQLite round trip', () => {
  const db = openCatalog(SQL, table, data)
  assert.deepEqual(db.dump(), data)
  const clone = openCatalog(SQL, table, db.export())
  assert.deepEqual(clone.dump(), data)
  clone.close()
  db.close()
})
test('changing the physical table preserves records and keys', () => {
  const config = { ...table, name: 'test_vehicles' }
  const db = openCatalog(SQL, config, fixture)
  const sql = new SQL.Database(db.export())
  assert.equal(sql.exec('SELECT COUNT(*) FROM test_vehicles')[0].values[0][0], 1)
  assert.equal(sql.exec('PRAGMA foreign_key_list(test_vehicles)')[0].values.length, 4)
  assert.throws(() => openCatalog(SQL, { ...table, name: 'brands' }, fixture))
  assert.throws(() => openCatalog(SQL, { ...table, name: 'a;DROP TABLE brands' }, fixture))
  sql.close()
  db.close()
})
test('combined filters, inclusive boundaries and literal search', () => {
  const db = fresh()
  assert.equal(
    db.search({
      q: 'oRd fo',
      min_price: 2500000,
      max_year: 2020,
      min_volume: '2,0',
      body_type_id: 1,
      brand_id: 1,
      engine_type_id: 1,
      transmission_type_id: 1,
    }).length,
    1,
  )
  for (const f of [
    { q: '%' },
    { q: "' OR 1=1 --" },
    { body_type_id: 2 },
    { min_price: 2500001 },
    { min_year: 2021 },
    { max_volume: 1.9 },
  ])
    assert.equal(db.search(f).length, 0)
  assert.throws(() => db.search({ min_year: 2022, max_year: 2020 }))
  db.close()
})
for (const [k, [field]] of Object.entries(refs))
  test('restrict and release ' + k, () => {
    const db = fresh()
    assert.throws(() => db.remove(k, 1), /используется/)
    assert.throws(() => db.addCar({ ...sample, [field]: 2 }), /FOREIGN KEY/)
    db.remove('cars', 1)
    db.remove(k, 1)
    assert.equal(db.entries(k).length, 0)
    db.close()
  })
test('names, Unicode uniqueness, optional fields and sorting', () => {
  const db = fresh()
  assert.throws(() => db.addRef('engine_types', '  ДИЗЕЛЬНЫЙ '))
  assert.throws(() => db.addRef('brands', ' '))
  assert.throws(() => db.addCar({ ...sample, name: 'x'.repeat(121) }))
  db.addCar({ ...sample, volume: null, price: 0, year: 1886, name: ' Test ' })
  assert.equal(db.search({}, 'price')[0].name, 'Test')
  assert.equal(db.search({ min_volume: 1 }).length, 1)
  assert.equal(db.search({}, 'price', true)[0].name, 'Focus')
  db.close()
})
test('ranges, decimal separators and invalid numbers', () => {
  assert.equal(number('price', '1,05'), 1.05)
  assert.equal(number('year', 2100), 2100)
  for (const [k, v] of [
    ['year', 1885],
    ['year', 2101],
    ['year', '2000.5'],
    ['volume', 0],
    ['volume', '1.111'],
    ['price', 'NaN'],
    ['price', -1],
    ['volume', 1000],
  ])
    assert.throws(() => number(k, v))
})
test('mixed case and Cyrillic table names survive serialization', () => {
  for (const name of ['Cars', 'Машины', 'сars', 'cars', 'Авто_2026']) {
    const config = { ...table, name }
    const original = openCatalog(SQL, config, fixture)
    const loaded = openCatalog(SQL, config, original.export())
    assert.deepEqual(loaded.dump(), fixture)
    loaded.close()
    original.close()
  }
  for (const name of ['Brands', 'SQLITE_temp', 'a"b', '1cars', 'я'.repeat(32)])
    assert.throws(() => openCatalog(SQL, { ...table, name }, fixture))
})
