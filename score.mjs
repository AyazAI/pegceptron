// Scores the shipped pegs on 8,000 doodles that training never saw.
//   node score.mjs            the marbles pass by each other, as on the page
//   node score.mjs --bump     the marbles also knock into each other
//   node score.mjs --shaky 5  five times more wobble at the start
import fs from 'fs'
import DATA from './src/data.mjs'
import { G, RM, PHYS, marble, step, vote, mulberry } from './src/engine.mjs'
const arg = process.argv, bump = arg.includes('--bump'), NAMES = ['ice cream', 'fish', 'house', 'umbrella']
if (arg.includes('--shaky')) { const k = +arg[arg.indexOf('--shaky') + 1]; PHYS.jit *= k; PHYS.vj *= k }
const s = DATA.snaps.at(-1), board = { pegs: s.p.map(p => p ? { x: p[0], y: p[1] } : null), labels: s.l }
const raw = fs.readFileSync(new URL('test-doodles.bin', import.meta.url)), rnd = mulberry(2026)
const N = bump ? 800 : raw.length / 18

// Three waves, lowest row first, with equal-weight knocks between marbles in flight.
function voteBump(ink) {
  const v = [0, 0, 0, 0]; let live = [], wait = []
  for (let w = 0; w < 3; w++) for (let c = 0; c < G * G; c++) if (ink[c]) wait.push({ c, at: w * 96 + (G - 1 - Math.floor(c / G)) * 6 + Math.floor(rnd() * 6) })
  wait.sort((a, b) => a.at - b.at)
  for (let t = 0; live.length || wait.length; t++) {
    while (wait.length && wait[0].at <= t) live.push(marble(wait.shift().c, rnd))
    for (const m of live) step(m, board.pegs, board.labels.length)
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy
      if (d2 >= 4 * RM * RM || !d2) continue
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = RM - d / 2
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
      if (vn < 0) { const j2 = (1 + PHYS.e) / 2 * vn; a.vx += j2 * nx; a.vy += j2 * ny; b.vx -= j2 * nx; b.vy -= j2 * ny }
    }
    for (const m of live) if (m.slot >= 0) v[board.labels[m.slot]]++
    live = live.filter(m => m.slot === -2)
  }
  return v
}

const seen = NAMES.map(() => [0, 0, 0, 0])
let right = 0
for (let i = 0; i < N; i++) {
  const ink = new Uint8Array(G * G)
  for (let c = 0; c < G * G; c++) ink[c] = raw[i * 18 + (c >> 3)] >> (c & 7) & 1
  const v = bump ? voteBump(ink) : vote(ink, board, 3, rnd), top = Math.max(...v), best = [0, 1, 2, 3].filter(k => v[k] === top)
  const said = best[Math.floor(rnd() * best.length)] // a tie is settled by a coin
  seen[i % 4][said]++; if (said === i % 4) right++
}
console.log(`${right} of ${N} right: ${(100 * right / N).toFixed(1)}%\n\nrows: what was drawn, columns: what the marbles said`)
console.log(' '.repeat(12) + NAMES.map(n => n.padStart(11)).join(''))
seen.forEach((r, k) => console.log(NAMES[k].padEnd(12) + r.map(n => String(n).padStart(11)).join('')))
