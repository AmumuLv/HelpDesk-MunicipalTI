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
  await page.goto('/panel/tickets/nuevo')
  await expect(page.getByRole('list', { name: 'Progreso del registro' }).locator('[aria-current]')).toContainText('Identificar')
  await expect(page.getByLabel('Asunto')).toBeHidden()
  await page.getByRole('button', { name: 'Una oficina', exact: true }).click()
  const oficina = page.getByLabel('Oficina afectada')
  await expect.poll(() => oficina.locator('option').count()).toBeGreaterThan(1)
  await oficina.selectOption({ index: 1 })
  await captura(page, '01-identificar-claro-1366')
  await page.getByRole('button', { name: 'Continuar' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator(':focus')).toHaveText('Describe la incidencia')
  const asunto = 'Interrupción ficticia de la red de oficina'
  await page.getByLabel('Asunto', { exact: false }).fill(asunto)
  await page.getByLabel('Descripción', { exact: false }).fill('La conexión a Internet se interrumpe en el área.')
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
  await expect(page.getByText(codigo, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Abrir ticket' }).click()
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
  await page.getByRole('button', { name: 'Registrar avance', exact: true }).click()
  const avance = page.getByRole('region', { name: 'Registrar avance' })
  await avance.getByLabel('Trabajo realizado y resultado').fill('Se comprobó la conectividad en el área de prueba.')
  await avance.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(avance).toBeHidden()
  await expect(page.getByText('Se comprobó la conectividad en el área de prueba.', { exact: true })).toBeVisible()
  await captura(page, '08-atencion-oscuro-1920')
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click()
  const terminar = page.getByRole('dialog', { name: 'Finalizar ticket' })
  await terminar.getByLabel('Diagnóstico', { exact: true }).selectOption('conectividad')
  await terminar.getByLabel('Trabajo realizado y resultado').fill('Se restableció y verificó el acceso.')
  await expect(terminar.getByRole('button', { name: 'Cerrar ticket' })).toBeDisabled()
  await terminar.getByLabel('Resultado de la incidencia').selectOption('solucion')
  await terminar.getByText('Vista previa para el trabajador', { exact: true }).click()
  await captura(page, '05-finalizar-oscuro-1920')
  const axe = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
  expect(axe.violations.filter(fallo => fallo.impact === 'critical' || fallo.impact === 'serious')).toEqual([])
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
  await page.getByText('Equipo por identificar o servicio sin equipo').click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Asunto').fill('Prueba ficticia de correo institucional')
  await page.getByLabel('Categoría', { exact: true }).selectOption('Correo / Cuenta')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('heading', { name: 'Asignar y registrar' })).toBeVisible()
  expect(consultas).toBe(0)
})
