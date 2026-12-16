import { createClient } from '@supabase/supabase-js'

const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: true },
  global: {
    fetch: (url, opts) =>
      fetch(url, { ...opts, cache: 'no-store', signal: opts.signal || AbortSignal.timeout(15000) }),
  },
})

export async function readCatalog() {
  const { data, error } = await client.rpc('catalog_snapshot').abortSignal(AbortSignal.timeout(12000))
  if (error || !data) throw Error('Общая база недоступна. Проверьте соединение и обновите страницу.')
  return data
}

export async function signIn(login, password) {
  const name = login.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name))
    throw Error('Проверьте логин. Используйте латинские буквы и цифры.')
  const { data, error } = await client.auth.signInWithPassword({
    email: name + '@carsellers.example.com',
    password,
  })
  if (error) {
    if (error.status === 429) throw Error('Слишком много попыток. Попробуйте позже.')
    if (!error.status || error.status >= 500) throw Error('Сервис входа временно недоступен.')
    throw Error('Неверный логин или пароль.')
  }
  if (data.user?.app_metadata?.catalog_editor !== true) {
    await signOut()
    throw Error('У этой учётной записи нет права изменять каталог.')
  }
  try {
    return { login: name, data: await readCatalog() }
  } catch (err) {
    await signOut()
    throw err
  }
}

export async function signOut() {
  await client.auth.signOut({ scope: 'local' })
}

export async function writeRow(key, id, row) {
  const table = key === 'cars' ? 'catalog_vehicles' : key
  const query = client.from(table)
  const operation = id == null ? query.insert(row) : query.delete().eq('id', id)
  const { error, data } = await operation.select('id').abortSignal(AbortSignal.timeout(15000))
  if (error) {
    if (error.code === '23505') throw Error('Такое значение уже есть в справочнике.')
    if (error.code === '23503') throw Error('Связь с моделью или справочником изменилась. Обновите каталог.')
    if (error.code === '42501' || error.code === 'PGRST301')
      throw Error('Доступ запрещён. Выйдите и войдите снова.')
    throw Error('Сохранение не подтверждено. Обновите страницу перед повтором.')
  }
  if (data?.length !== 1) throw Error('Запись уже удалена или недоступна. Обновите страницу.')
  return data[0].id
}
