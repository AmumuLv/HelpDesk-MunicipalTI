import { expect, test } from '@playwright/test'
import { entrar } from './utilidades'

test('los perfiles TI abren desde disponibilidad y horarios, y se guarda el horario real', async ({ page, request }) => {
  const acceso = await request.post('/api/auth/login', { data: { correo: 'admin@demo.local', password: 'Demo12345', acceso: 'ti' } })
  expect(acceso.ok()).toBe(true)
  const sesion = await acceso.json()
  const headers = { Authorization: `Bearer ${sesion.access_token}` }
  const miembros = await request.get('/api/equipo-ti/tecnicos', { headers })
  expect(miembros.ok(), await miembros.text()).toBe(true)
  const persona = (await miembros.json()).items.find((t: { nombre: string }) => t.nombre === 'Jorge Castillo Vera')
  expect(persona).toBeTruthy()
  const perfil = await request.get(`/api/equipo-ti/${persona.id}`, { headers })
  expect(perfil.ok(), await perfil.text()).toBe(true)
  const tecnico = { ...persona, horario: (await perfil.json()).horario }
  await entrar(page, 'administrador')
  await page.goto('/panel/equipo-ti')
  await page.getByLabel('Buscar integrante TI').fill(tecnico.nombre)
  await page.getByRole('link', { name: tecnico.nombre, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/panel/usuarios/${tecnico.id}$`))
  await expect(page.getByRole('heading', { name: 'Perfil de técnico TI', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Editar horario completo', exact: true }).click()
  const tarjeta = page.getByRole('form', { name: `Horario de ${tecnico.nombre}`, exact: true })
  await tarjeta.getByRole('button', { name: 'Editar horario', exact: true }).click()
  const [indice, dia] = Object.entries(tecnico.horario.dias).find(([, configuracion]) => {
    const c = configuracion as { libre: boolean; tramos: unknown[] }
    return !c.libre && c.tramos.length
  })! as [string, { tramos: { entrada: string; salida: string }[] }]
  const nombreDia = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][Number(indice)]
  const entrada = tarjeta.getByLabel(`Entrada ${nombreDia} 1`, { exact: true })
  await expect(entrada).toHaveValue(dia.tramos[0].entrada)
  // Guardar el mismo horario permite comprobar persistencia sin dejar datos de prueba.
  await entrada.fill(dia.tramos[0].entrada === '09:00' ? '08:00' : '09:00')
  await entrada.fill(dia.tramos[0].entrada)
  const guardado = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith(`/api/equipo-ti/${tecnico.id}/horario`))
  await tarjeta.getByRole('button', { name: 'Guardar horario', exact: true }).click()
  expect((await guardado).status()).toBe(200)
  await page.reload()
  await expect(tarjeta).toBeVisible()
  await tarjeta.getByRole('button', { name: 'Editar horario', exact: true }).click()
  await expect(tarjeta.getByLabel(`Entrada ${nombreDia} 1`, { exact: true })).toHaveValue(dia.tramos[0].entrada)
  await page.locator(`a[href="/panel/usuarios/${tecnico.id}"]`).click()
  await expect(page.getByRole('heading', { name: 'Perfil de técnico TI', exact: true })).toBeVisible()
})

test('las zonas de la demo tienen colores distintos y estables entre organización y equipos', async ({ page }) => {
  await page.goto('/acceder/ti')
  await page.getByLabel('Correo institucional').fill('admin@demo.local')
  await page.getByLabel('Contraseña', { exact: true }).fill('Demo12345')
  await page.getByRole('button', { name: 'Ingresar al panel TI', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Usuarios', exact: true })).toBeVisible()
  await page.goto('/panel/organizacion')
  const colores = []
  for (const zona of ['Zona Complejo', 'Zona Mercado']) {
    const etiqueta = page.locator(`[data-zona="${zona.toUpperCase()}"]`).first()
    await expect(etiqueta).toBeVisible()
    colores.push(await etiqueta.locator('span').first().evaluate(el => getComputedStyle(el).backgroundColor))
  }
  expect(new Set(colores).size).toBe(2)
  await page.goto('/panel/equipos')
  const filtros = page.getByRole('region', { name: 'Búsqueda y filtros de equipos' })
  await filtros.getByText('Zona', { exact: true }).locator('..').getByRole('button').click()
  const zona = page.getByRole('dialog').getByRole('button', { name: 'Zona Complejo', exact: true })
  await expect(zona).toBeVisible()
  expect(await zona.locator('span[style]').first().evaluate(el => getComputedStyle(el).color)).toBe(colores[0])
})
