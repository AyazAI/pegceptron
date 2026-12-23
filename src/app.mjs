import { G, ROWS, RM, RP, marble, step, drop, vote } from './engine.mjs'
import { rasterize, fit } from './raster.mjs'
import DATA from './data.mjs'

const NAMES = ['ice cream', 'fish', 'house', 'umbrella'], A = ['an ice cream', 'a fish', 'a house', 'an umbrella']
const COL = ['#ff7d9c', '#4dc4ff', '#ffd84a', '#5fe0a0']
const ICON = [
  'M6 11a6 6 0 1 1 12 0zM6 11l6 11 6-11M9.5 17.5l5-6.5', 'M3 12c4-7 11-7 15 0c-4 7-11 7-15 0zM18 12l4-5v10zM7.5 11v.5',
  'M4 11v10h16V11M2 12L12 3l10 9M10 21v-6h4v6', 'M2 12a10 9 0 0 1 20 0zM12 12v7a2.5 2.5 0 0 1-5 0'].map(d => new Path2D(d))
const EACH = 3, PAD = .5, SLOT = 1.05, JAR = 4.5, H = PAD + ROWS + SLOT + JAR + PAD * .6, W = G + 2 * PAD
const NIGHT = '#2b1638', DEEP = '#3a2149'
const $ = id => document.getElementById(id), cv = $('c'), ctx = cv.getContext('2d')
const film = new URLSearchParams(location.search).has('film')

const unpack = s => s.p.map(p => p ? { x: p[0], y: p[1] } : null)
let snap = DATA.snaps.length - 1, edited = false
let board = { pegs: unpack(DATA.snaps[snap]), labels: DATA.snaps[snap].l }
let shown = board.pegs.map(p => p && { ...p, s: 1 }), glow = new Float32Array(G * ROWS)
let mode = 'draw', strokes = [], pen = null, ink = null, marbles = [], queue = [], votes = [0, 0, 0, 0], piles = [[], [], [], []]
let clock = 0, morph = null, winner = -1, heat = null, showMap = false, moving = false, held = -1, replay = null, lost = 0

// ---------- sizes ----------
let U = 40
function size() {
  const wide = innerWidth > 820, w = Math.min(wide ? innerWidth * .52 : innerWidth - 28, 620)
  U = Math.min(w / W, (wide ? Math.max(innerHeight - 48, 560) : 9999) / H)
  const d = Math.min(devicePixelRatio || 1, 3)
  cv.style.width = U * W + 'px'; cv.style.height = U * H + 'px'
  cv.width = Math.round(U * W * d); cv.height = Math.round(U * H * d)
  if (film) draw()
}
addEventListener('resize', size)

// ---------- talking ----------
function say(big, small = '') { $('say').innerHTML = big + (small ? `<small>${small}</small>` : '') }
function idle() { say('Draw on the board.', 'Then drop the marbles.') }
function stageText() {
  const s = DATA.snaps[snap]
  $('stage').textContent = edited ? 'Your own pegs. Move the slider to get the trained ones back.'
    : snap === 0 ? `Pegs placed at random. ${s.acc}% right on doodles it never saw.`
    : `After ${s.tries.toLocaleString('en')} tries at moving a peg: ${s.acc}% right.`
}

// ---------- drawing ----------
const at = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / U - PAD, (e.clientY - b.top) / U - PAD] }
cv.addEventListener('pointerdown', e => {
  const [x, y] = at(e)
  if (moving) {
    let best = .6
    board.pegs.forEach((p, i) => { if (p) { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; held = i } } })
    if (held >= 0) cv.setPointerCapture(e.pointerId)
    return
  }
  if (y > G + .5 || mode === 'run') return
  if (mode === 'done' || replay) clear()
  cv.setPointerCapture(e.pointerId)
  pen = [[x], [y]]; strokes.push(pen); buttons()
})
cv.addEventListener('pointermove', e => {
  const [x, y] = at(e)
  if (held >= 0) { // a peg stays inside its own square of the board
    const c = held % G, r = Math.floor(held / G), p = board.pegs[held]
    p.x = Math.max(c, Math.min(c + .999, x)); p.y = Math.max(r, Math.min(r + .999, y))
    shown[held] = { ...p, s: 1 }; edited = true; heat = null; stageText(); $('test-out').textContent = ''
    return
  }
  if (!pen) return
  const X = Math.max(0, Math.min(G, x)), Y = Math.max(0, Math.min(G, y)), n = pen[0].length - 1
  if (Math.hypot(X - pen[0][n], Y - pen[1][n]) > .06) { pen[0].push(X); pen[1].push(Y) }
})
const up = () => { pen = null; held = -1 }
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)

function clear() {
  mode = 'draw'; strokes = []; pen = null; ink = null; marbles = []; queue = []; votes = [0, 0, 0, 0]; piles = [[], [], [], []]
  morph = null; winner = -1; replay = null; lost = 0; idle(); buttons()
}
function buttons() {
  $('drop').disabled = mode === 'run' || !!replay || !strokes.length
  $('clear').disabled = !strokes.length
  $('train').disabled = $('move').disabled = mode === 'run'
}

let deck = []
function someone() {
  clear()
  if (!deck.length) deck = DATA.doodles.map((_, i) => i).sort(() => Math.random() - .5)
  play(DATA.doodles[deck.pop()].s)
}
function play(s) {
  const f = fit(s, G, 1.2), all = s.map(([xs, ys]) => [xs.map(x => x * f.k + f.ox), ys.map(y => y * f.k + f.oy)])
  replay = { all, t: 0, n: all.reduce((a, q) => a + q[0].length, 0) }
  say('Someone drew this.', 'What will the marbles say?'); buttons()
}

// ---------- dropping ----------
function go() {
  if (!strokes.length || mode === 'run') return
  mode = 'run'; pen = null
  ink = rasterize(strokes, G)
  const f = fit(strokes, G, 1.2); morph = { t: 0, f }; claimed = [0, 0, 0, 0]
  marbles = []; queue = []; votes = [0, 0, 0, 0]; piles = [[], [], [], []]; winner = -1; lost = 0
  for (let n = 0; n < EACH; n++) for (let c = 0; c < G * G; c++) if (ink[c]) {
    const start = n ? 1.5 + n * .8 + (G - 1 - Math.floor(c / G)) * .05 : .45
    queue.push({ c, show: n ? start - .3 : start, go: 1.5 + n * .8 + (G - 1 - Math.floor(c / G)) * .05 + Math.random() * .05 })
  }
  queue.sort((a, b) => a.show - b.show); clock = 0
  say('Here they come.', `${queue.length} marbles, one vote each.`); buttons()
}

const jarR = .165
function pileSpot(k, n) { const per = 7, row = Math.floor(n / per), i = n % per; return { x: k * 3 + .38 + (i + (row % 2 ? .5 : 0)) * .345, y: ROWS + SLOT + JAR - 1.05 - jarR - row * .29 } }

function tick(dt) {
  for (let i = 0; i < glow.length; i++) glow[i] *= Math.exp(-dt * 7)
  for (let i = 0; i < shown.length; i++) { // pegs slide to where training put them
    const p = board.pegs[i], s = shown[i]
    if (p && !s) shown[i] = { ...p, s: 0 }
    if (!shown[i]) continue
    const a = 1 - Math.exp(-dt * 9), q = shown[i]
    if (p) { q.x += (p.x - q.x) * a; q.y += (p.y - q.y) * a; q.s += (1 - q.s) * a } else { q.s -= q.s * a; if (q.s < .02) shown[i] = null }
  }
  if (replay) {
    replay.t += dt / 1.3
    let left = Math.ceil(replay.n * Math.min(1, replay.t)); strokes = []
    for (const [xs, ys] of replay.all) { if (left <= 0) break; strokes.push([xs.slice(0, left), ys.slice(0, left)]); left -= xs.length }
    if (replay.t >= 1) { strokes = replay.all; replay = null; buttons() }
  }
  if (mode !== 'run') return
  clock += dt; if (morph) morph.t = Math.min(1, morph.t + dt / .45)
  while (queue.length && queue[0].show <= clock) { const q = queue.shift(); marbles.push({ ...marble(q.c), born: q.show, go: q.go, kind: -1, acc: 0 }) }
  for (const m of marbles) {
    if (m.jar) {
      m.jar.t += dt / .42
      if (m.jar.t >= 1) { piles[m.kind].push(m.jar.to); votes[m.kind]++; m.dead = 1 }
      continue
    }
    if (clock < m.go) continue
    m.acc += dt
    while (m.acc > 1 / 120 && m.slot === -2) { m.acc -= 1 / 120; step(m, board.pegs, board.labels.length, hit) }
    if (m.slot >= 0) { m.kind = board.labels[m.slot]; claimed[m.kind]++; m.jar = { t: 0, x: m.x, y: m.y, to: pileSpot(m.kind, claimed[m.kind] - 1) } }
    else if (m.slot === -1) { m.dead = 1; lost++ }
  }
  marbles = marbles.filter(m => !m.dead)
  if (!marbles.length && !queue.length) finish()
}
let claimed = [0, 0, 0, 0]
function finish() {
  mode = 'done'; claimed = [0, 0, 0, 0]
  const top = Math.max(...votes), n = votes.reduce((a, b) => a + b, 0), tied = NAMES.filter((_, k) => votes[k] === top)
  if (tied.length > 1) say('It’s a tie.', `${tied.join(' and ')} got ${top} marbles each.`)
  else { winner = votes.indexOf(top); say(`It’s ${A[winner]}.`, `${top} of ${n} marbles voted ${NAMES[winner]}.` + (lost ? ` ${lost} got stuck.` : '')) }
  buttons()
}

// ---------- sound ----------
let audio = null, lastTick = 0
function hit(i, v) {
  glow[i] = Math.min(1, glow[i] + v * .22)
  if (!audio || audio.state !== 'running' || v < 1 || audio.currentTime - lastTick < .012) return
  lastTick = audio.currentTime
  const o = audio.createOscillator(), g = audio.createGain()
  o.frequency.value = 900 + 90 * (i % G) + 260 * Math.random(); o.type = 'triangle'
  g.gain.setValueAtTime(Math.min(.09, v * .014), lastTick); g.gain.exponentialRampToValueAtTime(.0001, lastTick + .07)
  o.connect(g).connect(audio.destination); o.start(); o.stop(lastTick + .08)
}

// ---------- the picture ----------
function heatmap() {
  heat = []
  for (let c = 0; c < G * G; c++) { const v = [0, 0, 0, 0]; for (let i = 0; i < 24; i++) { const a = drop(c, board); if (a >= 0) v[a]++ } const k = v.indexOf(Math.max(...v)); heat.push([k, v[k] / 24]) }
}
function ball(x, y, r, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
  ctx.fillStyle = '#ffffffb0'; ctx.beginPath(); ctx.arc(x - r * .32, y - r * .36, r * .26, 0, 7); ctx.fill()
}
function draw() {
  const s = cv.width / W
  ctx.setTransform(s, 0, 0, s, 0, 0); ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, H); ctx.translate(PAD, PAD)
  ctx.lineCap = ctx.lineJoin = 'round'
  // the part you draw on
  ctx.fillStyle = DEEP; ctx.beginPath(); ctx.roundRect(-.15, -.15, G + .3, G + .3, .35); ctx.fill()
  if (showMap) { if (!heat) heatmap(); heat.forEach(([k, a], c) => { ctx.globalAlpha = Math.max(.06, (a - .25) * .95); ctx.fillStyle = COL[k]; ctx.fillRect(c % G + .03, Math.floor(c / G) + .03, .94, .94) }); ctx.globalAlpha = 1 }
  if (!strokes.length && mode === 'draw' && !showMap && !moving && !film) { ctx.fillStyle = '#ffffff70'; ctx.font = '500 .8px Fredoka,sans-serif'; ctx.textAlign = 'center'; ctx.fillText('draw here', G / 2, G / 2 + .25) }
  // slots
  const n = board.labels.length, w = G / n
  board.labels.forEach((k, i) => { ctx.fillStyle = COL[k]; ctx.beginPath(); ctx.roundRect(i * w + .05, ROWS + .28, w - .1, .5, .14); ctx.fill() })
  // jars
  const top = ROWS + SLOT + .15, bot = ROWS + SLOT + JAR - 1.05
  for (let k = 0; k < 4; k++) {
    const x = k * 3 + .12, win = winner === k, dim = winner >= 0 && !win
    ctx.globalAlpha = dim ? .35 : 1
    ctx.fillStyle = DEEP; ctx.beginPath(); ctx.roundRect(x, top, 2.76, bot - top + .06, .25); ctx.fill()
    if (win) { ctx.fillStyle = COL[k]; ctx.beginPath(); ctx.roundRect(x, bot + .12, 2.76, .98, .25); ctx.fill() }
    ctx.save(); ctx.translate(x + .1, bot + .24); ctx.scale(.031, .031); ctx.strokeStyle = win ? NIGHT : COL[k]; ctx.lineWidth = 2.2; ctx.stroke(ICON[k]); ctx.restore()
    ctx.fillStyle = win ? NIGHT : '#fff3d1'; ctx.textAlign = 'left'; ctx.font = '500 .4px Fredoka,sans-serif'; ctx.fillText(NAMES[k], x + .9, bot + .78)
  }
  ctx.globalAlpha = 1
  // pegs
  for (let i = 0; i < shown.length; i++) { const p = shown[i]; if (!p) continue
    const g = glow[i]; if (g > .03) { ctx.fillStyle = `rgba(255,201,60,${g * .45})`; ctx.beginPath(); ctx.arc(p.x, p.y, RP + .22 * g, 0, 7); ctx.fill() }
    ctx.fillStyle = i === held ? '#ffc93c' : g > .15 ? '#ffe39a' : '#c9b3d6'; ctx.beginPath(); ctx.arc(p.x, p.y, RP * p.s, 0, 7); ctx.fill() }
  // the drawing
  if (strokes.length) {
    let a = 1, k = 1, ox = 0, oy = 0
    if (mode !== 'draw' && morph) { const t = morph.t * morph.t * (3 - 2 * morph.t); k = 1 + (morph.f.k - 1) * t; ox = morph.f.ox * t; oy = morph.f.oy * t; a = mode === 'done' ? .3 : 1 - .75 * t }
    ctx.globalAlpha = a; ctx.strokeStyle = '#fff3d1'; ctx.lineWidth = .34; ctx.beginPath()
    for (const [xs, ys] of strokes) xs.forEach((x, i) => { const X = x * k + ox, Y = ys[i] * k + oy; i ? ctx.lineTo(X, Y) : (ctx.moveTo(X, Y), xs.length === 1 && ctx.lineTo(X + .01, Y)) })
    ctx.stroke(); ctx.globalAlpha = 1
  }
  // marbles
  piles.forEach((l, k) => { ctx.globalAlpha = winner >= 0 && winner !== k ? .35 : 1; for (const p of l) ball(p.x, p.y, jarR, COL[k]) }); ctx.globalAlpha = 1
  for (const m of marbles) {
    if (m.jar) { const t = m.jar.t, u = t * t * (3 - 2 * t), q = m.jar; ball(q.x + (q.to.x - q.x) * u, q.y + (q.to.y - q.y) * t * t, RM + (jarR - RM) * t, COL[m.kind]) }
    else ball(m.x, m.y, RM * Math.min(1, (clock - m.born) / .18), '#fff8e6')
  }
  // counts
  for (let k = 0; k < 4; k++) if (votes[k]) { ctx.globalAlpha = winner >= 0 && winner !== k ? .5 : 1; const y = Math.min(bot - .25, ROWS + SLOT + JAR - 1.05 - Math.ceil(piles[k].length / 7) * .29 - .2)
    ctx.textAlign = 'center'; ctx.font = '600 .62px Fredoka,sans-serif'; ctx.lineWidth = .16; ctx.strokeStyle = DEEP; ctx.fillStyle = '#fff3d1'; const Y = Math.max(top + .55, y); ctx.strokeText(votes[k], k * 3 + 1.5, Y); ctx.fillText(votes[k], k * 3 + 1.5, Y) }
  ctx.globalAlpha = 1
}

// ---------- controls ----------
$('drop').onclick = go; $('some').onclick = someone; $('clear').onclick = clear
$('train').max = DATA.snaps.length - 1; $('train').value = snap
function setSnap(i) {
  snap = i; edited = false; board = { pegs: unpack(DATA.snaps[i]), labels: DATA.snaps[i].l }; heat = null
  if (mode === 'done') { mode = 'draw'; votes = [0, 0, 0, 0]; piles = [[], [], [], []]; winner = -1; morph = null; say('Drop them again.', 'Same drawing, different pegs.'); buttons() }
  $('test-out').textContent = ''; stageText()
}
$('train').oninput = e => setSnap(+e.target.value)
const toggle = (id, f) => $(id).onclick = () => { const on = $(id).getAttribute('aria-pressed') !== 'true'; $(id).setAttribute('aria-pressed', on); f(on) }
toggle('map', on => showMap = on)
toggle('move', on => { moving = on; cv.classList.toggle('move', on); if (on) say('Drag any peg.', 'You are editing its brain.'); else idle() })
toggle('sound', on => { audio ||= new AudioContext(); on ? audio.resume() : audio.suspend() })
$('test').onclick = async () => {
  $('test').disabled = true
  const raw = atob(DATA.test), b = board; let right = 0
  for (let i = 0; i < 400; i++) {
    const ink = new Uint8Array(G * G); for (let c = 0; c < G * G; c++) ink[c] = raw.charCodeAt(i * 18 + (c >> 3)) >> (c & 7) & 1
    const v = vote(ink, b, EACH), top = Math.max(...v)
    if (v[i % 4] === top) right += 1 / v.filter(x => x === top).length // a tie counts as a guess
    if (i % 8 === 7) { $('test-out').textContent = `${Math.round(right)} of ${i + 1} right (${(100 * right / (i + 1)).toFixed(0)}%)`; await new Promise(r => setTimeout(r)) }
    if (b !== board) break
  }
  $('test').disabled = false
}

size(); idle(); stageText(); buttons()
document.fonts?.ready.then(draw)
if (film) window.film = { tick, draw, play, go, clear, setSnap, cv, DATA, get mode() { return mode }, get winner() { return winner }, get votes() { return votes }, setMap(v) { showMap = v } }
else { let last = performance.now(); requestAnimationFrame(function f(t) { tick(Math.min(.05, (t - last) / 1000)); last = t; draw(); requestAnimationFrame(f) }) }
