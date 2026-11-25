import { expect, test } from '@playwright/test'

const EQUIPO = 'aaaaaaaaaaaaaaaaaaaaaaaa'

test('la ficha solo muestra una probabilidad con una versión validada', async ({ page }) => {
  let estado = 'datos_insuficientes'
  await page.addInitScript(() => sessionStorage.setItem('ma.acceso', 'sesion-simulada'))
  await page.routeWebSocket('**/api/ws/**', () => {})
  await page.route('**/api/**', async (ruta) => {
    const url = new URL(ruta.request().url())
    if (!url.pathname.startsWith('/api/')) return ruta.continue()
    const camino = url.pathname.replace(/^\/api/, '')
    if (camino === '/auth/sesion' || camino === '/mi-perfil') {
      return ruta.fulfill({ json: { id: EQUIPO, nombre: 'Ana Prueba', rol: 'administrador', permisos: {}, csrf_token: 'csrf-simulado' } })
    }
    if (camino === '/activos/' + EQUIPO) {
      return ruta.fulfill({ json: {
        id: EQUIPO, nombre_equipo: 'Laptop ficticia', tipo: 'Laptop', completitud: 50,
        activo: true, estado: 'Operativo', faltantes: [], campos: {},
        alertas: [{ tipo: 'garantia', nivel: 'info', mensaje: 'Garantía vencida.' }],
        prediccion: {
          estado, version: estado === 'validado' ? 'ficticia' : null, probabilidad_estimada: 0.42, horizonte_dias: 90,
          hasta: '2026-12-01T00:00:00Z', motivo: 'Historial incompleto.', aviso: 'Objetivo: registrar un ticket.',
        },
      } })
    }
    return ruta.fulfill({ json: { items: [], esperados: [], opcionales: [], no_leidas: 0 } })
  })

  await page.goto('/panel/equipos/' + EQUIPO)
  await expect(page.getByText('Alerta preventiva (reglas)', { exact: true })).toBeVisible()
  await expect(page.getByText('Datos insuficientes para predecir', { exact: true })).toBeVisible()
  await expect(page.getByText(/de probabilidad de registrar/)).toHaveCount(0)

  estado = 'no_validado'
  await page.reload()
  await expect(page.getByText('Predicción sin validar', { exact: true })).toBeVisible()
  await expect(page.getByText(/de probabilidad de registrar/)).toHaveCount(0)

  estado = 'validado'
  await page.reload()
  await expect(page.getByText('Predicción validada (modelo)', { exact: true })).toBeVisible()
  await expect(page.getByText(/42.?% de probabilidad de registrar al menos un ticket/)).toBeVisible()
})
