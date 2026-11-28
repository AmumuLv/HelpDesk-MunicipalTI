const { chromium } = require('playwright')
const { default: AxeBuilder } = require('@axe-core/playwright')
const { mkdir } = require('node:fs/promises')
const assert = require('node:assert/strict')
const path = require('node:path')

async function revisar() {
  const salida = process.env.EXPLORADOR_CAPTURAS
  assert(salida)
  await mkdir(salida, { recursive: true })
  const navegador = await chromium.launch()
  try {
    const contexto = await navegador.newContext({ locale: 'es-PE', timezoneId: 'America/Lima' })
    const pagina = await contexto.newPage()
    await pagina.goto('http://127.0.0.1:18180/acceder')
    await pagina.getByLabel('Correo institucional').fill(process.env.EXPLORADOR_DEMO_CORREO)
    await pagina.getByLabel('Contraseña', { exact: true }).fill(process.env.EXPLORADOR_DEMO_CLAVE)
    await pagina.getByRole('button', { name: 'Entrar', exact: true }).click()
    await pagina.getByRole('heading', { name: 'Resumen', exact: true }).waitFor()
    await pagina.goto('http://127.0.0.1:18180/panel/tickets?vista=todos_estados')
    await pagina.getByRole('heading', { name: 'Gestión de tickets', exact: true }).waitFor()
    await pagina.getByRole('table').first().waitFor()
    assert.equal(await pagina.getByRole('dialog').count(), 0)
    const errores = []
    pagina.on('pageerror', error => errores.push(error.message))
    const explorador = pagina.locator('.explorador-tickets')
    async function capturar(nombre, ambito = '.explorador-tickets', paginaCompleta = true) {
      const desborde = await explorador.evaluate(nodo =>
        nodo.scrollWidth > nodo.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      assert(!desborde, `Desbordamiento de la vista en ${nombre}`)
      const resultado = await new AxeBuilder({ page: pagina }).include(ambito).analyze()
      const graves = resultado.violations.filter(v => ['serious', 'critical'].includes(v.impact))
      assert.deepEqual(graves.map(v => [v.id, v.nodes.map(n => n.target)]), [], nombre)
      await pagina.screenshot({ path: path.join(salida, nombre + '.png'), animations: 'disabled', fullPage: paginaCompleta })
      console.log(`${nombre}: sin desbordamiento de página ni infracciones serias o críticas de axe`)
    }
    async function ajustarBarra(contraida) {
      const selector = pagina.getByRole('button', { name: contraida ? 'Ampliar el menú' : 'Reducir el menú a iconos', exact: true })
      if (!(await selector.isVisible())) await pagina.keyboard.press('Control+b')
      await selector.waitFor()
      await pagina.waitForFunction(plegada => {
        const barra = document.querySelector('.ti-navegacion')
        return barra && Math.abs(barra.getBoundingClientRect().width - (plegada ? 72 : 256)) < 2
      }, contraida)
    }
    for (const tema of ['claro', 'oscuro']) {
      if (tema === 'oscuro') await pagina.getByRole('button', { name: 'Cambiar a tema oscuro' }).click()
      await pagina.locator(`html[data-tema="${tema}"]`).waitFor()
      for (const [width, height] of [[1920, 1080], [1366, 768]]) {
        await pagina.setViewportSize({ width, height })
        await ajustarBarra(false)
        await capturar(`tickets-${width}x${height}-${tema}-expandido`)
        await ajustarBarra(true)
        await capturar(`tickets-${width}x${height}-${tema}-contraido`)
      }
    }
    await pagina.setViewportSize({ width: 390, height: 844 })
    await capturar('tickets-390x844-oscuro')
    await pagina.getByRole('button', { name: 'Cambiar a tema claro' }).click()
    await pagina.locator('html[data-tema="claro"]').waitFor()
    await capturar('tickets-390x844-claro')
    await pagina.setViewportSize({ width: 1366, height: 768 })
    await ajustarBarra(false)

    const buscador = pagina.getByRole('combobox', { name: 'Buscar tickets' })
    await buscador.fill('Computadora')
    await pagina.getByRole('listbox', { name: 'Sugerencias de tickets' }).waitFor()
    await capturar('sugerencias', '.explorador-tickets', false)
    await buscador.press('Escape')
    await pagina.getByRole('button', { name: 'Añadir filtro', exact: true }).click()
    await pagina.getByRole('dialog', { name: 'Añadir filtro' }).waitFor()
    await capturar('filtros-progresivos', '[role="dialog"]', false)
    await pagina.keyboard.press('Escape')
    await pagina.getByRole('button', { name: 'Explorar resultados', exact: true }).click()
    const facetas = pagina.getByRole('dialog', { name: 'Explorar resultados' })
    await facetas.getByText(/tickets en esta consulta/).waitFor()
    await facetas.getByLabel('Distribuir por').selectOption('oficina_id')
    await capturar('facetas', '[role="dialog"]', false)
    await pagina.keyboard.press('Escape')
    const fila = pagina.getByRole('row').filter({ hasText: /TKT-\d{4}-\d+/ }).first()
    await fila.getByText(/TKT-\d{4}-\d+/).first().click()
    await pagina.getByRole('button', { name: 'Abrir ticket completo', exact: true }).waitFor()
    await capturar('vista-rapida', '[role="dialog"]', false)
    assert.deepEqual(errores, [])
    console.log('Chromium: sin errores de JavaScript durante la matriz visual.')
  } finally {
    await navegador.close()
  }
}

revisar().catch(error => { console.error(error); process.exitCode = 1 })
