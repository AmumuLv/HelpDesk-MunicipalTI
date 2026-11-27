import { expect, test } from '@playwright/test'
import { entrar } from './utilidades'

test.use({ colorScheme: 'dark' })

test('el resumen enlaza los indicadores con los filtros de la bandeja', async ({ page }) => {
  await entrar(page, 'administrador')
  await page.goto('/panel')
  await expect(page.getByRole('heading', { name: 'Incidencias e inventario' })).toBeVisible()
  const lista = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Oficinas', exact: true }) })
  const enlace = lista.locator('a[href*="oficina_id="]').first()
  await expect(enlace).toBeVisible()
  const href = await enlace.getAttribute('href')
  const filtros = new URLSearchParams(href?.split('?')[1])
  expect(filtros.has('fecha_desde')).toBeTruthy()
  expect(filtros.has('fecha_hasta')).toBeTruthy()
  await enlace.click()
  await expect(page).toHaveURL(/oficina_id=/)
  await expect(page.getByRole('heading', { name: 'Todos los tickets' })).toBeVisible()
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
