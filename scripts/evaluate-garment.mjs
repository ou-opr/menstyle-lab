// Run the exact browser implementation on the official held-out Fashion-MNIST data.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { classify } from '../src/data/photoRecognition.js'
const weights = new Float32Array(new Uint8Array(readFileSync('src/assets/garment.bin')).buffer)
const folder = process.argv[2]
const data = (name, skip) => gunzipSync(readFileSync(join(folder, name))).subarray(skip)
const x = data('t10k-images-idx3-ubyte.gz', 16)
const y = data('t10k-labels-idx1-ubyte.gz', 8)
if (x.length !== 7840000 || y.length !== 10000) throw Error('Expected the complete test split.')
const hits = Array(10).fill(0)
for (let i = 0; i < y.length; i++) {
  const values = Float32Array.from(x.subarray(i * 784, i * 784 + 784), (v) => v / 255)
  const scores = classify(values, weights)
  if (scores.indexOf(Math.max(...scores)) === y[i]) hits[y[i]]++
}
console.log(
  'Fashion-MNIST',
  hits.reduce((a, b) => a + b),
  '/',
  y.length,
  'hits per class:',
  hits.join(', '),
)
