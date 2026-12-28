// Coordinates are in metres. +Y is up, +Z is the front. Rings start at centre front.
import * as THREE from 'three'

const { sin, cos, PI, exp } = Math
export const tau = PI * 2
export const bell = (x, spread) => exp(-((x / spread) ** 2))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b)

// Each station gives height, half width, half depth, lateral offset and forward offset.
// Catmull-Rom interpolation in the cross sections keeps a soft contour at knees and shoulders.
export function section(rows, y) {
  let i = 0
  while (i < rows.length - 2 && y > rows[i + 1][0]) i++
  const a = rows[i],
    b = rows[i + 1]
  const p = rows[i - 1] || a,
    q = rows[i + 2] || b
  const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1)
  const k = t * (1 - t)
  const v = (n) =>
    mix(a[n] || 0, b[n] || 0, t * t * (3 - 2 * t)) +
    k * ((1 - t) * ((b[n] || 0) - (p[n] || 0)) - t * ((q[n] || 0) - (a[n] || 0))) * 0.42
  return [v(1), v(2), v(3), v(4)]
}

// A rectangular cloth patch or a closed tube with one UV seam. Stitch the seam normals.
export function surface(sample, cols = 48, rows = 40, closed = true) {
  const pos = [],
    uv = [],
    index = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        v = j / rows
      const k = pos.length / 3,
        prev = k - cols - 1
      pos.push(...sample(u, v))
      uv.push(u, v)
      if (i && j) index.push(prev - 1, prev, k, prev - 1, k, k - 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  if (closed) {
    const n = geo.attributes.normal,
      a = new THREE.Vector3(),
      b = new THREE.Vector3()
    for (let row = 0; row <= rows; row++) {
      const i = row * (cols + 1)
      a.fromBufferAttribute(n, i)
        .add(b.fromBufferAttribute(n, i + cols))
        .normalize()
      for (const t of [i, i + cols]) n.setXYZ(t, a.x, a.y, a.z)
    }
  }
  return geo
}

export function loft(profile, cols = 36, steps = 4, deform) {
  return surface(
    (u, v) => {
      const i = v * (profile.length - 1)
      const y = mix(profile[Math.floor(i)][0], profile[Math.ceil(i)][0], i % 1)
      const [w, d, x, z] = section(profile, y)
      const a = u * tau
      const point = [x + w * sin(a), y, z + d * cos(a)]
      return deform ? deform(point, a) : point
    },
    cols,
    (profile.length - 1) * steps,
  )
}

export function cut(body, fit) {
  const ease = fit === 'slim' ? -0.009 : fit === 'relaxed' ? 0.017 : 0
  const muscle = body === 'athletic',
    round = body === 'plump'
  return {
    shoulder: (muscle ? 0.218 : round ? 0.194 : 0.201) + ease * 0.38,
    chest: (muscle ? 0.218 : 0.2) + ease,
    waist: (muscle ? 0.159 : round ? 0.198 : 0.173) + ease,
    hip: (round ? 0.194 : 0.184) + ease,
    belly: round ? 0.031 : muscle ? -0.008 : 0,
    ease,
  }
}

export function jacketCut(type, body, fit) {
  const cutline = cut(body, fit)
  const outer = ['overshirt', 'blazer', 'bomber', 'coat', 'trench', 'puffer', 'harrington'].includes(type)
  const tailored = ['blazer', 'trench', 'coat'].includes(type)
  const quilt = type === 'puffer'
  const rib = ['sweatshirt', 'hoodie', 'sweater', 'bomber', 'harrington', 'puffer'].includes(type)
  const thick = quilt ? 0.038 : outer ? 0.019 : rib ? 0.009 : 0
  const hem =
    {
      blazer: 0.825,
      coat: 0.535,
      trench: 0.596,
      overshirt: 0.872,
      shirt: 0.875,
      hoodie: 0.905,
      sweater: 0.93,
      bomber: 0.943,
      harrington: 0.935,
      puffer: 0.886,
    }[type] || 0.914
  const { shoulder, chest, waist, hip, belly, ease } = cutline
  const d = thick + ease * 0.46
  const loose = waist + thick + (tailored ? 0 : 0.014)
  const side = hip + thick + 0.008
  const profile = [
    ...(hem < 0.75
      ? [
          [hem, 0.246 + ease, 0.166, 0, -0.006],
          [0.75, 0.229 + ease, 0.152],
        ]
      : []),
    [0.86, side, 0.129 + d, 0, -0.008],
    [0.935, side, 0.134 + d, 0, -0.006],
    [1.035, (loose + side) / 2, 0.123 + d + belly * 0.78, 0, belly * 0.38],
    [1.115, loose, 0.118 + d + belly, 0, belly * 0.45],
    [1.23, (loose + chest + thick) / 2, 0.128 + d + belly * 0.52],
    [1.335, chest + thick, 0.142 + d, 0, 0.002],
    [1.414, shoulder + thick, 0.135 + d, 0, -0.004],
    [1.459, shoulder + thick - 0.009, 0.109 + d, 0, -0.006],
    [1.486, 0.134 + thick, 0.085 + d * 0.55],
    [1.515, 0.072 + thick * 0.36, 0.068 + thick * 0.25],
  ]
  function point(angle, y, lift = 0) {
    const [w, depth, , z] = section(profile, y)
    const x = sin(angle),
      f = cos(angle)
    const h = y - hem
    const free = smooth(h, 0, 0.055) * (1 - smooth(y, 1.31, 1.465))
    const grain = 0.0024 * sin(angle * 10 + y * 4) + 0.0018 * cos(angle * 17 - y * 3)
    const folds = (0.006 * sin(52 * h + 4 * x) + 0.004 * sin(87 * h - 5 * x)) * bell(h - 0.1, 0.099)
    const sideFold = 0.006 * sin(45 * y + x * 4) * bell(y - 1.24, 0.12) * x * x
    const puff = quilt ? 0.015 * Math.abs(sin((y - hem) * 29)) ** 0.45 : 0
    const offset = puff + free * (grain + folds + sideFold) * (tailored ? 0.32 : 1)
    const edge = rib && h < 0.065 ? -0.009 * (1 - smooth(h, 0.032, 0.065)) : 0
    const drop = smooth(y, 1.451, 1.515) * Math.max(0, f) ** 2 * (type.startsWith('tee') ? 0.032 : 0.019)
    // Keep the hip inside the garment even for slim tops over relaxed trousers.
    const tuck = 1 - smooth(y, 0.92, 1.052)
    const outerW = Math.max(
      w + offset + edge,
      0.178 + 0.025 * tuck - 0.061 * smooth(y, 1.017, 1.105) - 0.11 * smooth(y, 1.37, 1.5),
    )
    const outerD = Math.max(depth + offset + edge, 0.125 + 0.015 * tuck - 0.074 * smooth(y, 1.03, 1.13))
    return [(outerW + lift) * x, y - drop + 0.003 * sin(3 * angle) * bell(h, 0.032), z + (outerD + lift) * f]
  }
  const panel = (a, b, y0 = hem, y1 = 1.515, lift = 0, cols = 64, rows = 64) =>
    surface((u, v) => point(mix(a, b, u), mix(y0, y1, v), lift), cols, rows, b - a === tau)
  return { point, panel, hem, outer, rib, shoulder, thick, ease }
}

// One mesh per half: above the inseam both halves meet at centre front and centre back.
// Below it each leg has its own closed section. Stagger the legs slightly for a relaxed pose.
export function lowerCut(mesh, fit, body) {
  const shorts = mesh === 'shorts',
    jog = mesh === 'joggers',
    cargo = mesh === 'pants-cargo'
  const ease = (fit === 'slim' ? -0.008 : fit === 'relaxed' ? 0.012 : 0) + (cargo ? 0.008 : 0)
  const hem = shorts ? 0.555 : jog ? 0.112 : 0.085
  const hip = (body === 'plump' ? 0.203 : 0.191) + ease * 0.45
  const path = [
    [0.065, 0.069, 0.074, 0.115, 0],
    [0.12, 0.071, 0.076, 0.114, 0],
    [0.19, 0.07, 0.075, 0.113, -0.007],
    [0.315, 0.077, 0.081, 0.108, -0.004],
    [0.46, 0.078, 0.08, 0.104, 0.02],
    [0.515, 0.082, 0.084, 0.104, 0.017],
    [0.63, 0.09, 0.097, 0.101, 0.011],
    [0.735, 0.094, 0.106, 0.098, 0.007],
    [0.79, 0.096, 0.112, 0.095, 0.002],
    [0.86, 0.098, 0.122, 0.092, -0.006],
    [0.94, 0.095, 0.12, 0.092, -0.007],
    [1.036, 0.081, 0.114, 0.087, 0.001],
  ]
  function leg(side, u, y, inset = 0) {
    const [rw, rd, cx, cz] = section(path, y)
    const a = tau * u - PI / 2,
      sn = sin(a),
      c = cos(a)
    const bend = 0.032 * side * (1 - smooth(y, 0.14, 0.72))
    const folds =
      0.0028 * sin(99 * y + 3 * sn + side) * (bell(y - 0.45, 0.069) + bell(y - 0.148, 0.04)) +
      0.0028 * sin(7 * a + y * 4) +
      0.0018 * cos(61 * y - 5 * sn) * bell(y - 0.745, 0.045)
    const extra = ease + inset + (jog ? -0.018 * (1 - smooth(y, 0.12, 0.35)) : shorts ? 0.014 : 0)
    const radius = extra * smooth(y, 0.13, 0.33) + folds * (mesh === 'pants-twill' ? 0.52 : 1)
    const legX = cx + (rw + radius) * sn
    const shift = (1 - smooth(y, 0.78, 0.93)) * 0.013 - smooth(y, 0.88, 1.03) * 0.019
    const hipX = (Math.min(0.194, hip) + shift + inset) * sin(PI * u)
    const t = smooth(y, 0.75, 0.879)
    const x = mix(legX, hipX, t)
    const z = mix((rd + radius) * c, (rd + inset + 0.006 - 0.016 * smooth(y, 0.875, 1.01)) * cos(PI * u), t)
    return [side * x, y, z + cz + bend]
  }
  return {
    hem,
    leg,
    pants: (side) => surface((u, v) => leg(side, side > 0 ? u : 1 - u, mix(hem, 1.035, v)), 44, 75, false),
  }
}

export const footCentre = (side) => [side * 0.115, 0, side * 0.032]
export function sleevePath(cutline, side, short) {
  const { shoulder, thick, ease } = cutline
  const size = thick * 0.34 + ease * 0.36
  const x = shoulder + thick * 0.18
  const wrist = x + 0.075
  const rows = [
    [0.884, 0.039 + size, 0.044 + size, side * wrist, 0.055],
    [0.928, 0.044 + size, 0.05 + size, side * wrist, 0.043],
    [1.01, 0.049 + size, 0.057 + size, side * (x + 0.072), 0.021],
    [1.105, 0.056 + size, 0.063 + size, side * (x + 0.061), -0.002],
    [1.168, 0.052 + size, 0.061 + size, side * (x + 0.057), -0.019],
    [1.225, 0.059 + size, 0.069 + size, side * (x + 0.049), -0.018],
    [1.315, 0.067 + size, 0.081 + size, side * (x + 0.035), -0.013],
    [1.392, 0.061 + size, 0.082 + size, side * (x + 0.017), -0.008],
    [1.437, 0.052 + size, 0.074 + size, side * (x + 0.003), -0.006],
    [1.461, 0.046 + size, 0.057 + size, side * (x - 0.01), -0.005],
    [1.478 + thick * 0.23, 0.018, 0.032, side * (x - 0.035), 0],
    [1.48 + thick * 0.24, 0.001, 0.001, side * (x - 0.04), 0],
  ]
  return { wrist, rows: short ? rows.slice(5) : rows }
}
