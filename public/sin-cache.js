// Interruptor de emergencia de la PWA: abrir /?sin-cache=1 desregistra el
// service worker, borra las cachés y recarga la app sin el parámetro.
;(function () {
  if (!/[?&]sin-cache=1/.test(location.search)) return
  var tareas = []
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
    tareas.push(
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister() }))
      }),
    )
  }
  if (window.caches && caches.keys) {
    tareas.push(
      caches.keys().then(function (claves) {
        return Promise.all(claves.map(function (k) { return caches.delete(k) }))
      }),
    )
  }
  Promise.all(tareas).catch(function () {}).then(function () {
    location.replace('/')
  })
})()
