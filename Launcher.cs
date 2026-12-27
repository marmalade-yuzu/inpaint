// One Windows download. The embedded package is the same ZIP we distribute.
// Run its Node directly and keep the editor on the loopback interface.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Inpaint")]
[assembly: AssemblyProduct("Inpaint")]
[assembly: AssemblyVersion("1.6.1.0")]

internal static class Launcher {
    static readonly bool Chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    static string T(string en, string zh) { return Chinese ? zh : en; }

    [STAThread]
    static int Main(string[] args) {
        bool test = args.Length == 1 && args[0] == "--self-test";
        string root = Path.Combine(Path.GetTempPath(), "Inpaint-" + Guid.NewGuid().ToString("N"));
        try {
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Inpaint.zip"))
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
                zip.ExtractToDirectory(root);
            string folder = Path.Combine(root, "Inpaint");
            var start = new ProcessStartInfo(Path.Combine(folder, "runtime", "node.exe"), "server.mjs --launcher") {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = folder,
                RedirectStandardInput = true, RedirectStandardOutput = true
            };
            using (var server = Process.Start(start)) {
                try {
                    var line = server.StandardOutput.ReadLineAsync();
                    if (!line.Wait(20000) || line.Result == null ||
                        !Regex.IsMatch(line.Result, @"^http://127\.0\.0\.1:[0-9]+/#[0-9a-f]{64}$"))
                        throw new InvalidOperationException(T("The editor did not start.", "编辑器未能启动。"));
                    var address = new Uri(line.Result);
                    if (test) {
                        using (var web = new WebClient { Proxy = null }) {
                            if (!web.DownloadString(address).Contains("Inpaint") ||
                                !web.DownloadString(new Uri(address, "/app.js")).Contains("setupLanguage"))
                                throw new InvalidDataException();
                        }
                        // Exercise last-tab shutdown with the launcher pipe still open.
                        var request = (HttpWebRequest)WebRequest.Create(new Uri(address, "/session"));
                        request.Proxy = null;
                        request.Timeout = 5000;
                        request.Headers[HttpRequestHeader.Authorization] = "Bearer " + address.Fragment.Substring(1);
                        using (var response = (HttpWebResponse)request.GetResponse()) {
                            if (response.StatusCode != HttpStatusCode.OK) throw new InvalidDataException();
                            request.Abort();
                        }
                        if (!server.WaitForExit(15000) || server.ExitCode != 0)
                            throw new InvalidOperationException("Last-tab shutdown failed.");
                    } else {
                        ShowWindow(server, address);
                    }
                } finally {
                    // The server also receives EOF if the launcher is closed unexpectedly.
                    if (!server.HasExited) {
                        server.StandardInput.Close();
                        if (!server.WaitForExit(5000)) server.Kill();
                    }
                }
            }
            return 0;
        } catch (Exception error) {
            if (test) Console.Error.WriteLine(error.GetType().Name + ": " + error.Message);
            else MessageBox.Show(T("Could not start Inpaint.", "无法启动 Inpaint。") + "\n\n" + error.Message,
                "Inpaint", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        } finally {
            // Windows can hold files briefly after the process exits.
            for (int i = 0; i < 5 && Directory.Exists(root); i++) {
                try { Directory.Delete(root, true); }
                catch (IOException) { Thread.Sleep(150); }
                catch (UnauthorizedAccessException) { Thread.Sleep(150); }
            }
        }
    }

    static void ShowWindow(Process server, Uri address) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new Form()) {
            window.Text = "Inpaint";
            window.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            window.Font = SystemFonts.MessageBoxFont;
            window.StartPosition = FormStartPosition.CenterScreen;
            window.FormBorderStyle = FormBorderStyle.FixedDialog;
            window.MaximizeBox = false;
            window.ClientSize = new Size(402, 154);
            window.AutoScaleMode = AutoScaleMode.Dpi;
            window.AutoScaleDimensions = new SizeF(96, 96);
            var status = new Label { Left = 20, Top = 18, Width = 364, Height = 72,
                Text = T("Save before closing the editor. Tasks keep running.\n\nInpaint quits 5 seconds after the last tab closes and all tasks finish. Quit stops tasks immediately.",
                         "关闭编辑器前请先保存图片。后台任务会继续运行。\n\n关闭最后一个标签页且所有任务结束 5 秒后，Inpaint 会自动退出。点“退出”可立即停止任务。") };
            var open = new Button { Left = 20, Top = 100, Width = 235, Height = 34,
                Text = T("Open editor", "打开编辑器") };
            var quit = new Button { Left = 266, Top = 100, Width = 116, Height = 34,
                Text = T("Quit", "退出") };
            window.Controls.AddRange(new Control[] { status, open, quit });
            window.AcceptButton = open;
            open.Click += delegate {
                try {
                    Process.Start(new ProcessStartInfo(address.AbsoluteUri) { UseShellExecute = true });
                } catch {
                    MessageBox.Show(window, T("Open this private link in your browser. Do not share it.",
                        "请在浏览器中打开下方链接。请勿分享此链接。") + "\n\n" + address, "Inpaint");
                }
            };
            quit.Click += delegate { window.Close(); };
            using (var health = new System.Windows.Forms.Timer { Interval = 1000 }) {
                health.Tick += delegate {
                    if (!server.HasExited) return;
                    health.Stop();
                    if (server.ExitCode == 0) {
                        window.Close();
                        return;
                    }
                    open.Enabled = false;
                    status.Text = T("The editor stopped. Close this window and open Inpaint again.",
                        "编辑器已停止。请关闭此窗口并重新打开 Inpaint。");
                };
                health.Start();
                window.Shown += delegate {
                    if (Environment.GetEnvironmentVariable("INPAINT_NO_BROWSER") != "1") open.PerformClick();
                };
                Application.Run(window);
            }
        }
    }
}
