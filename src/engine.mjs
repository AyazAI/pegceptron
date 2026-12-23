// The marble board. Only + - * / and sqrt, so it gives the same answer as src/train.c, bit for bit.
export const G = 12, ROWS = 14, RM = 0.26, RP = 0.13
export const PHYS = { e: 0.1, g: 20, dt: 1 / 120, jit: 0.02, vj: 0.05 }
const R = RM + RP, R2 = R * R

// A marble resting in a cell of the drawing, with the small wobble that makes every drop different.
export function marble(cell, rnd = Math.random) {
  const x = cell % G + .5 + PHYS.jit * (2 * rnd() - 1)
  const y = Math.floor(cell / G) + .5 + PHYS.jit * (2 * rnd() - 1)
  return { x, y, vx: PHYS.vj * (2 * rnd() - 1), vy: 0, lx: x, ly: y, t: 0, slot: -2 }
}

// Move one marble by one tick. slot becomes 0.. when it lands, -1 if it gets stuck.
export function step(m, pegs, slots, onHit) {
  const { e, g, dt } = PHYS
  if (m.t >= 1440) return m.slot = -1
  if (m.t % 64 === 63) {
    const a = m.x - m.lx, b = m.y - m.ly
    if (a * a + b * b < .0025) return m.slot = -1
    m.lx = m.x; m.ly = m.y
  }
  m.t++
  m.vy += g * dt; m.x += m.vx * dt; m.y += m.vy * dt
  if (m.x < RM) { m.x = RM; if (m.vx < 0) m.vx = -m.vx * e }
  else if (m.x > G - RM) { m.x = G - RM; if (m.vx > 0) m.vx = -m.vx * e }
  if (m.y >= ROWS) return m.slot = Math.max(0, Math.min(slots - 1, Math.floor(m.x * slots / G)))
  const c0 = Math.max(0, Math.floor(m.x - R)), c1 = Math.min(G - 1, Math.floor(m.x + R))
  const r0 = Math.max(0, Math.floor(m.y - R)), r1 = Math.min(ROWS - 1, Math.floor(m.y + R))
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const p = pegs[r * G + c]
    if (!p) continue
    const dx = m.x - p.x, dy = m.y - p.y, d2 = dx * dx + dy * dy
    if (d2 < R2 && d2 > 0) {
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d
      m.x = p.x + nx * R; m.y = p.y + ny * R
      const vn = m.vx * nx + m.vy * ny
      if (vn < 0) { m.vx -= (1 + e) * vn * nx; m.vy -= (1 + e) * vn * ny; if (onHit) onHit(r * G + c, -vn) }
    }
  }
  return m.slot
}

export function drop(cell, board, rnd) {
  const m = marble(cell, rnd), n = board.labels.length
  while (m.slot === -2) step(m, board.pegs, n)
  return m.slot < 0 ? -1 : board.labels[m.slot]
}

// Drop `each` marbles from every inked cell and count the votes.
export function vote(ink, board, each = 3, rnd) {
  const votes = [0, 0, 0, 0]
  for (let c = 0; c < G * G; c++) if (ink[c]) for (let i = 0; i < each; i++) {
    const a = drop(c, board, rnd)
    if (a >= 0) votes[a]++
  }
  return votes
}

export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
