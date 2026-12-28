import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classify, suggestPhoto, colorFields, rankOptions, categoryDraft } from '../src/data/photoRecognition.js'
import { jacketCut, lowerCut, loft, sleevePath } from '../src/three/tailoring.js'
import { BODY_KEYS } from '../src/three/bodyProfile.js'
import { LOOK_PHOTOS, matchPhoto } from '../src/data/lookPhotos.js'
import { PRESETS, findItem, PERSONAL_MESHES } from '../src/data/catalog.js'

assert.equal(Object.keys(LOOK_PHOTOS).length, PRESETS.length)
assert.equal(new Set(Object.values(LOOK_PHOTOS).map((row) => row.source)).size, PRESETS.length)
for (const preset of PRESETS) {
  const photo = LOOK_PHOTOS[preset.id]
  assert.equal(new URL(photo.source).hostname, 'www.pexels.com')
  assert.ok(photo.alt.length && photo.note.length)
  assert.equal(readFileSync('src/assets/looks/' + preset.id + '.webp').toString('ascii', 8, 12), 'WEBP')
  assert.equal(matchPhoto(preset.outfit, PRESETS, findItem).id, preset.id)
}
assert.equal(matchPhoto({ ...PRESETS[0].outfit, top: 'personal' }, PRESETS, findItem).id, PRESETS[0].id)
const weights = new Float32Array(new Uint8Array(readFileSync('src/assets/garment.bin')).buffer)
assert.throws(() => classify([], weights))
const fixture = (shape, background = 247, color = [47, 77, 120]) => {
  const data = new Uint8ClampedArray(128 * 128 * 4)
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const active = shape(Math.abs(x - 64), y)
      data.set(active ? [...color, 255] : [background, background, background, 255], (128 * y + x) * 4)
    }
  return { data, width: 128, height: 128 }
}
const tee = (x, y) => y > 14 && y < 112 && (x < 34 || (y < 48 && x < 43 + (y - 14) * 0.37)) && !(y < 24 && x < 13)
const trousers = (x, y) => y > 5 && y < 123 && x < 27 && (y < 38 || x > (y - 38) * 0.06 + 1)
const top = suggestPhoto(fixture(tee), weights)
const pants = suggestPhoto(fixture(trousers), weights)
const pale = suggestPhoto(fixture(tee, 32, [228, 231, 236]), weights)
assert.equal(top.options[0].mesh, 'tee')
assert.equal(pale.options[0].mesh, 'tee')
assert.equal(pants.options[0].category, 'bottoms')
assert.equal(pants.uncertain, false)
assert.equal(top.palette[0], '#2f4d78')
assert.equal(pale.palette[0], '#e4e7ec')
assert.equal(
  suggestPhoto(
    fixture(() => false),
    weights,
  ).options.length,
  0,
)
assert.equal(colorFields('#212121').family, 'dark')

function inspect(geo) {
  for (const key of ['position', 'uv', 'normal']) assert.ok(geo.attributes[key].array.every(Number.isFinite))
  geo.computeBoundingBox()
  assert.ok(geo.boundingBox.max.y < 1.65 && geo.boundingBox.min.y > 0)
  geo.dispose()
}
const widthOf = (fit) => jacketCut('tee', 'standard', fit).point(Math.PI / 2, 1.3)[0]
assert.ok(widthOf('slim') < widthOf('regular') && widthOf('regular') < widthOf('relaxed'))
const paleWhite = suggestPhoto(fixture(tee, 226, [233, 233, 233]), weights)
assert.ok(paleWhite.uncertain, 'low-contrast white tee should require confirmation')
const lightShirt = rankOptions(
  { shortSleeves: true, uncertain: true, palette: ['#eaeaea'], aspect: 1 },
  [0.17, 0, 0, 0, 0, 0, 0.83, 0, 0, 0],
)
assert.equal(lightShirt.category, 'tops')
assert.equal(lightShirt.uncertain, true)
assert.equal(lightShirt.options[0].mesh, 'tee')
assert.equal(categoryDraft(lightShirt.category, lightShirt.palette[0]).name, '白色上装')
const folded = rankOptions(
  { shortSleeves: false, uncertain: true, palette: ['#52718c'], aspect: 1.2 },
  [0, 0, 0, 0, 0, 0.95, 0, 0.05, 0, 0],
)
assert.equal(folded.category, null)
assert.ok(folded.options.some((option) => option.mesh === 'pants-denim'))
assert.equal(top.uncertain, false)
let cases = 0
for (const body of BODY_KEYS)
  for (const fit of ['slim', 'regular', 'relaxed']) {
    for (const mesh of Object.keys({ ...PERSONAL_MESHES.tops, ...PERSONAL_MESHES.outers })) {
      const cut = jacketCut(mesh, body, fit)
      inspect(cut.panel(0, Math.PI * 2))
      for (const side of [-1, 1]) inspect(loft(sleevePath(cut, side, false).rows))
      cases++
    }
    for (const mesh of Object.keys(PERSONAL_MESHES.bottoms)) {
      const { pants, leg } = lowerCut(mesh, fit, body)
      inspect(pants(1))
      inspect(pants(-1))
      for (const y of [0.89, 0.95, 1.02])
        for (const u of [0, 1]) {
          assert.ok(Math.abs(leg(1, u, y)[0]) < 1e-6, 'inseam gap')
        }
      cases++
    }
  }
console.log('atelier: checked', cases, 'body / fit / garment combinations')
