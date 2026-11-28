import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { entrar } from './utilidades'
import { join } from 'node:path'

const categorias = [
  'Accesos y permisos', 'Correo / Cuenta', 'Equipo lento', 'Formateo', 'Hardware', 'Impresora',
  'Internet / Red', 'No enciende', 'Otros', 'Red / Conectividad', 'Sistema / Programa', 'Software instalado', 'Sin clasificar',
]

async function captura(page: Page, nombre: string) {
  if (!process.env.CICLO_CAPTURAS) return
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.screenshot({ path: join(process.env.CICLO_CAPTURAS, nombre + '.png'), animations: 'disabled' })
}

test('TI registra una oficina sin equipo, conserva borrador, edita y finaliza', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await entrar(page, 'administrador')
  let consultas = 0
  await page.route('**/api/auth/preferencia-ia', ruta => ruta.fulfill({ json: { recomendaciones_ia: true, recomendaciones_visibles: true } }))
  await page.route('**/api/ia/categoria-ticket', ruta => {
    consultas += 1
    return ruta.fulfill({ json: { categoria: 'Internet / Red', version: 'simulada', explicacion: 'Indicios de conectividad.' } })
  })
  await page.route('**/api/tickets/manual', ruta => ruta.fulfill({ status: 503, json: { mensaje: 'Fallo de guardado simulado' } }), { times: 1 })
  await page.route('**/api/oficinas/*/destinos-ticket', ruta => ruta.fulfill({ json: {
    grupo_bloqueado: 'oficina', conjuntos: [],
    equipos: [{ id: '64d200000000000000000001', nombre: 'Impresora de oficina de prueba', tipo: 'Impresora', grupo: 'oficina' }],
  } }))
  await page.goto('/panel/tickets/nuevo')
  await expect(page.getByRole('list', { name: 'Progreso del registro' }).locator('[aria-current]')).toContainText('Identificar')
  await expect(page.getByLabel('Asunto')).toBeHidden()
  await page.getByRole('button', { name: 'Una oficina', exact: true }).click()
  const oficina = page.getByLabel('Oficina afectada')
  await expect.poll(() => oficina.locator('option').count()).toBeGreaterThan(1)
  await oficina.selectOption({ index: 1 })
  const impresora = page.getByRole('button', { name: /Impresora de oficina de prueba/ })
  await expect(impresora).toBeVisible()
  await impresora.click()
  await expect(impresora).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /Incidencia general de la oficina/ }).click()
  await expect(impresora).toBeVisible()
  await expect(impresora).toHaveAttribute('aria-pressed', 'false')
  await captura(page, '01-identificar-claro-1366')
  await page.getByRole('button', { name: 'Continuar' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator(':focus')).toHaveText('Describe la incidencia')
  const asunto = 'Interrupción ficticia de la red de oficina'
  await page.getByLabel('Asunto', { exact: false }).fill(asunto)
  await page.getByLabel('Descripción', { exact: false }).fill('La conexión a Internet se interrumpe en el área.')
  await expect(page.getByLabel('Buscar categoría')).toHaveCount(0)
  const selectorArchivo = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Adjuntar archivos' }).click()
  await (await selectorArchivo).setFiles({ name: 'evidencia.txt', mimeType: 'text/plain', buffer: Buffer.from('Prueba visual') })
  await expect(page.getByText('evidencia.txt', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Quitar evidencia.txt' }).click()
  await expect(page.getByText('evidencia.txt', { exact: true })).toHaveCount(0)
  const opciones = page.getByLabel('Categoría', { exact: true })
  await expect.poll(() => opciones.locator('option').allTextContents()).toEqual(expect.arrayContaining(categorias))
  await expect(page.getByRole('button', { name: 'Usar', exact: true })).toBeVisible()
  await captura(page, '02-sugerencia-categoria-claro-1366')
  await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Usar', exact: true })).toHaveCount(0)
  await opciones.selectOption('Internet / Red')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Anterior' }).click()
  await expect(page.getByRole('button', { name: 'Usar', exact: true })).toHaveCount(0)
  expect(consultas).toBe(1)
  await page.getByRole('button', { name: 'Continuar' }).click()
  const guardar = page.getByRole('button', { name: 'Registrar ticket', exact: true })
  await captura(page, '03-asignar-claro-1366')
  await guardar.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Fallo de guardado simulado' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Asignar y registrar' })).toBeVisible()
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/tickets/manual') && r.status() === 201)
  await guardar.click()
  const alta = await respuesta
  const codigo = (await alta.json()).ticket.codigo
  await expect(page.getByRole('heading', { name: codigo, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Iniciar atención' }).click()
  await page.getByRole('button', { name: 'Poner en espera' }).click()
  const espera = page.getByRole('dialog', { name: 'Poner en espera' })
  await espera.getByLabel('Motivo de espera').fill('Confirmación de conectividad.')
  await captura(page, '03-espera-claro-1366')
  await espera.getByRole('button', { name: 'Guardar motivo' }).click()
  await expect(page.getByRole('button', { name: 'Reanudar' })).toBeVisible()
  await page.getByRole('button', { name: 'Reanudar' }).click()
  await page.getByRole('button', { name: 'Editar', exact: true }).click()
  const editar = page.getByRole('dialog', { name: 'Editar ticket' })
  await expect(editar.getByLabel('Título de la incidencia')).toHaveValue(asunto)
  await expect(editar.getByLabel('Equipo o computadora afectada')).toBeVisible()
  await expect(editar.getByText('Primero registra o asigna la computadora', { exact: false })).toHaveCount(0)
  await editar.getByLabel('Prioridad').selectOption('alta')
  expect(consultas).toBe(1)
  await page.setViewportSize({ width: 1920, height: 1080 })
  await captura(page, '04-edicion-claro-1920')
  await editar.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(editar).toBeHidden()
  await page.getByRole('button', { name: 'Reducir el menú a iconos' }).click()
  await expect(page.getByRole('button', { name: 'Ampliar el menú' })).toBeVisible()
  await page.getByRole('button', { name: 'Cambiar a tema oscuro' }).click()
  let recuperaciones = 0
  await page.route('**/api/tickets/*/ia/soluciones-similares', ruta => {
    recuperaciones += 1
    return ruta.fulfill({ json: { items: [{ id: '64d200000000000000000001', codigo: 'TKT-LAB-SIM', asunto: 'Corte ficticio', categoria: 'Internet / Red', solucion: 'Se verificó el acceso luego de restablecer el servicio.' }] } })
  })
  expect(recuperaciones).toBe(0)
  await page.getByRole('button', { name: 'Consultar soluciones similares' }).click()
  const similares = page.getByRole('dialog', { name: 'Soluciones similares' })
  await expect(similares.getByText('Se verificó el acceso luego de restablecer el servicio.')).toBeVisible()
  expect(recuperaciones).toBe(1)
  await captura(page, '07-soluciones-similares-oscuro-1920')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Registrar avance', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click()
  const pendiente = page.getByRole('dialog', { name: 'Finalizar ticket' })
  await pendiente.getByText('Reparación o trámite pendiente', { exact: true }).click()
  await expect(pendiente.getByRole('region', { name: 'Qué cambiará al guardar' })).toContainText('El ticket seguirá abierto')
  await pendiente.getByLabel('Qué se hizo y cuál fue el resultado').fill('Se comprobó la conectividad en el área de prueba.')
  await pendiente.getByRole('button', { name: 'Guardar y mantener abierto' }).click()
  await expect(pendiente).toBeHidden()
  await expect(page.getByText('Se comprobó la conectividad en el área de prueba.', { exact: true })).toBeVisible()
  await captura(page, '08-atencion-oscuro-1920')
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click()
  const terminar = page.getByRole('dialog', { name: 'Finalizar ticket' })
  await terminar.getByLabel('Qué se hizo y cuál fue el resultado').fill('Se restableció y verificó el acceso.')
  const impacto = terminar.getByRole('region', { name: 'Qué cambiará al guardar' })
  await expect(impacto).toContainText('El ticket saldrá de los abiertos')
  await expect(impacto).toContainText('Inventario')
  const resultadoEscrito = terminar.getByLabel('Qué se hizo y cuál fue el resultado')
  await expect.poll(async () => (await impacto.boundingBox())!.x > (await resultadoEscrito.boundingBox())!.x).toBe(true)
  await captura(page, '05-finalizar-oscuro-1920')
  const axe = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
  expect(axe.violations.filter(fallo => fallo.impact === 'critical' || fallo.impact === 'serious')).toEqual([])
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => terminar.evaluate(elemento => elemento.scrollWidth <= elemento.clientWidth)).toBe(true)
  await impacto.scrollIntoViewIfNeeded()
  await captura(page, '10-impacto-oscuro-390')
  await terminar.getByRole('button', { name: 'Cerrar ticket' }).click()
  await expect(page.getByRole('button', { name: 'Reabrir ticket', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await captura(page, '06-atencion-oscuro-390')
})

test('la preferencia desactivada evita enviar el borrador a la IA', async ({ page }) => {
  await entrar(page, 'administrador')
  let consultas = 0
  await page.route('**/api/auth/preferencia-ia', ruta => ruta.fulfill({ json: { recomendaciones_ia: false, recomendaciones_visibles: false } }))
  await page.route('**/api/ia/categoria-ticket', ruta => { consultas += 1; return ruta.abort() })
  await page.goto('/panel/tickets/nuevo')
  await page.getByRole('button', { name: 'Mis propias incidencias' }).click()
  await page.getByRole('button', { name: /Equipo por identificar/ }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Asunto').fill('Prueba ficticia de correo institucional')
  await page.getByLabel('Categoría', { exact: true }).selectOption('Correo / Cuenta')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { name: 'Asignar y registrar' })).toBeVisible()
  expect(consultas).toBe(0)
})

test('la asignación muestra disponibilidad y trabajo sin buscar al técnico', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.route('**/api/equipo-ti/tecnicos', ruta => ruta.fulfill({ json: { items: [
    { id: '64d200000000000000000002', nombre: 'Técnico Demo Norte', rol: 'tecnico' },
    { id: '64d200000000000000000003', nombre: 'Técnica Demo Sur', rol: 'tecnico' },
  ] } }))
  await page.route('**/api/equipo-ti/panel', ruta => ruta.fulfill({ json: { items: [
    { tecnico_id: '64d200000000000000000002', estado: 'ausente', etiqueta: 'Ausente', carga_asignados: 2 },
    { tecnico_id: '64d200000000000000000003', estado: 'ocupado', etiqueta: 'Ocupada', carga_asignados: 4, carga_espera: 1,
      ticket_actual_codigo: 'TKT-DEMO', ticket_actual_asunto: 'Revisar la impresora' },
  ] } }))
  await page.goto('/panel/tickets/nuevo')
  await page.getByRole('button', { name: 'Mis propias incidencias' }).click()
  await page.getByRole('button', { name: /Equipo por identificar/ }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('textbox', { name: 'Asunto', exact: true }).fill('Consulta de muestra para asignación')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Asignar a').selectOption('equipo')
  const norte = page.getByRole('button', { name: /Técnico Demo Norte/ })
  const sur = page.getByRole('button', { name: /Técnica Demo Sur/ })
  await expect(norte).toContainText('Ausente')
  await expect(sur).toContainText('4 pendientes · 1 en espera')
  await expect(sur).toContainText('Revisar la impresora')
  await sur.click()
  await expect(sur).toHaveAttribute('aria-pressed', 'true')
  await expect(norte).toBeVisible()
  await captura(page, '09-equipo-ti')
})
