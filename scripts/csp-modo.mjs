#!/usr/bin/env node
/**
 * Cambia la CSP de vercel.json entre modo de prueba y modo que bloquea.
 *
 *   node scripts/csp-modo.mjs            -> muestra el modo actual
 *   node scripts/csp-modo.mjs reporte    -> Content-Security-Policy-Report-Only (solo avisa en consola)
 *   node scripts/csp-modo.mjs bloquear   -> Content-Security-Policy (bloquea lo no permitido)
 *
 * Solo cambia el NOMBRE de la cabecera; el valor (la política) no se toca.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const RUTA = fileURLToPath(new URL('../vercel.json', import.meta.url))
const REPORTE = 'Content-Security-Policy-Report-Only'
const BLOQUEAR = 'Content-Security-Policy'

const json = JSON.parse(readFileSync(RUTA, 'utf8'))
const cabeceras = (json.headers ?? []).flatMap((h) => h.headers ?? [])
const csp = cabeceras.find((h) => h.key === REPORTE || h.key === BLOQUEAR)
if (!csp) {
  console.error('vercel.json no tiene cabecera CSP.')
  process.exit(1)
}

const modo = process.argv[2]
if (!modo) {
  console.log(csp.key === REPORTE ? 'Modo actual: reporte (Report-Only)' : 'Modo actual: bloquear')
  process.exit(0)
}
if (modo !== 'reporte' && modo !== 'bloquear') {
  console.error('Uso: node scripts/csp-modo.mjs [reporte|bloquear]')
  process.exit(1)
}
csp.key = modo === 'reporte' ? REPORTE : BLOQUEAR
writeFileSync(RUTA, JSON.stringify(json, null, 2) + '\n')
console.log(`CSP en modo ${modo} (${csp.key}).`)
