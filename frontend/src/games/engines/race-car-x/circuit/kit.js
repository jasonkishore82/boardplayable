// The two helpers the circuit uses from the low-poly kit (lowpoly/kit.jsx in the dimensions-ui models).

export function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Knock a primitive's vertices about a little so its faces catch the light
// at different angles: the hand-modelled low-poly look. Vertices that share a
// position move together, so the surface never tears at a seam. axes scales
// the jitter per axis; keep(x, y, z) can pin vertices (a flat base, say).
export function facet(geo, amt = 0.05, seed = 1, axes = [1, 1, 1], keep) {
  const p = geo.attributes.position
  const r = rng(seed)
  const off = new Map()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    if (keep && keep(x, y, z)) continue
    // (+ 0 folds -0 into 0, so a seam's two copies share one key)
    const k = `${(Math.round(x * 1000) + 0) / 1000},${(Math.round(y * 1000) + 0) / 1000},${(Math.round(z * 1000) + 0) / 1000}`
    let o = off.get(k)
    if (!o) off.set(k, (o = [(r() - 0.5) * 2 * amt * axes[0], (r() - 0.5) * 2 * amt * axes[1], (r() - 0.5) * 2 * amt * axes[2]]))
    p.setXYZ(i, x + o[0], y + o[1], z + o[2])
  }
  geo.computeVertexNormals()
  return geo
}
