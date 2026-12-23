// Turns Quick, Draw! doodles into 12x12 grids for the trainer: one byte per cell, 10,000 doodles per kind.
// usage: node train/make-grids.mjs dataDir grids.bin
import fs from 'fs'
import { rasterize } from '../src/raster.mjs'
import { G } from '../src/engine.mjs'
const [, , dir, out] = process.argv, all = []
for (const kind of ['ice_cream', 'fish', 'house', 'umbrella']) {
  let n = 0
  for (const line of fs.readFileSync(`${dir}/${kind}.ndjson`, 'utf8').split('\n')) {
    let d; try { d = JSON.parse(line) } catch { continue } // the last line of a partial download is cut off
    if (!d.recognized) continue
    all.push(rasterize(d.drawing, G))
    if (++n === 10000) break
  }
  if (n < 10000) throw new Error(`${kind}: only ${n} doodles`)
}
fs.writeFileSync(out, Buffer.concat(all))
