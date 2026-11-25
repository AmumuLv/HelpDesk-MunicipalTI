import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { transform } from 'esbuild'

const origin = 'http://127.0.0.1:18100'
const health = await fetch(origin + '/api/health').then(r => r.json())
assert.equal(health.estado, 'ok')
const source = await readFile('src/api/cliente.ts', 'utf8')
const { code } = await transform(source, { loader: 'ts', format: 'esm', define: { 'import.meta.env.VITE_API_BASE': '"/api"' } })
const browser = await chromium.launch()
try {
  const context = await browser.newContext()
  await context.route(origin + '/cliente-prueba.mjs', route => route.fulfill({ body: code, contentType: 'text/javascript' }))
  const a = await context.newPage()
  await a.goto(origin + '/api/salud')
  const ingreso = await a.evaluate(async () => {
    const cliente = await import('/cliente-prueba.mjs')
    const sesion = await cliente.api.crear('/auth/login', { correo: 'admin@demo.local', password: 'Demo12345', acceso: 'ti' })
    cliente.guardarAcceso(sesion.access_token)
    cliente.fijarCsrf(sesion.csrf_token)
    const entorno = await cliente.api.obtener('/health/configuracion')
    return { valido: Boolean(sesion.id), omitido: !Object.hasOwn(sesion, 'refresh_token'), entorno: entorno.app_env }
  })
  assert.deepEqual(ingreso, { valido: true, omitido: true, entorno: 'test' })
  assert((await context.cookies()).some(cookie => cookie.name === 'ma_refresh' && cookie.httpOnly))
  console.log('Chromium: login real, cookie HttpOnly y contrato sin refresh en JSON.')

  const rechazadas = await a.evaluate(async () => {
    const headers = { Authorization: 'Bearer ' + sessionStorage.getItem('ma.acceso'), 'Content-Type': 'application/json' }
    const perfil = await fetch('/api/auth/sesion', { headers }).then(r => r.json())
    const casos = [
      { method: 'POST', ruta: '/api/auth/preferencia-ia', body: JSON.stringify({ recomendaciones_ia: true }) },
      { method: 'PATCH', ruta: '/api/usuarios/' + perfil.id, body: JSON.stringify({ nombre: 'Prueba CSRF' }) },
      { method: 'PUT', ruta: '/api/configuracion/catalogo', body: JSON.stringify({ clave: 'estados_ticket', valores: [] }) },
      { method: 'DELETE', ruta: '/api/auth/dispositivos/prueba-csrf' },
      { method: 'POST', ruta: '/api/auth/refresh' },
    ]
    return Promise.all(casos.map(async ({ ruta, ...opciones }) => {
      const r = await fetch(ruta, { ...opciones, headers })
      return r.status === 403 && (await r.json()).codigo === 'csrf_invalido'
    }))
  })
  assert(rechazadas.every(Boolean))
  console.log('Chromium: POST, PATCH, PUT, DELETE y refresh rechazados sin CSRF.')

  const b = await context.newPage()
  await b.goto(origin + '/api/salud')
  const acceso = await a.evaluate(() => sessionStorage.getItem('ma.acceso'))
  await b.evaluate(token => sessionStorage.setItem('ma.acceso', token), acceso)
  const limite = Date.now() + 80_000
  do {
    const estado = await a.evaluate(async () => {
      return (await fetch('/api/auth/sesion', { headers: { Authorization: 'Bearer ' + sessionStorage.getItem('ma.acceso') } })).status
    })
    if (estado === 401) break
    if (Date.now() > limite) throw new Error('El access de prueba no venció')
    await new Promise(resolve => setTimeout(resolve, 2000))
  } while (true)
  const renovadas = [a,b].map(p => p.waitForResponse(r => r.url().endsWith('/auth/refresh') && r.ok(), { timeout: 30_000 }))
  const validas = await Promise.all([a,b].map(p => p.evaluate(async () => {
    const cliente = await import('/cliente-prueba.mjs')
    return Boolean((await cliente.api.obtener('/auth/sesion')).id)
  })))
  assert(validas.every(Boolean))
  for (const respuesta of await Promise.all(renovadas)) {
    assert(Boolean(await respuesta.request().headerValue('X-CSRF-Token')))
    assert(!Object.hasOwn(await respuesta.json(), 'refresh_token'))
  }
  console.log('Chromium: access vencido y renovado en dos pestañas con CSRF.')
  await a.evaluate(async () => (await import('/cliente-prueba.mjs')).api.crear('/auth/logout', {}))
  assert(!(await context.cookies()).some(cookie => cookie.name === 'ma_refresh'))
  const estado = await b.evaluate(async () => {
    try { await (await import('/cliente-prueba.mjs')).api.obtener('/auth/sesion'); return 200 }
    catch (error) { return error.estado }
  })
  assert.equal(estado, 401)
  console.log('Chromium: logout revocó access y refresh. Cliente real verificado.')
} finally {
  await browser.close()
}
