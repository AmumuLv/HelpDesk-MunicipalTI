import { expect, test, type Page } from '@playwright/test'
import { entrar } from './utilidades'

function cookieDeSesion(page: Page) {
  return page.context().cookies().then(cookies => cookies.find(cookie => cookie.name === 'ma_refresh'))
}

test('sesión real en dos pestañas: acceso, renovación y cierre', async ({ page, context, request }) => {
  test.skip(process.env.PRUEBA_SESIONES_CORTAS !== '1', 'Requiere la API aislada con acceso de un minuto')
  const salud = await request.get(new URL('/api/health', process.env.PRUEBA_API_URL).href)
  expect(process.env.PRUEBA_API_URL).toBe('http://127.0.0.1:18100')
  expect((await salud.json()).estado).toBe('ok')

  const ingreso = page.waitForResponse(r => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST', { timeout: 240_000 })
  await entrar(page, 'administrador')
  expect(Object.hasOwn(await (await ingreso).json(), 'refresh_token')).toBe(false)
  expect((await cookieDeSesion(page))?.httpOnly).toBe(true)
  expect(await page.evaluate(() => document.cookie.includes('ma_refresh='))).toBe(false)

  const entorno = await page.evaluate(async () => {
    const acceso = sessionStorage.getItem('ma.acceso')
    const r = await fetch('/api/health/configuracion', { headers: { Authorization: 'Bearer ' + acceso } })
    return (await r.json()).app_env
  })
  expect(entorno).toBe('test')

  const csrf = await page.evaluate(() => {
    const token = sessionStorage.getItem('ma.acceso')
    if (!token) throw new Error('No se obtuvo el acceso del navegador de prueba')
    return (async () => {
      const cabeceras = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
      const sesion = await fetch('/api/auth/sesion', { headers: cabeceras })
      const perfil = await sesion.json()
      const casos = [
        { method: 'POST', ruta: '/api/auth/preferencia-ia', body: JSON.stringify({ recomendaciones_ia: true }) },
        { method: 'PATCH', ruta: '/api/usuarios/' + perfil.id, body: JSON.stringify({ nombre: 'Prueba CSRF' }) },
        { method: 'PUT', ruta: '/api/configuracion/catalogo', body: JSON.stringify({ clave: 'estados_ticket', valores: [] }) },
        { method: 'DELETE', ruta: '/api/auth/dispositivos/prueba-csrf' },
        { method: 'POST', ruta: '/api/auth/refresh' },
      ]
      return Promise.all(casos.map(async ({ ruta, ...opciones }) => {
        const r = await fetch(ruta, { ...opciones, headers: cabeceras })
        return { estado: r.status, codigo: (await r.json()).codigo }
      }))
    })()
  })
  expect(csrf).toEqual(Array.from({ length: 5 }, () => ({ estado: 403, codigo: 'csrf_invalido' })))

  const segunda = await context.newPage()
  const acceso = await page.evaluate(() => sessionStorage.getItem('ma.acceso'))
  await segunda.addInitScript(token => {
    if (token && !sessionStorage.getItem('prueba-pestana-iniciada')) {
      sessionStorage.setItem('ma.acceso', token)
      sessionStorage.setItem('prueba-pestana-iniciada', '1')
    }
  }, acceso)
  await segunda.goto('/panel')
  await expect(segunda.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(async token => {
    const r = await fetch('/api/auth/sesion', { headers: { Authorization: 'Bearer ' + token } })
    return r.status
  }, acceso), { timeout: 75_000, intervals: [1000, 2000] }).toBe(401)
  await Promise.all([page, segunda].map(p => p.evaluate(token => {
    if (token) sessionStorage.setItem('ma.acceso', token)
  }, acceso)))

  const renovaciones = [page, segunda].map(p => p.waitForResponse(r => r.url().endsWith('/api/auth/refresh') && r.ok(), { timeout: 90_000 }))
  await Promise.all([page.reload(), segunda.reload()])
  for (const renovacion of await Promise.all(renovaciones)) {
    expect(Object.hasOwn(await renovacion.json(), 'refresh_token')).toBe(false)
    expect(Boolean(await renovacion.request().headerValue('X-CSRF-Token'))).toBe(true)
  }
  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible()
  await expect(segunda.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Abrir el menú de la cuenta', exact: true }).click()
  const fin = page.waitForResponse(r => r.url().endsWith('/api/auth/logout') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click()
  expect((await fin).status()).toBe(200)
  await expect.poll(async () => Boolean(await cookieDeSesion(page))).toBe(false)
  await segunda.reload()
  await expect(segunda.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
})
