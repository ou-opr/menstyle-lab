using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace StyleLab
{
    internal sealed partial class DesktopForm
    {
        private async Task WaitFor(string condition)
        {
            var timer = Stopwatch.StartNew();
            while (timer.Elapsed.TotalSeconds < 18) {
                var result = await browser.CoreWebView2.ExecuteScriptAsync("Boolean(" + condition + ")");
                if (result == "true") return;
                await Task.Delay(150);
            }
            throw new TimeoutException(condition + "\n" +
                await browser.CoreWebView2.ExecuteScriptAsync("JSON.stringify(window.__bootErrs || document.title)"));
        }

        // Test an isolated WebView2 profile, never change the normal app directory.
        private async Task Verify()
        {
            var core = browser.CoreWebView2;
            await WaitFor("document.querySelectorAll('main>.section').length === 11 && document.querySelector('.desktop-logo') && document.querySelector('.hero-look img').naturalWidth");
            if (Program.Reopen) {
                await WaitFor("localStorage.getItem('stylelab:theme') === 'dark' && document.documentElement.dataset.theme === 'dark'");
                return;
            }
            await core.ExecuteScriptAsync("document.querySelector('.desktop-logo').click()");
            await WaitFor("document.querySelector('.desktop-menu[open] [data-action=export]')");
            await core.ExecuteScriptAsync("document.querySelector('.desktop-menu [data-action=export]').click()");
            for (int i = 0; !saved && i < 80; i++) await Task.Delay(150);
            if (!saved) throw new InvalidOperationException("JSON 下载未完成");
            await core.ExecuteScriptAsync("document.querySelector('.hero-look').click()");
            await WaitFor("document.querySelector('#studio canvas')?.width>100 || document.querySelector('.stage-fallback')?.textContent.includes('不支持 WebGL')");
            await core.ExecuteScriptAsync("document.querySelector('.lb-mode').click(); document.querySelectorAll('.preset-btn')[3].click(); document.querySelector('.stage').scrollIntoView({behavior:'instant'})");
            await WaitFor("document.querySelector('.lb-compare img')?.naturalWidth>0 && document.querySelector('.outfit-now').textContent.includes('西装')");
            await Task.Delay(1100);
            using (var output = File.Create(Path.Combine(Program.Home, "desktop.png"))) {
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, output);
            }
            saved = false;
            await core.ExecuteScriptAsync("document.querySelector('.share-export button').click()");
            for (int i = 0; !saved && i < 80; i++) await Task.Delay(150);
            if (!saved) throw new InvalidOperationException("PNG 下载未完成 " +
                await core.ExecuteScriptAsync("JSON.stringify([window.__bootErrs,document.querySelector('.share-export-status')?.textContent])"));
            await core.ExecuteScriptAsync(Encoding.UTF8.GetString(Program.Read("intake.js")));
            await WaitFor("document.querySelector('.wd-retain') && document.querySelector('.wd-grid select').value === 'bottoms'");
            await core.ExecuteScriptAsync("document.querySelector('.wd-intake .wd-link').click(); document.querySelectorAll('.theme-toggle-btn')[2].click()");
            await WaitFor("localStorage.getItem('stylelab:theme') === 'dark' && !document.querySelector('.wd-retain')");
            var status = await core.ExecuteScriptAsync("({origin:location.origin, webgl:!!document.querySelector('#studio canvas'), errors:window.__bootErrs, requests:performance.getEntriesByType('resource').filter(r=>r.name.startsWith('http')&&!r.name.startsWith(location.origin)).length})");
            File.WriteAllText(Path.Combine(Program.Home, "result.json"), status, new UTF8Encoding(false));
        }
    }
}
