// Puts everything into one file: index.html
import fs from 'fs'
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')
const strip = s => s.replace(/^import .*\n/gm, '').replace(/^export default /m, 'const DATA = ').replace(/^export /gm, '')
const font = w => `@font-face{font-family:Fredoka;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(new URL(`fredoka-${w}.woff2`, import.meta.url)).toString('base64')})}`
const code = ['raster.mjs', 'engine.mjs', 'data.mjs', 'app.mjs'].map(f => strip(read(f))).join('\n')
fs.writeFileSync(new URL('../index.html', import.meta.url), read('index.html').replace('/*FONT*/', () => font(500) + '\n' + font(600)).replace('/*CODE*/', () => code))
