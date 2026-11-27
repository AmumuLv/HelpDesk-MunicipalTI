import { expect, test } from '@playwright/test'
import { entrar } from './utilidades'

test.use({ colorScheme: 'dark' })

test('el resumen enlaza los indicadores con los filtros de la bandeja', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel')
  await expect(page.getByRole('heading', { name: 'Incidencias e inventario' })).toBeVisible()
  const tabla = page.getByRole('table', { name: 'Oficinas con más incidencias' })
  const enlace = tabla.getByRole('link', { name: /en total$/ }).first()
  await expect(enlace).toBeVisible()
  const href = await enlace.getAttribute('href')
  const filtros = new URLSearchParams(href?.split('?')[1])
  expect(filtros.has('fecha_desde')).toBeTruthy()
  expect(filtros.has('fecha_hasta')).toBeTruthy()
  const total = await enlace.innerText()
  await enlace.click()
  await expect(page).toHaveURL(/oficina_id=/)
  await expect(page.getByRole('heading', { name: 'Todos los tickets' })).toBeVisible()
  const resumen = page.locator('dl[aria-label="Tickets con los filtros aplicados"]')
  await expect(resumen.locator('dd').first()).toHaveText(total)
})

test('el resumen ejecutivo permite pasar de los indicadores al registro de respaldo', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel')
  const situacion = page.getByRole('region', { name: 'Situación de tickets' })
  await expect(situacion.getByRole('link', { name: /Total de tickets/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tickets creados por día' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Equipos que requieren atención' })).toBeVisible()
  await expect(page.getByRole('meter', { name: /^Carga de / }).first()).toBeVisible()

  await page.getByRole('link', { name: /Técnicos disponibles/ }).click()
  await expect(page).toHaveURL(/#carga-equipo$/)
  const vencidos = page.waitForResponse(respuesta => {
    const url = new URL(respuesta.url())
    return url.pathname === '/api/tickets' && url.searchParams.get('sla') === 'vencido'
  })
  await page.getByRole('button', { name: 'SLA vencido', exact: true }).click()
  expect((await vencidos).status()).toBe(200)
  const verTickets = page.getByRole('link', { name: 'Abrir vista completa' })
  await expect(verTickets).toHaveAttribute('href', /sla=vencido/)
  await page.getByRole('button', { name: 'Sin asignar', exact: true }).click()
  await expect(verTickets).toHaveAttribute('href', /vista=sin_asignar/)

  await page.getByRole('button', { name: 'Cambiar a tema oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'oscuro')
  await expect(situacion.getByRole('link', { name: /Total de tickets/ })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(situacion.getByRole('link', { name: /Total de tickets/ })).toBeVisible()
  expect(await situacion.evaluate(elemento => elemento.scrollWidth <= elemento.clientWidth + 1)).toBeTruthy()

  const valoraciones = page.getByRole('link', { name: /Satisfacción de atención/ })
  await expect(valoraciones).toHaveAttribute('href', /con_valoracion=1/)
  await valoraciones.click()
  await expect(page).toHaveURL(/con_valoracion=1/)
  await expect(page.getByLabel('Valoración', { exact: true })).toHaveValue('1')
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
  await page.getByLabel('Destino del reporte').selectOption('oficina')
  const oficinas = page.getByLabel('Oficina afectada')
  await expect(oficinas.locator('option').nth(1)).toBeAttached()
  await oficinas.selectOption({ index: 1 })
  await expect(page.getByText('Equipo por identificar', { exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Asunto', exact: true }).fill('Corte de conexión en la oficina de la prueba')
  await page.getByLabel('Asignar a').selectOption('sin_asignar')
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/tickets/manual') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Registrar ticket', exact: true }).click()
  expect((await respuesta).status()).toBe(201)
  await expect(page.getByRole('heading', { name: 'Corte de conexión en la oficina de la prueba', exact: true }).first()).toBeVisible()
  await expect(page.getByText('Equipo por identificar', { exact: true })).toBeVisible()
  await expect(page.getByText('Reportado para la oficina', { exact: true })).toBeVisible()
})

test('el alta manual conserva la descripción al cambiar de zona o elegir mis equipos', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel/tickets/nuevo')
  const asunto = page.getByRole('textbox', { name: 'Asunto', exact: true })
  await asunto.fill('Incidencia propia de prueba')
  const destino = page.getByLabel('Destino del reporte')
  await destino.selectOption('oficina')
  const oficinas = page.getByLabel('Oficina afectada')
  await expect(oficinas.locator('option').nth(1)).toBeAttached()
  await oficinas.selectOption({ index: 1 })
  const zonas = page.getByLabel('Zona de la oficina')
  await expect(zonas.locator('option').nth(1)).toBeAttached()
  await zonas.selectOption({ index: 1 })
  await expect(oficinas).toHaveValue('')
  await destino.selectOption('propio')
  await expect(page.getByRole('combobox', { name: 'Persona afectada' })).toHaveCount(0)
  await expect(asunto).toHaveValue('Incidencia propia de prueba')
  await expect(page.getByRole('button', { name: 'De la oficina', exact: true })).toHaveCount(0)
  await page.getByText('Equipo por identificar', { exact: true }).click()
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
  const origen = page.getByLabel('Origen del reporte')
  const respuesta = page.waitForResponse(r => {
    const url = new URL(r.url())
    return url.pathname === '/api/tickets' && url.searchParams.get('origen') === 'administrador'
      && url.searchParams.get('prioridad') === 'media'
  })
  await origen.selectOption('administrador')
  expect((await respuesta).status()).toBe(200)
  await page.reload()
  await expect(origen).toHaveValue('administrador')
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

test('el resumen abre los tickets detrás del conteo de fallas físicas', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.getByRole('link', { name: /equipos con falla física confirmada/ }).click()
  await expect(page).toHaveURL(/falla_fisica_confirmada=1/)
  await expect(page.getByRole('combobox', { name: 'Diagnóstico físico' })).toHaveValue('1')
})
