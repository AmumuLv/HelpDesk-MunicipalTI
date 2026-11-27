const { chromium } = require('playwright')
const { default: AxeBuilder } = require('@axe-core/playwright')
const { mkdir } = require('node:fs/promises')
const path = require('node:path')
const assert = require('node:assert/strict')

async function revisar() {
  const salida = process.env.RESUMEN_CAPTURAS
  assert(salida, 'Define RESUMEN_CAPTURAS con el directorio de salida de las imágenes.')
  await mkdir(salida, { recursive: true })
  const navegador = await chromium.launch()
  try {
    const contexto = await navegador.newContext({ locale: 'es-PE', timezoneId: 'America/Lima' })
    const pagina = await contexto.newPage()
    await pagina.goto('http://127.0.0.1:18180/acceder')
    await pagina.getByLabel('Correo institucional').fill(process.env.RESUMEN_DEMO_CORREO)
    await pagina.getByLabel('Contraseña', { exact: true }).fill(process.env.RESUMEN_DEMO_CLAVE)
    await pagina.getByRole('button', { name: 'Entrar', exact: true }).click()
    await pagina.getByRole('heading', { name: 'Evolución de incidencias' }).waitFor()
    await pagina.getByRole('heading', { name: 'Satisfacción de atención' }).waitFor()
    await pagina.getByText('Sesión iniciada', { exact: true }).waitFor({ state: 'hidden' })
    const errores = []
    pagina.on('pageerror', error => errores.push(error.message))
    const resumen = pagina.locator('.resumen-ejecutivo')
    async function capturar(nombre) {
      const desborde = await resumen.evaluate(nodo =>
        nodo.scrollWidth > nodo.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      assert(!desborde, `Desbordamiento horizontal en ${nombre}`)
      const prueba = await new AxeBuilder({ page: pagina }).include('.resumen-ejecutivo').analyze()
      const serias = prueba.violations.filter(v => ['serious', 'critical'].includes(v.impact))
      assert.deepEqual(serias.map(v => [v.id, v.nodes.map(n => n.target)]), [], nombre)
      await pagina.screenshot({ path: path.join(salida, nombre + '.png'), animations: 'disabled', fullPage: true })
      console.log(`${nombre}: sin desbordamiento ni infracciones serias o críticas de axe`)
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
    for (const [tema, siguiente] of [['claro', 'oscuro'], ['oscuro', undefined]]) {
      await pagina.locator(`html[data-tema="${tema}"]`).waitFor()
      for (const [width, height] of [[1920, 1080], [1366, 768]]) {
        await pagina.setViewportSize({ width, height })
        await ajustarBarra(false)
        await capturar(`resumen-${width}x${height}-${tema}-expandido`)
        await ajustarBarra(true)
        await capturar(`resumen-${width}x${height}-${tema}-contraido`)
      }
      if (siguiente) await pagina.getByRole('button', { name: `Cambiar a tema ${siguiente}` }).click()
    }
    await pagina.setViewportSize({ width: 390, height: 844 })
    await capturar('resumen-390x844-oscuro')
    await pagina.getByRole('button', { name: 'Cambiar a tema claro' }).click()
    await capturar('resumen-390x844-claro')
    await pagina.setViewportSize({ width: 1366, height: 768 })
    await ajustarBarra(false)
    await pagina.getByRole('list', { name: 'Oficinas' }).getByRole('button', { name: /en total$/ }).first().click()
    await pagina.getByRole('dialog').getByText(/^\d+ registros?$/).waitFor()
    const auditoria = await new AxeBuilder({ page: pagina }).include('[role="dialog"]').analyze()
    const graves = auditoria.violations.filter(v => ['serious', 'critical'].includes(v.impact))
    assert.deepEqual(graves.map(v => [v.id, v.nodes.map(n => n.target)]), [])
    await pagina.screenshot({ path: path.join(salida, 'detalle-oficina.png'), animations: 'disabled' })
    console.log('detalle-oficina: sin infracciones serias o críticas de axe')
    assert.deepEqual(errores, [])
    console.log('Chromium: sin errores JavaScript en la matriz visual')
  } finally {
    await navegador.close()
  }
}

revisar().catch(error => { console.error(error); process.exitCode = 1 })
