import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const prefix = 'StyleLab-' + version + '-win-x64'
const exe = resolve('release', prefix + '-portable.exe')
const setup = resolve('release', prefix + '-setup.exe')
const id = randomUUID().replaceAll('-', '')
const home = join(tmpdir(), 'StyleLab-Test-' + id)
const target = join(home, 'Setup')
const installed = join(target,'StyleLab.exe')
const fail = join(home, 'failure.txt')
const read = file => JSON.parse(readFileSync(join(home, file), 'utf8').replace(/^\uFEFF/, ''))
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const run = (file, args, options = {}) => {
  try {
    execFileSync(file, args, {
      env: { ...process.env, STYLELAB_TEST_ID: id }, timeout: 90000, windowsHide:true, ...options,
    })
  } catch(error) {
    if (existsSync(fail)) console.error(readFileSync(fail, 'utf8'))
    throw error
  }
}
assert.equal(process.platform, 'win32')
mkdirSync(home)
console.log('Isolated test directory:', home)
for (const line of readFileSync('release/SHA256SUMS.txt','utf8').trim().split(/\r?\n/)) {
  const [digest, file]=line.split('  ')
  assert.equal(hash(join('release',file)),digest)
}
console.log('Starting portable app')
run(exe, ['--verify'])
const status = read('result.json')
assert.deepEqual(status.errors, [])
assert.equal(status.origin, 'https://stylelab.localhost')
assert.equal(status.requests, 0)
assert.equal(status.webgl, true)
assert.equal(read('export.json').app.version, version)
const png=readFileSync(join(home, 'export.png'))
assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a')
assert.ok(png.readUInt32BE(16) >= 1000 && png.readUInt32BE(20) >= 1000)
assert.ok(statSync(join(home,'desktop.png')).size > 10000)
console.log('WebView2: local page, 3D, photo recognition, theme, PNG and JSON export passed')
copyFileSync(join(home,'desktop.png'),'desktop/.cache/desktop.png')
for (let pass=0;pass<2;pass++) {
  // NSIS requires /D= to use an unquoted path and be the final parameter.
  run(setup,['/S','/TEST','/D='+target],{windowsVerbatimArguments:true})
  assert.equal(hash(installed),hash(exe))
  run(installed,['--verify-reopen'])
  console.log(pass ? 'Upgrade retained data' : 'Installed app reopened portable profile')
}
run(join(target,'Uninstall.exe'),['/S','_?='+target],{windowsVerbatimArguments:true})
assert.ok(!existsSync(installed))
assert.ok(existsSync(join(home,'WebView2')))
console.log('Uninstalled the isolated copy without removing the test profile')
