using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace StyleLab
{
    internal sealed partial class DesktopForm : Form
    {
        private readonly WebView2 browser;
        private readonly byte[] page = Program.Read("index.html");
        private bool checking;
        private bool saved;

        internal DesktopForm()
        {
            CoreWebView2Environment.SetLoaderDllFolderPath(Program.PrepareLoader());
            Text = Program.Title;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Color.FromArgb(246, 244, 239);
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterScreen;
            Rectangle work = Screen.PrimaryScreen.WorkingArea;
            MinimumSize = new Size(640, 500);
            Size = new Size(Math.Min(1440, work.Width), Math.Min(960, work.Height));
            if (work.Width <= 1440 && !Program.Verify) WindowState = FormWindowState.Maximized;
            if (Program.Verify) {
                ShowInTaskbar = false;
                StartPosition = FormStartPosition.Manual;
                Location = new Point(-16000, -16000);
                ClientSize = new Size(1390, 960);
            }
            Controls.Add(new Label { Dock = DockStyle.Fill, Text = "型格   STYLE LAB\n\n正在准备试衣间…",
                TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Microsoft YaHei UI", 14) });
            browser = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(browser);
            Shown += Start;
        }

        private async void Start(object sender, EventArgs e)
        {
            try {
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, "WebView2"));
                await browser.EnsureCoreWebView2Async(env);
                var core = browser.CoreWebView2;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.AddWebResourceRequestedFilter(Program.Origin + "*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += Serve;
                core.NavigationStarting += Navigate;
                core.NewWindowRequested += Popup;
                core.DownloadStarting += Download;
                // Only the embedded page may request subsequent exports. Every file
                // still goes through Download, which asks for its own destination.
                core.PermissionRequested += delegate(object _, CoreWebView2PermissionRequestedEventArgs request) {
                    if (request.PermissionKind == CoreWebView2PermissionKind.MultipleAutomaticDownloads &&
                        IsHome(request.Uri)) {
                        request.SavesInProfile = false;
                        request.State = CoreWebView2PermissionState.Allow;
                    }
                };
                core.NavigationCompleted += Loaded;
                core.Navigate(Program.Origin);
            } catch (WebView2RuntimeNotFoundException ex) {
                if (Program.Verify) Program.Fail(ex);
                else if (MessageBox.Show("这台电脑缺少 WebView2 运行时。是否打开微软官网下载？\n安装完成后请重新启动型格。",
                    Program.Title, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                    OpenExternal("https://developer.microsoft.com/microsoft-edge/webview2/");
                Close();
            } catch (Exception ex) {
                Program.Fail(ex);
                Close();
            }
        }

        private static bool IsHome(string target)
        {
            return target == Program.Origin || target.StartsWith(Program.Origin + "#", StringComparison.Ordinal);
        }

        private void Serve(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            var env = browser.CoreWebView2.Environment;
            if (IsHome(e.Request.Uri) && e.Request.Method == "GET") {
                e.Response = env.CreateWebResourceResponse(new MemoryStream(page, false), 200, "OK",
                    "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff");
            } else {
                e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "");
            }
        }

        private static void OpenExternal(string target)
        {
            Uri url;
            if (!Uri.TryCreate(target, UriKind.Absolute, out url) ||
                !(url.Scheme == Uri.UriSchemeHttps || url.Scheme == Uri.UriSchemeHttp) ||
                String.IsNullOrEmpty(url.Host) || url.Host == "stylelab.localhost") return;
            try {
                Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
            } catch (System.ComponentModel.Win32Exception) {
                MessageBox.Show("无法打开链接，请检查默认浏览器设置。", Program.Title);
            }
        }

        private void Navigate(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (IsHome(e.Uri)) return;
            e.Cancel = true;
            if (e.IsUserInitiated && !Program.Verify) OpenExternal(e.Uri);
        }

        private void Popup(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            if (e.IsUserInitiated && !Program.Verify) OpenExternal(e.Uri);
        }

        private void Download(object sender, CoreWebView2DownloadStartingEventArgs e)
        {
            if (Program.Verify) File.AppendAllText(Path.Combine(Program.Home, "downloads.txt"), Path.GetFileName(e.ResultFilePath) + Environment.NewLine);
            var deferral = e.GetDeferral();
            e.Handled = true;
            // Do not open a modal window on the WebView2 event stack.
            BeginInvoke(new Action(delegate {
                try {
                    string name = Path.GetFileName(e.ResultFilePath);
                    string ext = Path.GetExtension(name).ToLowerInvariant();
                    if (ext != ".json" && ext != ".png") { e.Cancel = true; return; }
                    if (Program.Verify) {
                        e.ResultFilePath = Path.Combine(Program.Home, "export" + ext);
                        var download = e.DownloadOperation;
                        download.StateChanged += delegate { saved = download.State == CoreWebView2DownloadState.Completed; };
                        return;
                    }
                    using (var dialog = new SaveFileDialog()) {
                        dialog.FileName = name;
                        dialog.AddExtension = true;
                        dialog.DefaultExt = ext.Substring(1);
                        dialog.Filter = ext == ".json" ? "型格备份 (*.json)|*.json" : "PNG 图片 (*.png)|*.png";
                        dialog.OverwritePrompt = true;
                        if (dialog.ShowDialog(this) == DialogResult.OK) e.ResultFilePath = dialog.FileName;
                        else e.Cancel = true;
                    }
                } catch (Exception ex) {
                    e.Cancel = true;
                    if (Program.Verify) Program.Fail(ex);
                    else MessageBox.Show(ex.Message, "保存失败", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                } finally {
                    deferral.Complete();
                }
            }));
        }

        private async void Loaded(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (checking) return;
            if (!e.IsSuccess) {
                Program.Fail(new InvalidOperationException("加载页面失败 " + e.WebErrorStatus));
                Close();
                return;
            }
            browser.BringToFront();
            browser.Focus();
            if (!Program.Verify) return;
            checking = true;
            try {
                await Verify();
                Program.Result = 0;
            } catch (Exception ex) {
                Program.Fail(ex);
            }
            Close();
        }
    }
}
