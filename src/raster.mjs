// Turn pen strokes into the set of grid cells they touch.
// Strokes are [[x...],[y...]] lists in any units.
const PEN = 0.62

// Scale and shift that centre a drawing on the board, G cells wide.
export function fit(strokes, G, margin = 1.2) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (const [xs, ys] of strokes) for (let i = 0; i < xs.length; i++) {
    x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]); y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i])
  }
  const k = (G - margin) / (Math.max(x1 - x0, y1 - y0) || 1)
  return { k, ox: G / 2 - k * (x0 + x1) / 2, oy: G / 2 - k * (y0 + y1) / 2 }
}

export function rasterize(strokes, G, pen = PEN) {
  const { k, ox, oy } = fit(strokes, G)
  const on = new Uint8Array(G * G)
  for (const [xs, ys] of strokes) for (let i = 0; i < xs.length; i++) {
    const j = Math.min(i + 1, xs.length - 1)
    const ax = k * xs[i] + ox, ay = k * ys[i] + oy, bx = k * xs[j] + ox, by = k * ys[j] + oy
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy
    const c0 = Math.max(0, Math.floor(Math.min(ax, bx) - 1)), c1 = Math.min(G - 1, Math.floor(Math.max(ax, bx) + 1))
    const r0 = Math.max(0, Math.floor(Math.min(ay, by) - 1)), r1 = Math.min(G - 1, Math.floor(Math.max(ay, by) + 1))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const px = c + .5 - ax, py = r + .5 - ay
      const t = l ? Math.max(0, Math.min(1, (px * dx + py * dy) / l)) : 0
      const ex = px - t * dx, ey = py - t * dy
      if (ex * ex + ey * ey < pen * pen) on[r * G + c] = 1
    }
  }
  return on
}
