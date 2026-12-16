import './style.css'
import initSqlJs from 'sql.js'
import {
  createElement,
  CarFront,
  BookOpen,
  LogIn,
  LogOut,
  Plus,
  Search,
  SlidersHorizontal,
  Trash,
  X,
  ChevronLeft,
  ChevronRight,
  User,
  LockKeyhole,
} from 'lucide'
import { refs, openCatalog } from './catalog.js'
import { connect } from './github.js'
import table from '../db/table.json'

const $ = (s) => document.querySelector(s)
const icons = {
  CarFront,
  BookOpen,
  LogIn,
  LogOut,
  Plus,
  Search,
  SlidersHorizontal,
  Trash,
  X,
  ChevronLeft,
  ChevronRight,
  User,
  LockKeyhole,
}
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const icon = (name) =>
  createElement(icons[name], { width: 18, height: 18, 'aria-hidden': true, 'stroke-width': 1.8 }).outerHTML
const format = new Intl.NumberFormat('ru-RU', { useGrouping: true })
const plural = (n, forms) => n + ' ' + forms[new Intl.PluralRules('ru').select(n)]
const modal = $('dialog')
let SQL,
  db,
  original,
  session,
  filter = {},
  page = 1,
  timer,
  pending = false
const size = 10
const refKeys = Object.keys(refs)
const ranges = { year: 'Год выпуска', price: 'Цена, ₽', volume: 'Объём, л' }
const logos = ['bmw', 'ford', 'hyundai', 'toyota', 'volkswagen']
function logo(brand) {
  const name = brand.toLowerCase()
  return logos.includes(name)
    ? '<img class="' + name + '" alt="" src="assets/' + name + '.png">'
    : icon('CarFront')
}
const options = (key, value, placeholder) =>
  '<option value="">' +
  placeholder +
  '</option>' +
  db
    .entries(key)
    .map(
      (r) =>
        '<option value="' + r.id + '" ' + (r.id == value ? 'selected' : '') + '>' + esc(r.name) + '</option>',
    )
    .join('')
function notify(text) {
  clearTimeout(timer)
  $('#toast').textContent = text
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 4500)
}
function draw() {
  const rows = db.search()
  const brands = db.entries('brands')
  $('#stats').textContent =
    plural(rows.length, { one: 'автомобиль', few: 'автомобиля', many: 'автомобилей' }) +
    '   /   ' +
    plural(brands.length, { one: 'марка', few: 'марки', many: 'марок' })
  $('#brand').innerHTML = options('brands', filter.brand_id, 'Все марки')
  $('#body').innerHTML = options('body_types', filter.body_type_id, 'Все кузова')
  $('#q').value = filter.q || ''
  $('#login').innerHTML = session ? icon('LogOut') + esc(session.login) : icon('LogIn') + 'Войти'
  $('#status').hidden = !session
  $('#status').textContent = session?.save
    ? 'Изменения сохраняются в GitHub отдельными коммитами.'
    : 'Деморежим. Изменения действуют до выхода или перезагрузки.'
  render()
}
function render() {
  const sort = $('#sort').value
  const rows = db.search(filter, sort.replace('-', ''), sort.startsWith('-'))
  const total = Math.ceil(rows.length / size)
  page = Math.max(1, Math.min(page, total))
  const chips = []
  for (const k of refKeys) {
    const col = refs[k][0]
    if (filter[col]) chips.push([col, db.entries(k).find((r) => r.id == filter[col])?.name])
  }
  for (const [k, label] of Object.entries(ranges)) {
    const min = filter['min_' + k],
      max = filter['max_' + k]
    if (min || max) chips.push([k, label + ' ' + (min ? 'от ' + min : '') + (max ? ' до ' + max : '')])
  }
  $('#chips').innerHTML =
    chips
      .map(([key, label]) => '<button data-unset="' + key + '">' + esc(label) + icon('X') + '</button>')
      .join('') + (chips.length || filter.q ? '<button data-unset="all">Сбросить всё</button>' : '')
  $('#count').textContent = rows.length
  $('tbody').innerHTML = rows
    .slice((page - 1) * size, page * size)
    .map((r) => {
      const title = esc(r.brand + ' ' + r.name)
      const engine =
        r.engine === 'Бензиновый'
          ? 'Бензин'
          : r.engine === 'Дизельный'
            ? 'Дизель'
            : r.engine === 'Электрический'
              ? 'Электро'
              : esc(r.engine)
      return (
        '<tr><td><button class="car" data-detail="' +
        r.id +
        '"><span class="logo">' +
        logo(r.brand) +
        '</span>' +
        title +
        '</button></td>' +
        '<td>' +
        (r.year ?? '—') +
        '</td><td>' +
        esc(r.body) +
        '</td><td>' +
        engine +
        (r.volume ? ' · ' + r.volume.toLocaleString('ru', { minimumFractionDigits: 1 }) + ' л' : '') +
        '</td>' +
        '<td>' +
        esc(r.gearbox) +
        '</td><td>' +
        (r.price == null ? '—' : format.format(r.price) + ' ₽') +
        '</td>' +
        '<td><button class="remove" data-delete="' +
        r.id +
        '" aria-label="Удалить ' +
        title +
        '">' +
        icon('Trash') +
        '</button></td></tr>'
      )
    })
    .join('')
  $('#empty').hidden = !!rows.length
  $('#pages').innerHTML =
    total <= 1
      ? ''
      : '<span>' +
        ((page - 1) * size + 1) +
        '–' +
        Math.min(page * size, rows.length) +
        ' из ' +
        rows.length +
        '</span>' +
        '<button aria-label="Назад" data-page="' +
        (page - 1) +
        '" ' +
        (page === 1 ? 'disabled' : '') +
        '>' +
        icon('ChevronLeft') +
        '</button>' +
        Array.from({ length: total }, (_, i) => i + 1)
          .filter((n) => total <= 5 || Math.abs(n - page) <= 1)
          .map(
            (n) =>
              '<button data-page="' + n + '" class="' + (n === page ? 'active' : '') + '">' + n + '</button>',
          )
          .join('') +
        '<button aria-label="Далее" data-page="' +
        (page + 1) +
        '" ' +
        (page === total ? 'disabled' : '') +
        '>' +
        icon('ChevronRight') +
        '</button>'
}
function reset() {
  filter = {}
  page = 1
  draw()
}
function dialog(title, content, submit, handler, back) {
  modal.innerHTML =
    '<div class="head"><h2 id="heading">' +
    esc(title) +
    '</h2><button type="button" class="close" aria-label="Закрыть">' +
    icon('X') +
    '</button></div><form>' +
    content +
    '<div role="alert"></div>' +
    (submit
      ? '<div class="actions"><button type="button" class="cancel">Отмена</button><button type="submit" class="primary">' +
        submit +
        '</button></div>'
      : '') +
    '</form>'
  const form = $('dialog form')
  $('.close').onclick = () => modal.close()
  if (submit) $('.cancel').onclick = back || (() => modal.close())
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (pending || !handler) return
    const values = Object.fromEntries(new FormData(form))
    const error = $('dialog [role=alert]')
    error.textContent = ''
    pending = true
    form.inert = true
    $('.close').disabled = true
    try {
      await handler(values)
    } catch (err) {
      error.textContent =
        err instanceof TypeError || err.name === 'TimeoutError'
          ? 'Ошибка сети. Проверьте последний коммит перед повтором.'
          : err.message
    } finally {
      pending = false
      form.inert = false
      $('.close').disabled = false
    }
  }
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
modal.onclose = () => { if (!modal.open) modal.replaceChildren() }
modal.oncancel = (e) => {
  if (pending) e.preventDefault()
}
function access(next = () => modal.close()) {
  dialog(
    'Вход в каталог',
    '<p>Для записи в общую базу нужен токен GitHub только для Car-sellers с правом Contents → Read and write.</p>' +
      '<label>Токен GitHub<input type="password" required name="token" autocomplete="off" placeholder="github_pat_…" maxlength="255"></label>' +
      '<p class="note">Токен остаётся в памяти вкладки до выхода. <a target="_blank" rel="noopener noreferrer" href="https://github.com/settings/personal-access-tokens/new">Создать токен</a></p>' +
      '<button class="primary wide" type="submit">' +
      icon('LockKeyhole') +
      'Войти через GitHub</button><button class="wide" type="button" id="demo">' +
      icon('User') +
      'Открыть деморежим</button><p class="note">В деморежиме можно менять данные без сохранения на GitHub.</p>',
    null,
    async ({ token }) => {
      modal.querySelector('input').value = ''
      const account = await connect(token.trim(), table)
      const live = openCatalog(SQL, table, account.data)
      db.close()
      db = live
      session = account
      reset()
      next()
    },
  )
  $('#demo').onclick = () => {
    session = { login: 'Деморежим' }
    draw()
    next()
  }
}
function change(action, message, after = () => modal.close()) {
  return async (values) => {
    const copy = openCatalog(SQL, table, db.dump())
    let commit
    try {
      action(copy, values)
      if (session.save) commit = await session.save(copy.dump(), message)
    } catch (e) {
      copy.close()
      throw e
    }
    db.close()
    db = copy
    if (message === 'Add car') {
      filter = {}
      $('#sort').value = 'id'
      page = Math.ceil(db.search().length / size)
    }
    draw()
    after()
    notify(commit ? 'Сохранено в GitHub · ' + commit : 'Деморежим · изменения применены')
  }
}
function select(k, required = false) {
  const [col, label] = refs[k]
  return (
    '<label>' +
    label +
    '<select name="' +
    col +
    '" ' +
    (required ? 'required' : '') +
    '>' +
    options(k, required ? '' : filter[col], required ? 'Выберите…' : 'Любой вариант') +
    '</select></label>'
  )
}
function filters() {
  const fields = Object.entries(ranges)
    .map(
      ([k, label]) =>
        '<fieldset><legend>' +
        label +
        '</legend><div class="grid">' +
        ['min', 'max']
          .map((p, i) => {
            const key = p + '_' + k
            return (
              '<input name="' +
              key +
              '" inputmode="decimal" aria-label="' +
              label +
              (i ? ' до' : ' от') +
              '" placeholder="' +
              (i ? 'До' : 'От') +
              '" value="' +
              esc(filter[key] || '') +
              '">'
            )
          })
          .join('') +
        '</div></fieldset>',
    )
    .join('')
  dialog(
    'Все фильтры',
    '<div class="grid">' +
      refKeys.map((k) => select(k)).join('') +
      '</div>' +
      fields +
      '<button type="button" id="clear">Сбросить фильтры</button>',
    'Применить',
    (v) => {
      v.q = $('#q').value
      db.search(v)
      filter = v
      page = 1
      draw()
      modal.close()
    },
  )
  $('#clear').onclick = () => {
    reset()
    modal.close()
  }
}
function add() {
  if (!session) return access(add)
  const fields = Object.entries(ranges)
    .map(
      ([k, label]) =>
        '<label>' +
        label +
        '<input inputmode="decimal" name="' +
        k +
        '" placeholder="' +
        { year: '2024', price: '2500000', volume: '2,0' }[k] +
        '"></label>',
    )
    .join('')
  dialog(
    'Добавить автомобиль',
    '<div class="grid">' +
      select('brands', true) +
      '<label>Модель<input name="name" maxlength="120" placeholder="Например, Camry" required></label>' +
      refKeys
        .slice(1)
        .map((k) => select(k, true))
        .join('') +
      fields +
      '</div><p class="note">Год, цену и объём можно оставить пустыми.</p>',
    'Добавить',
    change((db, v) => db.addCar(v), 'Add car'),
  )
}
function removeCar(id) {
  if (!session) return access(() => removeCar(id))
  const car = db.search().find((r) => r.id === id)
  if (!car) return dialog('Запись уже удалена', '<p>Каталог обновлён.</p>')
  dialog(
    'Удалить автомобиль?',
    '<p>' +
      esc(car.brand + ' ' + car.name) +
      ' будет удалён из ' +
      (session.save ? 'общей базы на GitHub.' : 'демонстрационной базы.') +
      '</p>',
    'Удалить',
    change((db) => db.remove('cars', id), 'Remove car'),
  )
}
function books(key = 'brands') {
  const tabs = refKeys
    .map(
      (k) =>
        '<button type="button" data-tab="' +
        k +
        '" class="' +
        (k === key ? 'active' : '') +
        '">' +
        refs[k][2] +
        '</button>',
    )
    .join('')
  const list = db
    .entries(key)
    .map(
      (r) =>
        '<div class="record"><b>' +
        esc(r.name) +
        '</b><span>Авто · ' +
        r.used +
        '</span><button type="button" class="remove" data-id="' +
        r.id +
        '" aria-label="Удалить ' +
        esc(r.name) +
        '" ' +
        (r.used ? 'disabled title="Используется в каталоге"' : '') +
        '>' +
        icon('Trash') +
        '</button></div>',
    )
    .join('')
  const again = () => books(key)
  dialog(
    'Справочники',
    '<div class="tabs">' +
      tabs +
      '</div><div class="list">' +
      (list || '<p>Пока нет значений</p>') +
      '</div><p class="note">Удалить можно только значения, которые не используются в каталоге.</p>' +
      (session
        ? '<div class="inline"><input name="name" required aria-label="Название" maxlength="120" placeholder="Новое значение"><button class="primary" type="submit">' +
          icon('Plus') +
          'Добавить</button></div>'
        : '<button type="button" id="manage">Войти для изменений</button>'),
    null,
    session ? change((db, v) => db.addRef(key, v.name), 'Add reference to ' + key, again) : null,
  )
  if (!session) $('#manage').onclick = () => access(again)
  $('.tabs').onclick = (e) => {
    const k = e.target.closest('button')?.dataset.tab
    if (k) books(k)
  }
  $('.list').onclick = (e) => {
    const id = +e.target.closest('button')?.dataset.id
    if (!id) return
    if (!session) return access(again)
    const r = db.entries(key).find((r) => r.id === id)
    dialog(
      'Удалить значение?',
      '<p>' + esc(r.name) + '</p>',
      'Удалить',
      change((db) => db.remove(key, id), 'Remove reference from ' + key, again),
      again,
    )
  }
}
function detail(id) {
  const r = db.search().find((r) => r.id === id)
  const pairs = [
    ['Марка', r.brand],
    ['Модель', r.name],
    ['Год выпуска', r.year],
    ['Кузов', r.body],
    ['Тип двигателя', r.engine],
    ['Объём', r.volume ? format.format(r.volume) + ' л' : null],
    ['КПП', r.gearbox],
    ['Цена', r.price == null ? null : format.format(r.price) + ' ₽'],
  ]
  dialog(
    r.brand + ' ' + r.name,
    pairs.map(([k, v]) => '<div class="record">' + k + '<b>' + esc(v ?? '—') + '</b></div>').join('') +
      '<button type="button" id="del">' +
      icon('Trash') +
      'Удалить запись</button>',
  )
  $('#del').onclick = () => removeCar(id)
}
async function start() {
  document.querySelectorAll('i[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))
  const [engine, response] = await Promise.all([
    initSqlJs(),
    fetch('./catalog.sqlite', { cache: 'no-store' }),
  ])
  if (!response.ok) throw Error('База не найдена')
  SQL = engine
  original = new Uint8Array(await response.arrayBuffer())
  db = openCatalog(SQL, table, original)
  $('h1').textContent = table.title
  document.title = table.title + ' · CarSellers'
  $('#login').onclick = () =>
    session
      ? dialog(
          'Выйти из каталога?',
          session.save
            ? '<p>Токен будет удалён из памяти вкладки.</p>'
            : '<p>Демонстрационные изменения будут сброшены.</p>',
          'Выйти',
          () => location.reload(),
        )
      : access()
  $('#home').onclick = () => {
    reset()
    scrollTo(0, 0)
  }
  $('#books').onclick = () => books()
  $('#filters').onclick = filters
  $('#add').onclick = add
  $('#reset').onclick = reset
  $('#q').oninput = (e) => {
    filter.q = e.target.value
    page = 1
    render()
  }
  $('#brand').onchange = (e) => {
    filter.brand_id = e.target.value
    page = 1
    render()
  }
  $('#body').onchange = (e) => {
    filter.body_type_id = e.target.value
    page = 1
    render()
  }
  $('#sort').onchange = () => {
    page = 1
    render()
  }
  $('main').onclick = (e) => {
    const d = e.target.closest('button')?.dataset
    if (!d) return
    if (d.page) {
      page = +d.page
      render()
      $('.tools').scrollIntoView()
    }
    if (d.detail) detail(+d.detail)
    if (d.delete) removeCar(+d.delete)
    if (d.unset === 'all') reset()
    else if (d.unset) {
      for (const prefix of ['', 'min_', 'max_']) delete filter[prefix + d.unset]
      page = 1
      draw()
    }
  }
  draw()
  $('#loading').hidden = true
  $('main').hidden = false
}
start().catch((e) => {
  console.error(e)
  $('#loading').textContent = 'Не удалось открыть базу. Обновите страницу.'
})
