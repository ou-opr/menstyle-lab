// Browser inference for scripts/train-garment.py. Weights are OIHW, input is one
// 28×28 channel. No model runtime, remote endpoint or user-photo storage here.
import { colorName, hexToRgb, rgbToHex, rgbToHsl } from './colorLab.js'
import { PERSONAL_MESHES } from './catalog.js'
import { CATEGORY_LABELS } from './wardrobe.js'

export const CLASSES = [
  ['tops', 'tee', 1, 1],
  ['bottoms', 'pants-twill', 2, 2],
  ['tops', 'sweater', 3, 2],
  null,
  ['outers', 'coat', 3, 3],
  null,
  ['tops', 'shirt', 2, 2],
  ['shoes', 'sneaker', 1, 1],
  ['accs', 'bag', 1, 1],
  ['shoes', 'boot', 3, 2],
]

export function classify(input, weights) {
  if (input.length !== 784 || weights.length !== 12570) throw new RangeError('分类模型或照片尺寸不正确')
  let width = 28,
    channels = 1,
    offset = 0
  for (const count of [12, 24, 32]) {
    const next = width >> 1
    const output = new Float32Array(count * next * next)
    const bias = offset + count * channels * 9
    for (let k = 0; k < count; k++) {
      for (let y = 0; y < next * 2; y++) {
        for (let x = 0; x < next * 2; x++) {
          let sum = weights[bias + k]
          for (let j = 0; j < channels; j++) {
            const start = offset + (k * channels + j) * 9
            for (let row = 0; row < 3; row++) {
              const iy = y + row - 1
              if (iy < 0 || iy >= width) continue
              const p = (j * width + iy) * width + x
              const b = start + row * 3
              sum += input[p] * weights[b + 1]
              if (x > 0) sum += input[p - 1] * weights[b]
              if (x + 1 < width) sum += input[p + 1] * weights[b + 2]
            }
          }
          const dest = (k * next + (y >> 1)) * next + (x >> 1)
          if (sum > output[dest]) output[dest] = sum
        }
      }
    }
    input = output
    offset = bias + count
    channels = count
    width = next
  }
  const scores = CLASSES.map((_, k) => {
    let v = weights[offset + input.length * 10 + k]
    for (let i = 0; i < input.length; i++) v += weights[offset + k * input.length + i] * input[i]
    return v
  })
  const max = Math.max(...scores)
  const exp = scores.map((s) => Math.exp(s - max))
  const total = exp.reduce((a, b) => a + b, 0)
  return exp.map((v) => v / total)
}

export function colorFields(hex) {
  const { h, s, l } = rgbToHsl(hexToRgb(hex))
  const family = l < 0.26 ? 'dark' : l > 0.79 ? 'light' : s < 0.15 ? 'neutral' : h >= 90 && h < 290 ? 'cool' : 'warm'
  return { hex, family }
}

// Estimate a plain background from the perimeter. Retain the biggest connected
// region, so a shadow or small label at the edge cannot dominate the palette.
export function segment({ data, width: w, height: h }) {
  const count = w * h
  const edges = [[], [], [], []]
  for (let i = 0; i < count; i++) {
    if (i % w === 0 || i % w === w - 1 || i < w || i >= count - w) {
      edges.forEach((v, c) => v.push(data[i * 4 + c]))
    }
  }
  const bg = edges.map((v) => v.sort((a, b) => a - b)[v.length >> 1])
  const distance = (i) => Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2])
  const borderNoise =
    edges.slice(0, 3).reduce((sum, v) => sum + v[Math.floor(v.length * 0.8)] - v[Math.floor(v.length * 0.2)], 0) / 3
  const threshold = Math.min(88, Math.max(17, borderNoise * 2.8))
  const mask = new Uint8Array(count)
  for (let i = 0; i < count; i++) mask[i] = data[i * 4 + 3] > 100 && (bg[3] < 100 || distance(i) > threshold)
  // White fabric against a light wall may only differ by a few levels. Recover
  // its boundary from local folds and shadows before filling the row interior.
  let lowContrast = false
  if (bg[3] > 100 && borderNoise < 18 && mask.reduce((a, b) => a + b, 0) < count * 0.095 && Math.min(w, h) > 24) {
    lowContrast = true
    mask.fill(0)
    const difference = (a, b) => Math.abs(a - b)
    const luminance = (i) => (data[i * 4] + data[i * 4 + 1] * 2 + data[i * 4 + 2]) / 4
    for (let y = 2; y < h - 2; y++) {
      let left = w,
        right = 0
      for (let x = 2; x < w - 2; x++) {
        const p = y * w + x
        if (
          Math.max(
            difference(luminance(p - 2), luminance(p + 2)),
            difference(luminance(p - 2 * w), luminance(p + 2 * w)),
          ) < 5
        )
          continue
        left = Math.min(left, x)
        right = Math.max(right, x)
      }
      if (right - left > w * 0.08) mask.fill(1, y * w + left, y * w + right + 1)
    }
    for (let i = w; i < count - w; i++) if (mask[i - w] && mask[i + w]) mask[i] = 1
  }
  const queue = new Int32Array(count)
  let pixels = []
  for (let i = 0; i < count; i++) {
    if (!mask[i]) continue
    let size = 1
    mask[i] = 0
    queue[0] = i
    for (let j = 0; j < size; j++) {
      const p = queue[j]
      for (const n of [p - w, p + w, p - 1, p + 1]) {
        if (!mask[n] || Math.abs((n % w) - (p % w)) > 1) continue
        mask[n] = 0
        queue[size++] = n
      }
    }
    if (size > pixels.length) pixels = queue.slice(0, size)
  }
  if (pixels.length < count * 0.027) return null
  let left = w,
    top = h,
    right = 0,
    bottom = 0
  const bins = new Map()
  for (const i of pixels) {
    const x = i % w,
      y = Math.floor(i / w)
    left = Math.min(x, left)
    right = Math.max(x, right)
    top = Math.min(y, top)
    bottom = Math.max(y, bottom)
    const r = data[i * 4],
      g = data[i * 4 + 1],
      b = data[i * 4 + 2]
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    const bin = bins.get(key) || { r: 0, g: 0, b: 0, n: 0 }
    bin.r += r
    bin.g += g
    bin.b += b
    bin.n++
    bins.set(key, bin)
  }
  const colors = []
  for (const bin of [...bins.values()].sort((a, b) => b.n - a.n)) {
    const rgb = { r: bin.r / bin.n, g: bin.g / bin.n, b: bin.b / bin.n }
    if (colors.some((c) => Math.hypot(c.r - rgb.r, c.g - rgb.g, c.b - rgb.b) < 42)) continue
    colors.push(rgb)
    if (colors.length === 3) break
  }
  const palette = colors.map(rgbToHex)
  const span = Math.max(right - left + 1, bottom - top + 1)
  const ratio = 26 / span
  const input = new Float32Array(784)
  const samples = Math.max(1, Math.ceil(ratio))
  for (const i of pixels) {
    const x = i % w,
      y = Math.floor(i / w)
    const light = (data[i * 4] + data[i * 4 + 1] * 2 + data[i * 4 + 2]) / 1020
    const value = 0.55 + 0.4 * light
    for (let k = 0; k < samples; k++)
      for (let j = 0; j < samples; j++) {
        const u = Math.floor(14 + (x - (left + right + 1) / 2 + (j + 0.5) / samples) * ratio)
        const v = Math.floor(14 + (y - (top + bottom + 1) / 2 + (k + 0.5) / samples) * ratio)
        input[v * 28 + u] += (value * ratio * ratio) / (samples * samples)
      }
  }
  for (let i = 0; i < 784; i++) input[i] = Math.min(1, input[i])
  // Compare sleeve width with the lower torso: shirt and short-sleeve tee
  // are easily confused in a silhouette, especially when the fabric is plain.
  const widths = new Uint16Array(h)
  for (const i of pixels) widths[Math.floor(i / w)]++
  const at = (p) => widths[Math.round(top + (bottom - top) * p)]
  const shortSleeves = at(0.24) > at(0.62) * 1.24 && at(0.29) > at(0.8) * 1.18 && at(0.62) > 0.46 * span
  return {
    input,
    palette,
    shortSleeves,
    aspect: (right - left + 1) / (bottom - top + 1),
    cropped: [left === 0, right === w - 1, top === 0, bottom === h - 1].filter(Boolean).length >= 2,
    uncertain: lowContrast || borderNoise > 38 || pixels.length > count * 0.87 || span < 20,
  }
}

// A short-sleeved outline and a shirt prediction can agree on the category
// even when neither gives a reliable style. Keep category and style separate.
export function rankOptions(features, scores) {
  const ranked = scores.map((score, id) => ({ score, id })).sort((a, b) => b.score - a.score)
  const { palette, shortSleeves, aspect, cropped } = features
  const first = ranked[0]
  const tops = scores[0] + scores[2] + scores[6]
  const shoes = scores[7] + scores[9]
  const tee = shortSleeves && tops > 0.83 && scores[0] > 0.08
  const styleCertain =
    !features.uncertain &&
    !cropped &&
    !!CLASSES[first.id] &&
    (tee || (first.score >= 0.57 && first.score - ranked[1].score >= 0.18))

  let category = null
  if (styleCertain) category = CLASSES[first.id][0]
  else if (tee || (tops > 0.85 && !cropped && aspect > 0.55 && aspect < 1.35)) category = 'tops'
  else if (shoes > 0.81 && aspect > 1.18) category = 'shoes'
  else if (scores[1] > 0.85 && aspect < 0.7 && !cropped) category = 'bottoms'

  const candidate = ([category, mesh, warmth, formality]) => ({
    category,
    mesh,
    warmth,
    formality,
    label: PERSONAL_MESHES[category][mesh],
  })
  const options = ranked.filter(({ id }) => CLASSES[id]).map(({ id }) => candidate(CLASSES[id]))
  if (tee)
    options.unshift(
      ...options.splice(
        options.findIndex((option) => option.mesh === 'tee'),
        1,
      ),
    )
  if (category) options.sort((a, b) => Number(b.category === category) - Number(a.category === category))

  // Blue cropped fabric can be a shirt, jeans or a bag. Offer denim as a
  // correction without treating a color alone as a confident identification.
  const denimTone = palette.some((hex) => {
    const { h, s, l } = rgbToHsl(hexToRgb(hex))
    return h >= 198 && h <= 231 && s >= 0.17 && l > 0.19 && l < 0.75
  })
  if (denimTone && (!category || category === 'bottoms')) {
    options.splice(1, 0, candidate(['bottoms', 'pants-denim', 2, 1]))
  }
  return { options: options.slice(0, 3), palette, uncertain: !styleCertain, category }
}

export function suggestPhoto(image, weights) {
  const features = segment(image)
  if (!features) return { options: [], palette: [], uncertain: true, category: null }
  return rankOptions(features, classify(features.input, weights))
}

export function categoryDraft(category, hex) {
  const label = CATEGORY_LABELS[category]
  return { ...colorFields(hex), category, mesh: '', name: colorName(hex) + '色' + label }
}

export function draftFromPhoto(option, hex) {
  const color = colorFields(hex)
  const { category, mesh, warmth, formality, label } = option
  const name = colorName(hex)
  return { category, mesh, warmth, formality, ...color, name: name + (name.endsWith('色') ? '' : '色') + label }
}
