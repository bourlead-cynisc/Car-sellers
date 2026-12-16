import { readFileSync } from 'node:fs'
const data = JSON.parse(readFileSync(0, 'utf8'))
const quote = (v) =>
  v == null ? 'NULL' : typeof v === 'string' ? "'" + v.replaceAll("'", "''") + "'" : String(v)
for (const name of ['brands', 'engine_types', 'transmission_types', 'body_types', 'cars']) {
  const rows = data[name]
  if (!rows.length) continue
  const keys = Object.keys(rows[0])
  if (!keys.every((k) => /^[a-z_]+$/.test(k))) throw Error('Invalid column')
  console.log('insert into public.' + name + ' (' + keys.join(',') + ') overriding system value values')
  console.log(rows.map((r) => '(' + keys.map((k) => quote(r[k])).join(',') + ')').join(',\n') + ';')
  console.log(
    "select setval(pg_get_serial_sequence('public." +
      name +
      "', 'id'), (select max(id) from public." +
      name +
      '));',
  )
}
