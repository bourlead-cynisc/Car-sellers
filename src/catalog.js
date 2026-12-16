export const refs = {
  brands: ['brand_id', 'Марка', 'Марки'],
  engine_types: ['engine_type_id', 'Двигатель', 'Двигатели'],
  transmission_types: ['transmission_type_id', 'Коробка передач', 'Коробки передач'],
  body_types: ['body_type_id', 'Кузов', 'Кузова'],
}
const keys = Object.keys(refs)
const columns = ['name', ...keys.map((k) => refs[k][0]), 'year', 'price', 'volume']
const limits = { year: [1886, 2100], price: [0, 999999999999.99], volume: [0.01, 999.99] }
export function checkTable({ name, title }) {
  if (
    typeof name !== 'string' ||
    !/^[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё0-9_]{0,62}$/u.test(name) ||
    new TextEncoder().encode(name).length > 63 ||
    name.toLowerCase().startsWith('sqlite_') ||
    keys.includes(name.toLowerCase())
  )
    throw Error(
      'Имя таблицы должно начинаться с буквы. Допускаются русские и латинские буквы, цифры и подчёркивания, до 63 байт. Имена справочников и префикс sqlite_ заняты.',
    )
  if (typeof title !== 'string' || !title.trim() || title.length > 70) throw Error('Проверьте заголовок.')
}
export function normalize(value) {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > 120)
    throw Error('Длина названия должна быть от 1 до 120 символов.')
  return value.trim()
}
export function number(key, raw) {
  if (raw == null || String(raw).trim() === '') return null
  const s = String(raw).trim().replace(',', '.')
  const [min, max] = limits[key]
  if (!(key === 'year' ? /^\d{4}$/ : /^\d+(\.\d{1,2})?$/).test(s) || +s < min || +s > max)
    throw Error('Допустимый диапазон от ' + min + ' до ' + max + '.')
  return +s
}
export function openCatalog(SQL, table, source) {
  checkTable(table)
  const cars = '"' + table.name + '"'
  const snapshot = source instanceof Uint8Array
  const db = new SQL.Database(snapshot ? source : undefined)
  const query = (sql, params = []) => {
    const stmt = db.prepare(sql)
    try {
      stmt.bind(params)
      const rows = []
      while (stmt.step()) rows.push(stmt.getAsObject())
      return rows
    } finally {
      stmt.free()
    }
  }
  const addRef = (key, name, id = null) => {
    if (!keys.includes(key)) throw Error('Неизвестный справочник.')
    const value = normalize(name)
    if (query('SELECT id FROM ' + key + ' WHERE fold(name)=fold(?)', [value]).length)
      throw Error('Такое значение уже есть в справочнике.')
    db.run('INSERT INTO ' + key + ' (id, name) VALUES (?, ?)', [id, value])
  }
  const addCar = (row, id = null) => {
    const args = columns.map((k) => {
      if (k === 'name') return normalize(row[k])
      if (k in limits) return number(k, row[k])
      if (!Number.isSafeInteger(+row[k]) || +row[k] <= 0) throw Error('Заполните все справочники.')
      return +row[k]
    })
    db.run('INSERT INTO ' + cars + ' (id,' + columns.join(',') + ') VALUES (?,?,?,?,?,?,?,?,?)', [
      id,
      ...args,
    ])
  }
  try {
    db.run('PRAGMA foreign_keys=ON')
    db.create_function('fold', (s) => String(s).toLowerCase())
    if (!snapshot) {
      db.run('BEGIN')
      for (const key of keys) {
        db.run(
          'CREATE TABLE ' +
            key +
            ' (id INTEGER PRIMARY KEY CHECK(id>0), name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 120)) STRICT',
        )
        for (const r of source[key]) addRef(key, r.name, r.id)
      }
      const fks = keys.map(
        (k) => refs[k][0] + ' INTEGER NOT NULL REFERENCES ' + k + '(id) ON DELETE RESTRICT',
      )
      db.run(
        'CREATE TABLE ' +
          cars +
          ' (id INTEGER PRIMARY KEY CHECK(id>0), name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120), ' +
          fks.join(',') +
          ', year INTEGER CHECK(year BETWEEN 1886 AND 2100), price REAL CHECK(price BETWEEN 0 AND 999999999999.99), volume REAL CHECK(volume BETWEEN 0.01 AND 999.99)) STRICT',
      )
      for (const r of source.cars) addCar(r, r.id)
      db.run('COMMIT')
    }
    query('SELECT id FROM ' + cars + ' LIMIT 1')
    if (query('PRAGMA foreign_key_check').length) throw Error('Нарушена целостность базы.')
  } catch (e) {
    db.close()
    throw e
  }
  function search(filter = {}, sort = 'id', desc = false) {
    const where = ['1=1'],
      args = []
    const text = filter.q?.trim()
    if (text) {
      where.push("instr(fold(b.name || ' ' || c.name),fold(?)) > 0")
      args.push(text)
    }
    for (const [col] of Object.values(refs)) {
      if (filter[col]) {
        where.push('c.' + col + '=?')
        args.push(+filter[col])
      }
    }
    for (const col of Object.keys(limits)) {
      const [a, b] = ['min', 'max'].map((x) => number(col, filter[x + '_' + col]))
      if (a !== null && b !== null && a > b) throw Error('Нижняя граница больше верхней.')
      if (a !== null) {
        where.push('c.' + col + '>=?')
        args.push(a)
      }
      if (b !== null) {
        where.push('c.' + col + '<=?')
        args.push(b)
      }
    }
    const order = new Map([
      ['id', 'c.id'],
      ['name', "fold(b.name || ' ' || c.name)"],
      ['year', 'c.year'],
      ['price', 'c.price'],
    ])
    return query(
      'SELECT c.*, b.name AS brand, e.name AS engine, t.name AS gearbox, y.name AS body FROM ' +
        cars +
        ' c JOIN brands b ON b.id=c.brand_id JOIN engine_types e ON e.id=c.engine_type_id JOIN transmission_types t ON t.id=c.transmission_type_id JOIN body_types y ON y.id=c.body_type_id WHERE ' +
        where.join(' AND ') +
        ' ORDER BY ' +
        (order.get(sort) || 'c.id') +
        (desc ? ' DESC' : ' ASC') +
        ' NULLS LAST, c.id',
      args,
    )
  }
  function entries(key) {
    if (!keys.includes(key)) throw Error('Неизвестный справочник.')
    return query(
      'SELECT r.*, count(c.id) AS used FROM ' +
        key +
        ' r LEFT JOIN ' +
        cars +
        ' c ON c.' +
        refs[key][0] +
        '=r.id GROUP BY r.id ORDER BY fold(r.name)',
    )
  }
  function remove(key, id) {
    if (!keys.includes(key) && key !== 'cars') throw Error('Таблица не найдена.')
    try {
      db.run('DELETE FROM ' + (key === 'cars' ? cars : key) + ' WHERE id=?', [id])
    } catch (e) {
      if (/FOREIGN KEY/.test(e.message)) throw Error('Значение используется в каталоге.')
      throw e
    }
    if (!db.getRowsModified()) throw Error('Запись уже удалена.')
  }
  const dump = () =>
    Object.fromEntries(
      [...keys, 'cars'].map((k) => [k, query('SELECT * FROM ' + (k === 'cars' ? cars : k) + ' ORDER BY id')]),
    )
  return { search, entries, addCar, addRef, remove, dump, export: () => db.export(), close: () => db.close() }
}
