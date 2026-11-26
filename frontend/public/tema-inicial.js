// Se aplica antes de pintar y sin scripts inline, compatible con CSP estricta.
;(function () {
  var tema = 'claro'
  try {
    if (localStorage.getItem('ma.tema') === 'oscuro') tema = 'oscuro'
  } catch (e) { /* El tema claro funciona sin almacenamiento. */ }
  document.documentElement.dataset.tema = tema
  var meta = document.querySelector('meta[name="color-scheme"]')
  if (meta) meta.setAttribute('content', tema === 'oscuro' ? 'dark' : 'light')
})()
