import { build } from 'esbuild'
import { rmSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, cpSync } from 'node:fs'
import initSqlJs from 'sql.js'
import { openCatalog } from './src/catalog.js'
import table from './db/table.json' with { type: 'json' }
import data from './db/catalog.json' with { type: 'json' }
import assert from 'node:assert/strict'
const { url, key } = JSON.parse(readFileSync('db/cloud.json', 'utf8'))
if (
  !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) &&
  !(url === 'http://127.0.0.1:54321' && !process.env.CI)
)
  throw Error('Invalid Supabase origin')
if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) throw Error('Only publishable Supabase keys may be bundled')
const catalog = openCatalog(await initSqlJs(), table, data)
assert.deepEqual(catalog.dump(), data, 'Database must round-trip without changes')
rmSync('dist', { recursive: true, force: true })
mkdirSync('dist')
writeFileSync('dist/catalog.sqlite', catalog.export())
catalog.close()
cpSync('assets', 'dist/assets', { recursive: true })
copyFileSync('node_modules/sql.js/dist/sql-wasm-browser.wasm', 'dist/sql-wasm-browser.wasm')
for (const part of ['latin', 'cyrillic'])
  copyFileSync(
    'node_modules/@fontsource-variable/manrope/files/manrope-' + part + '-wght-normal.woff2',
    'dist/' + part + '.woff2',
  )
for (const name of ['lucide', 'sql.js', '@fontsource-variable/manrope', '@supabase/supabase-js'])
  copyFileSync('node_modules/' + name + '/LICENSE', 'dist/' + name.split('/').at(-1) + '-LICENSE.txt')
const result = await build({
  define: { SUPABASE_URL: JSON.stringify(url), SUPABASE_PUBLISHABLE_KEY: JSON.stringify(key) },
  entryPoints: ['src/app.js'],
  outdir: 'dist',
  entryNames: 'app-[hash]',
  bundle: true,
  external: ['*.woff2', '*.jpg', '*.svg'],
  minify: true,
  metafile: true,
})
let html = readFileSync('src/index.html', 'utf8').replace('__CATALOG_ORIGIN__', url)
for (const path of Object.keys(result.metafile.outputs))
  html = html.replace('app.' + path.split('.').at(-1), path.slice(5))
writeFileSync('dist/index.html', html)
writeFileSync('dist/.nojekyll', '')
