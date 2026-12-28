using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace StyleLab
{
    internal static class Program
    {
        internal const string Title = "型格穿搭实验室 · STYLE LAB";
        internal const string Origin = "https://stylelab.localhost/";
        internal static string Home;
        internal static bool Verify;
        internal static bool Reopen;
        internal static int Result = 1;

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string className, string title);
        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr window);
        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr window, int mode);
        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr window);

        [STAThread]
        private static int Main(string[] args)
        {
            Guid run;
            Verify = args.Length == 1 && (args[0] == "--verify" || args[0] == "--verify-reopen");
            if (Verify) {
                if (!Guid.TryParseExact(Environment.GetEnvironmentVariable("STYLELAB_TEST_ID"), "N", out run)) return 2;
                Reopen = args[0] == "--verify-reopen";
                Home = Path.Combine(Path.GetTempPath(), "StyleLab-Test-" + run.ToString("N"));
            } else {
                Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StyleLab");
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool owner;
            using (var guard = new Mutex(true, Verify ? null : @"Local\StyleLab.Desktop.ou-opr", out owner)) {
                if (!owner) {
                    var existing = FindWindow(null, Title);
                    if (existing != IntPtr.Zero) {
                        if (IsIconic(existing)) ShowWindow(existing, 9);
                        SetForegroundWindow(existing);
                    }
                    return 0;
                }
                try {
                    Directory.CreateDirectory(Home);
                    AppDomain.CurrentDomain.AssemblyResolve += ResolveSdk;
                    Run();
                    return Verify ? Result : 0;
                } catch (Exception ex) {
                    Fail(ex);
                    return 1;
                }
            }
        }

        // Binding is deferred until the resolver is installed, including on a machine without an SDK.
        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void Run()
        {
            using (var app = new DesktopForm()) Application.Run(app);
        }

        private static Assembly ResolveSdk(object sender, ResolveEventArgs args)
        {
            var name = new AssemblyName(args.Name).Name;
            if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
            return Assembly.Load(Read(name + ".dll"));
        }

        internal static byte[] Read(string name)
        {
            using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (var target = new MemoryStream()) {
                if (source == null) throw new InvalidDataException("缺少内置文件 " + name);
                source.CopyTo(target);
                return target.ToArray();
            }
        }

        private static string Digest(byte[] bytes)
        {
            using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
        }

        // The native loader must be a physical file. Use a content-specific path so updates
        // never replace a DLL still held by another process or a previous app version.
        internal static string PrepareLoader()
        {
            byte[] loader = Read("WebView2Loader.dll");
            string expected = Digest(loader);
            string folder = Path.Combine(Home, "Runtime", expected);
            Directory.CreateDirectory(folder);
            string path = Path.Combine(folder, "WebView2Loader.dll");
            if (!File.Exists(path) || Digest(File.ReadAllBytes(path)) != expected) {
                string temporary = path + "." + Guid.NewGuid().ToString("N");
                File.WriteAllBytes(temporary, loader);
                if (File.Exists(path)) File.Replace(temporary, path, null);
                else File.Move(temporary, path);
            }
            if (Digest(File.ReadAllBytes(path)) != expected) throw new InvalidDataException("WebView2 组件校验失败。");
            string notices = Path.Combine(folder, "ThirdPartyNotices.txt");
            if (!File.Exists(notices)) File.WriteAllBytes(notices, Read("notices.txt"));
            return folder;
        }

        internal static void Fail(Exception ex)
        {
            if (Verify) {
                File.WriteAllText(Path.Combine(Home, "failure.txt"), ex.ToString(), Encoding.UTF8);
                return;
            }
            MessageBox.Show("启动失败，请检查 Microsoft Edge WebView2 运行时是否可用。\n\n" +
                ex.GetBaseException().Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
