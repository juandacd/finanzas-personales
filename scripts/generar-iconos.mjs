#!/usr/bin/env node
/**
 * Genera los PNG de la app a partir de los SVG de public/icons (se ejecutan una
 * vez y se commitean; no forman parte del build).
 *
 *   npm run iconos
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url))
const normal = readFileSync(dir + 'icono.svg')
const maskable = readFileSync(dir + 'icono-maskable.svg')

const salidas = [
  [normal, 192, 'icono-192.png'],
  [normal, 512, 'icono-512.png'],
  [maskable, 512, 'icono-maskable-512.png'],
  [normal, 180, 'apple-touch-icon.png'],
  [normal, 32, 'favicon-32.png'],
]
for (const [svg, tam, nombre] of salidas) {
  const png = await sharp(svg, { density: 384 }).resize(tam, tam).png().toBuffer()
  writeFileSync(dir + nombre, png)
  console.log(`${nombre} (${tam}x${tam}, ${png.length} bytes)`)
}
