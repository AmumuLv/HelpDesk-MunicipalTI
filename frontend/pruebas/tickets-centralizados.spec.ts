import { expect, test } from '@playwright/test'
import { entrar } from './utilidades'

test('Tickets es un acceso directo y sus tarjetas conservan conjunto y periodo', async ({ page }) => {
  await entrar(page, 'administrador')
  const nav = page.getByRole('navigation', { name: 'Navegación del panel' })
  await expect(nav.getByRole('link', { name: 'Tickets', exact: true })).toHaveCount(1)
  for (const nombre of ['Abiertos', 'Cerrados', 'Mis asignaciones']) {
    await expect(nav.getByRole('link', { name: nombre, exact: true })).toHaveCount(0)
  }
  await nav.getByRole('link', { name: 'Tickets', exact: true }).click()
  await expect(page).toHaveURL(/\/panel\/tickets$/)
  const tarjetas = page.getByRole('group', { name: 'Tickets con los filtros aplicados' })
  const total = tarjetas.getByRole('button', { name: 'Total de tickets', exact: true })
  await expect(total).toHaveAttribute('aria-pressed', 'true')
  await expect(total.getByText('Seleccionado')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Todos los tickets', exact: true })).toBeVisible()

  const conjunto = '64d200000000000000000001'
  await page.goto(`/panel/tickets?conjunto_id=${conjunto}&creado_desde=2026-01-01&prioridad=media&pagina=3`)
  const verCerrados = page.waitForResponse(r => {
    const url = new URL(r.url())
    return url.pathname === '/api/tickets' && url.searchParams.get('vista') === 'cerrados' && url.searchParams.get('conjunto_id') === conjunto
  })
  await tarjetas.getByRole('button', { name: 'Cerrados', exact: true }).click()
  const respuesta = await verCerrados
  expect(respuesta.status()).toBe(200)
  const filtros = new URL(respuesta.url()).searchParams
  expect(filtros.get('creado_desde')).toBe('2026-01-01')
  expect(filtros.get('prioridad')).toBe('media')
  expect(filtros.get('pagina')).toBe('1')
  await expect(tarjetas.getByRole('button', { name: 'Cerrados', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const reportes = ['tickets-demo.csv', 'historial-demo.csv']
  await page.route('**/api/exportaciones', ruta => ruta.fulfill({ json: {
    items: reportes.map((nombre_archivo, indice) => ({
      id: `demo-${indice}`, nombre_archivo, estado: 'listo', tipo: 'tickets',
      formato: 'csv', creado_en: '2026-01-02T15:00:00Z',
    })),
    total: 2,
  } }))
  await page.route('**/api/exportaciones/demo-*/descargar', ruta => ruta.fulfill({
    contentType: 'text/csv', body: 'codigo,estado\nDEMO,cerrado\n',
  }))
  await page.getByRole('button', { name: 'Descargas', exact: true }).click()
  const descargas = page.getByRole('dialog', { name: 'Descargas de tickets' })
  await expect(descargas).toBeVisible()
  const archivo = page.waitForEvent('download')
  await descargas.getByRole('button', { name: 'Descargar', exact: true }).first().click()
  expect((await archivo).suggestedFilename()).toBe(reportes[0])
  const descargados: string[] = []
  page.on('download', descarga => descargados.push(descarga.suggestedFilename()))
  await descargas.getByRole('button', { name: 'Descargar todos', exact: true }).click()
  await expect.poll(() => descargados).toEqual(reportes)
  await page.keyboard.press('Escape')

  await page.goto(`/panel/cerrados?tab=cerrados&conjunto_id=${conjunto}&cierre_desde=2026-01-01&con_valoracion=1`)
  await expect(tarjetas.getByRole('button', { name: 'Cerrados', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await tarjetas.getByRole('button', { name: 'Abiertos', exact: true }).click()
  await expect(page).toHaveURL(/vista=abiertos/)
  const abiertos = new URL(page.url()).searchParams
  expect(abiertos.get('conjunto_id')).toBe(conjunto)
  expect(abiertos.has('cierre_desde') || abiertos.has('con_valoracion')).toBe(false)

  await page.goto('/panel/cerrados?tab=criticos&prioridad=media')
  await expect(page.getByRole('heading', { name: 'Críticos', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/panel\/tickets.*vista=criticos/)
  await expect(page.getByRole('list', { name: 'Filtros activos' }).getByRole('button', { name: /Prioridad.*Media/ })).toBeVisible()
})

test('perfiles de oficina, zona, usuario y técnico abren el explorador contextual', async ({ page }) => {
  await entrar(page, 'administrador')
  const ids = await page.evaluate(async () => {
    const headers = { Authorization: `Bearer ${sessionStorage.getItem('ma.acceso')}` }
    const [oficinas, usuarios, tecnicos] = await Promise.all(['/api/oficinas', '/api/usuarios?por_pagina=25', '/api/equipo-ti/panel']
      .map(async url => (await fetch(url, { headers })).json()))
    return { oficina: oficinas.items[0].id as string, zona: oficinas.items[0].zona_id as string,
      persona: usuarios.items[0].id as string, tecnico: tecnicos.items.find((t: { rol: string }) => t.rol === 'tecnico').tecnico_id as string }
  })

  await page.goto(`/panel/oficinas/${ids.oficina}`)
  await page.getByRole('link', { name: 'Abrir en la bandeja', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/panel/tickets.*oficina_id=${ids.oficina}`))
  await page.goto(`/panel/zonas/${ids.zona}`)
  await page.locator(`a[href="/panel/tickets?vista=todos_estados&zona_id=${ids.zona}"]`).click()
  await expect(page).toHaveURL(new RegExp(`/panel/tickets.*zona_id=${ids.zona}`))
  await page.goto(`/panel/usuarios/${ids.persona}?tab=tickets&estado=cerrado`)
  await expect(page).toHaveURL(new RegExp(`/panel/tickets.*historial_usuario_id=${ids.persona}`))
  await expect(page.getByRole('heading', { name: 'Cerrados', exact: true })).toBeVisible()
  await page.goto(`/panel/equipo-ti/${ids.tecnico}`)
  await page.getByRole('tab', { name: 'Trabajo pendiente', exact: true }).click()
  await page.getByRole('link', { name: 'Ver abiertos y cerrados', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/panel/tickets.*tecnico_id=${ids.tecnico}`))
  await expect(page.getByRole('heading', { name: 'Todos los tickets', exact: true })).toBeVisible()
})
