// Packs the trained boards and some held-out doodles into src/data.mjs.
// usage: node train/make-data.mjs dataDir board.txt snapshotPrefix count
// Doodles used here come after the first 10,000 of each kind, so training never saw them.
import fs from 'fs'
import { rasterize } from '../src/raster.mjs'
import { G, ROWS, vote, mulberry } from '../src/engine.mjs'
const [, , dir, board, prefix, count] = process.argv
const NAMES = ['ice_cream', 'fish', 'house', 'umbrella'], SKIP = 10000, TEST = 2000
const held = NAMES.map(n => {
  const out = []; let seen = 0
  for (const l of fs.readFileSync(`${dir}/${n}.ndjson`, 'utf8').split('\n')) {
    let d; try { d = JSON.parse(l) } catch { continue }
    if (!d.recognized || seen++ < SKIP) continue
    out.push(d.drawing); if (out.length === TEST) break
  }
  if (out.length < TEST) throw new Error(`${n}: only ${out.length} held-out doodles`)
  return out
})
const pack = on => { const b = Buffer.alloc(18); on.forEach((v, c) => { if (v) b[c >> 3] |= 1 << (c & 7) }); return b }
const all = []
for (let i = 0; i < TEST; i++) for (let k = 0; k < 4; k++) all.push(rasterize(held[k][i], G))
fs.writeFileSync('test-doodles.bin', Buffer.concat(all.map(pack)))

const load = f => {
  const l = fs.readFileSync(f, 'utf8').trim().split('\n'), p = l.slice(0, G * ROWS).map(s => s.split(' ').map(Number))
  return { p: p.map(([on, x, y]) => on ? [+x.toFixed(3), +y.toFixed(3)] : 0), l: l[G * ROWS].trim().split(' ').map(Number) }
}
const files = Array.from({ length: +count }, (_, i) => `${prefix}${String(i).padStart(2, '0')}`)
const snaps = [...files, board].map((f, i) => {
  const s = load(f), b = { pegs: s.p.map(p => p ? { x: p[0], y: p[1] } : null), labels: s.l }, rnd = mulberry(1)
  let right = 0
  all.forEach((on, j) => { const v = vote(on, b, 3, rnd), t = Math.max(...v); if (v[j % 4] === t) right += 1 / v.filter(x => x === t).length })
  s.acc = i < files.length ? Math.round(100 * right / all.length) : Math.round(1000 * right / all.length) / 10
  s.tries = i === 0 ? 0 : i < files.length ? 125 * 2 ** (i - 1) : +process.env.TRIES
  console.log(f, s.tries, (100 * right / all.length).toFixed(2) + '%', s.p.filter(Boolean).length, 'pegs')
  return s
})
const doodles = []
for (let i = 0; i < 12; i++) for (let k = 0; k < 4; k++) doodles.push({ k, s: held[k][i] })
fs.writeFileSync('src/data.mjs', 'export default ' + JSON.stringify({ snaps, doodles, test: Buffer.concat(all.slice(0, 400).map(pack)).toString('base64') }) + '\n')
