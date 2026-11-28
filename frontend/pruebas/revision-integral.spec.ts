import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { entrar } from './utilidades'

test.use({ colorScheme: 'dark' })

test('el panel de oficina muestra exactamente el total del ranking', async ({ page }) => {
  await entrar(page, 'administrador')
  const urlAnterior = page.url()
  const oficinas = page.getByRole('list', { name: 'Oficinas' })
  const indicador = oficinas.getByRole('button', { name: /en total$/ }).first()
  const etiqueta = await indicador.getAttribute('aria-label')
  const total = etiqueta?.match(/(\d+) en total$/)?.[1]
  expect(total).toBeTruthy()
  await indicador.scrollIntoViewIfNeeded()
  const posicion = await page.evaluate(() => window.scrollY)
  await indicador.click()
  const panel = page.getByRole('dialog')
  await expect(panel.getByRole('status')).toHaveText(new RegExp(`^${total} registros?$`))
  // El tema reserva un margen para la barra de desplazamiento en la raíz.
  await expect.poll(() => panel.evaluate(nodo =>
    Math.abs(nodo.getBoundingClientRect().right - document.body.getBoundingClientRect().right),
  )).toBeLessThan(2)
  const enlace = panel.getByRole('link', { name: 'Abrir vista completa' })
  await expect(enlace).toHaveAttribute('href', /oficina_id=/)
  await expect(enlace).toHaveAttribute('href', /fecha_desde=/)
  await expect(enlace).toHaveAttribute('href', /fecha_hasta=/)
  await panel.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(indicador).toBeFocused()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(posicion)
  await expect(page).toHaveURL(urlAnterior)
  await page.getByRole('tab', { name: 'Zonas' }).click()
  await expect(page.getByRole('list', { name: 'Zonas' })).toBeVisible()
})

test('el resumen filtra, pagina y conserva la vista al cerrar el detalle', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.getByLabel('Periodo', { exact: true }).selectOption('90')
  await expect(page).toHaveURL(/periodo=90/)
  const indicador = page.getByRole('button', { name: /Total de tickets/, exact: false }).first()
  await indicador.click()
  const panel = page.getByRole('dialog')
  const total = panel.getByRole('status')
  await expect(total).toHaveText(/\d+ registros/)
  await panel.getByRole('button', { name: 'Siguiente' }).click()
  const paginacion = panel.getByRole('navigation', { name: 'Paginación' })
  await expect(paginacion).toContainText(/Mostrando\s+11\s+a\s+/)
  await panel.getByLabel('Ordenar resultados').selectOption('antiguos')
  await expect(paginacion).toContainText(/Mostrando\s+1\s+a\s+/)
  await panel.getByLabel('Buscar en el detalle').fill('Ticket inexistente xqz')
  await expect(total).toHaveText('0 registros')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(indicador).toBeFocused()
  await expect(page.getByLabel('Periodo', { exact: true })).toHaveValue('90')
  await page.getByRole('button', { name: 'Cambiar a tema oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(indicador).toBeVisible()
  await page.getByRole('button', { name: /^SLA vencido\s+\d/ }).click()
  await page.getByRole('button', { name: /Consultar \d+ registros/ }).click()
  await expect(panel.getByRole('link', { name: 'Abrir vista completa' })).toHaveAttribute('href', /sla=vencido/)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Consultar equipo' }).click()
  await expect(panel.getByRole('meter', { name: /^Carga de / }).first()).toBeVisible()
  await expect(panel.getByRole('link', { name: 'Abrir vista completa' })).toHaveAttribute('href', '/panel/equipo-ti')
})

test('la evolución abre los cierres por fecha y conserva la oficina filtrada', async ({ page }) => {
  await entrar(page, 'administrador')
  const selector = page.getByLabel('Oficina', { exact: true })
  await expect(selector.locator('option').nth(1)).toBeAttached()
  const [oficina] = await selector.selectOption({ index: 1 })
  await expect(page).toHaveURL(new RegExp(`oficina=${oficina}`))
  await expect(selector).toHaveValue(oficina)
  const grafico = page.getByRole('heading', { name: 'Evolución de incidencias' }).locator('xpath=ancestor::section[1]')
  const cerrados = grafico.getByRole('button', { name: /^\d+ cerrados$/ }).first()
  const total = (await cerrados.innerText()).trim().split(' ')[0]
  await cerrados.click()
  const detalle = page.getByRole('dialog', { name: 'Tickets cerrados en el periodo' })
  await expect(detalle.getByRole('status')).toHaveText(new RegExp(`^${total} registros?$`))
  const enlace = detalle.getByRole('link', { name: 'Abrir vista completa' })
  await expect(enlace).toHaveAttribute('href', /fecha_por=cierre/)
  await expect(enlace).toHaveAttribute('href', new RegExp(`oficina_id=${oficina}`))
  await page.keyboard.press('Escape')
  await expect(selector).toHaveValue(oficina)
})

test('Resumen muestra todo el historial por mes y abre los equipos inoperativos', async ({ page }) => {
  await entrar(page, 'administrador')
  const respuesta = page.waitForResponse(r => new URL(r.url()).pathname === '/api/analitica/resumen' && new URL(r.url()).searchParams.get('dias') === '0')
  await page.getByLabel('Periodo', { exact: true }).selectOption('0')
  const historial = await respuesta
  expect(historial.ok()).toBe(true)
  const { gestion } = await historial.json()
  expect(gestion.serie[0].hasta).toBeTruthy()
  const grafico = page.getByRole('heading', { name: 'Evolución de incidencias' }).locator('xpath=ancestor::section[1]')
  await grafico.getByText('Consultar cantidades por mes', { exact: true }).click()
  const ultimo = gestion.serie.at(-1)
  await grafico.getByRole('button', { name: /^\d+ creados en / }).first().click()
  const mes = page.getByRole('dialog', { name: 'Tickets creados en el mes' })
  await expect(mes.getByRole('link', { name: 'Abrir vista completa' })).toHaveAttribute('href', new RegExp('fecha_hasta=' + ultimo.hasta))
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Inoperativos/ }).click()
  const equipos = page.getByRole('dialog', { name: 'Inoperativos', exact: true })
  await expect(equipos.getByRole('link', { name: 'Abrir vista completa' })).toHaveAttribute('href', /estado=Inoperativo/)
  const inoperativos = gestion.inventario.find((fila: { estado: string }) => fila.estado === 'Inoperativo')?.total ?? 0
  await expect(equipos.getByRole('status')).toHaveText(new RegExp(`^${inoperativos} registros?$`))
  if (process.env.CICLO_CAPTURAS) {
    await expect.poll(() => equipos.evaluate(nodo => getComputedStyle(nodo).opacity)).toBe('1')
    await page.screenshot({ path: join(process.env.CICLO_CAPTURAS, 'resumen-inoperativos.png'), animations: 'disabled' })
  }
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  if (process.env.CICLO_CAPTURAS) {
    await page.getByRole('button', { name: 'Cambiar a tema oscuro' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro')
    await grafico.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(process.env.CICLO_CAPTURAS, 'resumen-movil.png'), animations: 'disabled' })
  }
})

test('auditoría anual conserva su rango y el panel local muestra señales y estado del clasificador', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel/auditoria')
  await page.getByLabel('Año de auditoría').selectOption(String(new Date().getFullYear()))
  await expect(page.getByText(/registros conservados/)).toBeVisible()
  await expect(page.getByLabel('Desde', { exact: true })).toHaveValue(`${new Date().getFullYear()}-01-01`)
  await page.goto('/panel/analisis')
  await expect(page.getByRole('heading', { name: 'Señales para revisión TI' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sugerencia de categoría' })).toBeVisible()
  await expect(page.getByText('Datos insuficientes para publicar el modelo. La sugerencia usa reglas.')).toBeVisible()
})

test('el detalle del pronóstico compara el MAE y conserva el aviso sobre intervalos', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.route('**/api/analitica/panel**', async route => {
    const respuesta = await route.fetch()
    const datos = await respuesta.json()
    datos.tendencia.proyeccion = {
      estado: 'validado', metodo: 'tendencia_lineal', horizonte_dias: 1,
      desde_observado: '2026-01-01', hasta_observado: '2026-09-30',
      desde_proyeccion: '2026-10-01', hasta_proyeccion: '2026-10-01',
      proyectado: [{ fecha: '2026-10-01', valor: 5 }],
      mae: { tendencia_lineal: 1.25, ultimo_valor: 3 },
      tramos: [{ desde: '2026-09-01', hasta: '2026-09-30', mae: { tendencia_lineal: 1.5, ultimo_valor: 4 } }],
      mensaje: 'Método elegido por menor error absoluto.',
      limitacion: 'La proyección carece de intervalo de predicción validado.',
    }
    await route.fulfill({ response: respuesta, json: datos })
  })
  await page.goto('/panel/analisis')
  await page.getByText(/Proyección de volumen · Evaluada retrospectivamente/).click()
  await page.getByText('Comparar error por método', { exact: true }).click()
  const tabla = page.getByRole('table', { name: /Error absoluto medio/ })
  await expect(tabla.getByRole('rowheader', { name: 'Tendencia lineal' })).toBeVisible()
  await expect(tabla.getByRole('rowheader', { name: 'Último valor' })).toBeVisible()
  await expect(page.getByText('La proyección carece de intervalo de predicción validado.', { exact: true })).toBeVisible()
})

test('tema claro en una cuenta nueva y preferencia aislada en la misma computadora', async ({ page }) => {
  await entrar(page, 'administrador')
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')
  await page.getByRole('button', { name: 'Cambiar a tema oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro')
  await page.evaluate(() => sessionStorage.clear())
  await entrar(page, 'usuario')
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro')
  await page.evaluate(() => sessionStorage.clear())
  await entrar(page, 'administrador')
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro')
})

test('el trabajador vuelve a las categorías y conserva el borrador', async ({ page }) => {
  await entrar(page, 'usuario')
  await page.goto('/reportar?tipo=Otro')
  const descripcion = 'El problema comenzó hoy en la mañana'
  await page.getByRole('textbox', { name: '¿Qué está pasando?' }).fill(descripcion)
  await page.getByRole('button', { name: 'Volver a las categorías' }).click()
  await expect(page).toHaveURL(/\/reportar$/)
  await expect(page.getByRole('heading', { name: '¿Con qué necesitas ayuda?' })).toBeVisible()
  await page.getByRole('button', { name: /^Internet/ }).click()
  await expect(page.getByRole('textbox', { name: '¿Qué está pasando?' })).toHaveValue(descripcion)
})

test('alta manual para una oficina sin equipo identificado ni técnico asignado', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel/tickets/nuevo')
  await page.getByRole('button', { name: 'Una oficina', exact: true }).click()
  const oficinas = page.getByLabel('Oficina afectada')
  await expect(oficinas.locator('option').nth(1)).toBeAttached()
  await oficinas.selectOption({ index: 1 })
  await page.getByRole('button', { name: /Incidencia general de la oficina/ }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('textbox', { name: 'Asunto', exact: true }).fill('Corte de conexión en la oficina de la prueba')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Asignar a').selectOption('libre')
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/tickets/manual') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Registrar ticket', exact: true }).click()
  expect((await respuesta).status()).toBe(201)
  await expect(page.getByText('Corte de conexión en la oficina de la prueba', { exact: true })).toBeVisible()
  await expect(page.getByText('Equipo por identificar', { exact: true })).toBeVisible()
  await expect(page.getByText('Reportado para la oficina', { exact: true })).toBeVisible()
})

test('el alta manual conserva la descripción al cambiar de zona o elegir mis equipos', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel/tickets/nuevo')
  const asunto = page.getByRole('textbox', { name: 'Asunto', exact: true })
  await page.getByRole('button', { name: 'Una oficina', exact: true }).click()
  const oficinas = page.getByLabel('Oficina afectada')
  await expect(oficinas.locator('option').nth(1)).toBeAttached()
  await oficinas.selectOption({ index: 1 })
  const zonas = page.getByLabel('Zona de la oficina')
  await expect(zonas.locator('option').nth(1)).toBeAttached()
  await page.getByRole('button', { name: /Incidencia general de la oficina/ }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await asunto.fill('Incidencia propia de prueba')
  await page.getByRole('button', { name: 'Anterior' }).click()
  await zonas.selectOption({ index: 1 })
  await expect(oficinas).toHaveValue('')
  await page.getByRole('button', { name: 'Mis propias incidencias' }).click()
  await expect(page.getByRole('combobox', { name: 'Persona afectada' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'De la oficina', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /Equipo por identificar/ }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(asunto).toHaveValue('Incidencia propia de prueba')
  await page.getByRole('button', { name: 'Continuar' }).click()
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/tickets/manual') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Registrar ticket', exact: true }).click()
  const enviado = await respuesta
  expect(enviado.status()).toBe(201)
  const ticketId = (await enviado.json()).ticket.id
  const detalle = await page.evaluate(async id => {
    const respuesta = await fetch(`/api/tickets/${id}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('ma.acceso')}` } })
    return respuesta.json()
  }, ticketId)
  expect(detalle.afectado_id).toBeTruthy()
  expect(detalle.afectado_id).toBe(detalle.reportante_id)
})

test('origen del reporte se combina con los filtros y se conserva al recargar', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel/tickets?vista=todos_estados&prioridad=media')
  await page.getByRole('button', { name: 'Añadir filtro' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Origen del reporte', exact: true }).click()
  const origen = page.getByRole('dialog')
  const respuesta = page.waitForResponse(r => {
    const url = new URL(r.url())
    return url.pathname === '/api/tickets' && url.searchParams.get('origen') === 'administrador'
      && url.searchParams.get('prioridad') === 'media'
  })
  await origen.getByRole('button', { name: 'Registro de administrador', exact: true }).click()
  await origen.getByRole('button', { name: 'Aplicar filtro' }).click()
  expect((await respuesta).status()).toBe(200)
  await page.reload()
  await expect(page.getByRole('list', { name: 'Filtros activos' }).getByRole('button', { name: /Origen del reporte.*Registro de administrador/ })).toBeVisible()
})

test('el perfil de TI indica cómo reasignar antes de desactivar', async ({ page }) => {
  await entrar(page, 'administrador')
  const id = await page.evaluate(async () => {
    const headers = { Authorization: `Bearer ${sessionStorage.getItem('ma.acceso')}` }
    const respuesta = await fetch('/api/equipo-ti/panel', { headers })
    const datos = await respuesta.json() as { items: { tecnico_id: string; rol: string; carga_asignados: number }[] }
    return datos.items.find(t => t.rol === 'tecnico' && t.carga_asignados > 0)?.tecnico_id
  })
  expect(id).toBeTruthy()
  await page.goto(`/panel/usuarios/${id}`)
  await page.getByRole('tab', { name: 'Cuenta y edición' }).click()
  await page.getByRole('button', { name: 'Desactivar cuenta', exact: true }).click()
  const dialogo = page.getByRole('dialog')
  const enlace = dialogo.getByRole('link', { name: 'Reasignar sus tickets antes de desactivar' })
  await expect(enlace).toHaveAttribute('href', new RegExp(`tecnico_id=${id}$`))
  const respuesta = page.waitForResponse(r => r.url().endsWith(`/api/usuarios/${id}`) && r.request().method() === 'PATCH')
  await dialogo.getByRole('button', { name: 'Desactivar', exact: true }).click()
  expect((await respuesta).status()).toBe(409)
  await expect(page.getByText('Reasigna los tickets abiertos de esta cuenta antes de desactivarla.')).toBeVisible()
})

test('el resumen abre las fallas sin duplicar equipos y mantiene la bandeja completa', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.getByRole('button', { name: /Equipos con falla física confirmada/ }).click()
  const panel = page.getByRole('dialog')
  await expect(panel.getByRole('status')).toHaveText(/\d+ registros?/i)
  await panel.getByRole('link', { name: 'Abrir todos los tickets de respaldo' }).click()
  await expect(page).toHaveURL(/falla_fisica_confirmada=1/)
  await expect(page.getByRole('list', { name: 'Filtros activos' }).getByRole('button', { name: /^Falla física confirmada/ })).toBeVisible()
})
