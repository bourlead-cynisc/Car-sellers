const api = 'https://api.github.com'
const repo = '/repos/bourlead-cynisc/Car-sellers'
const file = repo + '/contents/db/catalog.json'
const decode = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))))
const encode = (data) =>
  btoa(
    Array.from(new TextEncoder().encode(JSON.stringify(data, null, 2) + '\n'), (b) =>
      String.fromCharCode(b),
    ).join(''),
  )

export async function connect(token, table) {
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token))
    throw Error('Нужен fine-grained токен GitHub, начинающийся с github_pat_.')
  async function request(path, body) {
    const result = await fetch(api + path, {
      method: body ? 'PUT' : 'GET',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    })
    if (result.status === 409 || result.status === 422)
      throw Error('Версия изменилась. Выйдите и войдите снова для обновления данных.')
    if (!result.ok)
      throw Error('GitHub отклонил запрос (' + result.status + '). Проверьте токен и права Contents.')
    return result.json()
  }
  const user = await request('/user')
  const project = await request(repo)
  if (!project.permissions?.push) throw Error('Нет прав на изменение Car-sellers.')
  const config = decode((await request(repo + '/contents/db/table.json?ref=main')).content)
  if (config.name !== table.name) throw Error('Имя таблицы изменилось. Дождитесь сборки и обновите сайт.')
  const current = await request(file + '?ref=main')
  let sha = current.sha
  async function save(data, message) {
    const result = await request(file, { message, content: encode(data), branch: 'main', sha })
    sha = result.content.sha
    return result.commit.sha.slice(0, 7)
  }
  return { login: user.login, data: decode(current.content), save }
}
