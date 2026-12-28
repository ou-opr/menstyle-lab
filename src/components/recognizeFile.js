import weightsURL from '../assets/garment.bin?url'
import { suggestPhoto, draftFromPhoto, colorFields, categoryDraft } from '../data/photoRecognition.js'

let weights
async function loadWeights() {
  if (!weights) {
    const response = await fetch(weightsURL)
    if (!response.ok) throw new Error('暂时无法读取分类模型，请手动填写。')
    weights = new Float32Array(await response.arrayBuffer())
  }
  return weights
}

export async function recognizeFile(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  const scale = Math.min(1, 200 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const result = suggestPhoto(ctx.getImageData(0, 0, canvas.width, canvas.height), await loadWeights())
  return { ...result, draftFromPhoto, colorFields, categoryDraft }
}
