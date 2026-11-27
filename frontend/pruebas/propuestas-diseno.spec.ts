import { expect, test } from '@playwright/test'

test('filtra oficinas, usa la cuenta propia y combina el origen de la bandeja con prioridad', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('ma.acceso', 'sesion-simulada'))
  await page.routeWebSocket('**/api/ws/**', () => {})
  await page.route('**/api/**', async ruta => {
    const url = new URL(ruta.request().url())
    if (!url.pathname.startsWith('/api/')) return ruta.continue()
    const path = url.pathname.replace(/^\/api/, '')
    const persona = { id: 'ti-prueba', nombre: 'Soporte de prueba', rol: 'administrador', permisos: [], csrf_token: 'csrf-prueba' }
    let json: unknown
    if (path === '/auth/sesion' || path === '/mi-perfil') json = persona
    if (path === '/publico/configuracion') json = { institucion: 'Laboratorio' }
    if (path === '/zonas') json = { items: [{ id: 'zona-1', nombre: 'Palacio' }, { id: 'zona-2', nombre: 'Complejo' }] }
    if (path === '/oficinas') {
      const items = [
        { id: 'oficina-1', nombre: 'Contabilidad', zona_id: 'zona-1' },
        { id: 'oficina-2', nombre: 'Tesorería', zona_id: 'zona-2' },
      ]
      const zona = url.searchParams.get('zona_id')
      json = { items: zona ? items.filter(i => i.zona_id === zona) : items }
    }
    if (path === '/usuarios/ti-prueba/destinos-ticket') json = { equipos: [
      { id: 'propio-1', nombre: 'Laptop propia', grupo: 'propios', tipo: 'Laptop' },
      { id: 'comun-1', nombre: 'Impresora compartida', grupo: 'oficina', tipo: 'Impresora' },
    ], conjuntos: [] }
    if (path.endsWith('/destinos-ticket')) json ??= { equipos: [], conjuntos: [] }
    if (path === '/tickets/ajustes-crear') json = { categorias: ['Impresora'] }
    if (path === '/tickets/manual') return ruta.fulfill({ status: 409, json: { mensaje: 'Respuesta simulada' } })
    if (path === '/tickets/responsables-cierre') json = { items: [{ id: 'historico', nombre: 'Técnico histórico' }] }
    if (path === '/tickets') json = { items: [], total: 0, pagina: 1, por_pagina: 20, total_paginas: 0 }
    await ruta.fulfill({ json: json ?? { items: [] } })
  })
  await page.goto('/panel/tickets/nuevo')
  await page.getByRole('textbox', { name: 'Asunto', exact: true }).fill('Incidencia propia de prueba')
  const destino = page.getByLabel('Destino del reporte')
  await destino.selectOption('oficina')
  const oficinas = page.getByLabel('Oficina afectada')
  await oficinas.selectOption('oficina-1')
  await page.getByLabel('Zona de la oficina').selectOption('zona-2')
  await expect(oficinas).toHaveValue('')
  await expect(oficinas.getByRole('option', { name: 'Tesorería' })).toHaveCount(1)
  await expect(oficinas.getByRole('option', { name: 'Contabilidad' })).toHaveCount(0)

  await destino.selectOption('propio')
  await expect(page.getByRole('combobox', { name: 'Persona afectada' })).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Asunto', exact: true })).toHaveValue('Incidencia propia de prueba')
  const equipo = page.getByLabel('Equipo o computadora afectada')
  await expect(equipo.getByRole('option', { name: /Laptop propia/ })).toHaveCount(1)
  await expect(equipo.getByRole('option', { name: /Impresora compartida/ })).toHaveCount(0)
  await equipo.selectOption({ label: await equipo.getByRole('option', { name: /Laptop propia/ }).innerText() })
  const solicitud = page.waitForRequest(r => r.url().endsWith('/api/tickets/manual') && r.method() === 'POST')
  await page.getByRole('button', { name: 'Registrar ticket' }).click()
  expect((await solicitud).postDataJSON()).toMatchObject({ persona: { afectado_id: 'ti-prueba' }, activo_id: 'propio-1' })

  await page.goto('/panel/tickets?vista=todos_estados&prioridad=media')
  const origen = page.getByLabel('Origen del reporte')
  const filtrada = page.waitForResponse(r => {
    const url = new URL(r.url())
    return url.pathname === '/api/tickets' && url.searchParams.get('origen') === 'administrador'
      && url.searchParams.get('prioridad') === 'media'
  })
  await origen.selectOption('administrador')
  expect((await filtrada).status()).toBe(200)
  await page.reload()
  await expect(origen).toHaveValue('administrador')

  await page.goto('/panel/tickets?prioridad=media')
  const cierre = page.getByLabel('Cerrado por')
  await cierre.selectOption('historico')
  await expect(page.getByRole('heading', { name: 'Todos los tickets' })).toBeVisible()
  await expect(page).toHaveURL(/cerrado_por_id=historico/)
  await expect(page).toHaveURL(/prioridad=media/)
})
