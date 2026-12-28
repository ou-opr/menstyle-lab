// Run from the repository root after build:single. Tool archives are not shipped.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { validateRelease } from '../../scripts/release.mjs'

const cache = 'desktop/.cache'
const src = 'desktop/windows'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const prefix = 'StyleLab-' + version + '-win-x64'
const exe = prefix + '-portable.exe'
const installer = prefix + '-setup.exe'
const run = (binary, args) => execFileSync(binary, args, { stdio: 'inherit', windowsHide: true })
const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex')

function tool(name, hash, urls) {
  const zip = join(cache, name + '.zip')
  const valid = () => existsSync(zip) && sha256(zip) === hash
  for (const url of urls) {
    if (valid()) break
    try {
      run('curl.exe', ['--proto', '=https', '--proto-redir', '=https', '-fLsS', '--retry', '2',
        '--max-time', '180', '--output', zip, url])
    } catch (error) {
      console.warn('Download failed:', error.message)
    }
  }
  if (!valid()) throw Error('Missing or invalid package: ' + zip)
  const folder = join(cache, name)
  mkdirSync(folder, {recursive:true})
  run('tar.exe', ['-xf', zip, '-C', folder])
  return folder
}

if (process.platform !== 'win32') throw Error('Build the Windows package on Windows.')
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a numeric release version')
const html = validateRelease()
if (!html.ok) throw Error(html.reason)
mkdirSync(cache, { recursive:true })
mkdirSync('release', {recursive:true})

const sdk = tool('webview2-1.0.3537.50','5ea526bbd728adda0da4d31219267e96460494a427e4894c4e09d9f320f4b9aa',[
  'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3537.50/microsoft.web.webview2.1.0.3537.50.nupkg',
  'https://globalcdn.nuget.org/packages/microsoft.web.webview2.1.0.3537.50.nupkg',
])
const nsis = tool('nsis-3.11','c7d27f780ddb6cffb4730138cd1591e841f4b7edb155856901cdf5f214394fa1',[
  'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip',
  'https://netix.dl.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip',
])
const refs = ['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll']
const notices = [sdk+'/LICENSE.txt',sdk+'/NOTICE.txt','LICENSE','src/assets/Fashion-MNIST-LICENSE.txt','src/assets/fonts/OFL.txt']
writeFileSync(cache+'/notices.txt',notices.map(file => readFileSync(file,'utf8')).join('\n\n'))
writeFileSync(cache+'/version.cs', [
  'using System.Reflection;',
  '[assembly: AssemblyTitle("型格穿搭实验室")]',
  '[assembly: AssemblyProduct("Style Lab")]',
  '[assembly: AssemblyCompany("ou-opr")]',
  '[assembly: AssemblyVersion("'+version+'.0")]',
  '[assembly: AssemblyFileVersion("'+version+'.0")]',
].join('\n'))

const compiler = join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe')
run(compiler, [
  '/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/utf8output',
  '/win32icon:'+src+'/StyleLab.ico','/win32manifest:'+src+'/app.manifest','/out:release/'+exe,
  '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.Net.Http.dll',
  ...refs.flatMap(name => {
    const file = sdk+'/lib/net462/'+name
    return ['/reference:'+file,'/resource:'+file+','+name]
  }),
  '/resource:'+sdk+'/runtimes/win-x64/native/WebView2Loader.dll,WebView2Loader.dll',
  '/resource:dist-single/index.html,index.html','/resource:'+src+'/tests/intake.js,intake.js',
  '/resource:'+cache+'/notices.txt,notices.txt',join(cache,'version.cs'),join(src,'Program.cs'),join(src,'DesktopForm.cs'),join(src,'tests','Verify.cs'),
])

run(join(nsis,'nsis-3.11','makensis.exe'), [
  '/V2','/INPUTCHARSET','UTF8','/DVERSION='+version,'/DSOURCE='+resolve('release',exe),
  '/DOUTPUT='+resolve('release',installer),src+'/installer.nsi',
])
const offline = 'StyleLab-'+version+'-offline.html'
copyFileSync('dist-single/index.html','release/'+offline)
const files = [exe,installer,offline]
const checksums = files.map(file => sha256('release/'+file)+'  '+file).join('\n')+'\n'
writeFileSync('release/SHA256SUMS.txt',checksums)
console.log(checksums)
