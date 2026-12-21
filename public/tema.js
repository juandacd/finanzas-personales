// Evita el destello de tema equivocado: aplica la clase "dark" antes de que
// React pinte. Archivo externo (no inline) para no necesitar hash en la CSP.
;(function () {
  try {
    var t = localStorage.getItem('mf_tema')
    var dark = t === 'oscuro' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)
    if (dark) document.documentElement.classList.add('dark')
  } catch (e) {
    /* sin localStorage: se queda en claro */
  }
})()
