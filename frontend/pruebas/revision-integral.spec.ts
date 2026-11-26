import { expect, test } from '@playwright/test'
import { entrar } from './utilidades'

test.use({ colorScheme: 'dark' })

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
