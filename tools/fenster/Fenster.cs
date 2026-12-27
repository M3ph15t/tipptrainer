// Fenster.cs – eigenes Programmfenster des Tipptrainers (WinForms + WebView2).
//
// Aufruf:  Fenster.exe <url> <profilordner> [--sprache de|en]
//   url           Adresse des lokalen Trainer-Servers, z. B. http://127.0.0.1:8097/
//   profilordner  Ordner für das WebView2-Profil; dort liegt auch fenster.txt (Fensterlage)
//   --sprache     Sprache der Meldungen; ohne Angabe wie Windows (Deutsch, sonst Englisch).
//                 Englische Texte: Sprache.cs
//
// Rückgabewerte: 0 = normal beendet, 1 = falscher Aufruf, 2 = WebView2-Laufzeit fehlt
// (server.cjs öffnet dann den Standardbrowser).
//
// Die Seite meldet ihr Farbschema per window.chrome.webview.postMessage("theme:<name>");
// danach richten sich Fensterhintergrund und helle/dunkle Titelleiste.
//
// Bauen: tools\fenster\bauen.ps1 (csc.exe aus .NET Framework 4, keine weiteren Werkzeuge nötig).
// Neu geschrieben nach dem Verhalten der früheren Fenster.exe, deren Quelltext verloren war.
using System;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Fenster
{
    const string Titel = "Tipptrainer";

    static Form form;
    static WebView2 view;
    static string stateFile;

    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    // Hintergrundfarbe je Farbschema der Seite (vermeidet weißes Aufblitzen beim Laden)
    static Color Hintergrund(string theme)
    {
        switch (theme)
        {
            case "oled": return Color.Black;
            case "hell": return Color.FromArgb(244, 239, 230);
            case "nacht": return Color.FromArgb(11, 16, 32);
            case "ruhig": return Color.FromArgb(27, 28, 32);
            default: return Color.FromArgb(20, 22, 27);
        }
    }

    [STAThread]
    static int Main(string[] args)
    {
        string system = CultureInfo.CurrentUICulture.Name;   // Windows-Anzeigesprache, z. B. de-DE
        int s0 = Array.IndexOf(args, "--sprache");
        Sprache.Setzen(s0 >= 0 && s0 + 1 < args.Length ? args[s0 + 1] : null, system);

        if (args.Length < 2)
        {
            MessageBox.Show(Sprache.T("Aufruf: Fenster.exe <url> <profilordner> [--sprache de|en]"), Titel);
            return 1;
        }
        string url = args[0];
        string profil = args[1];

        // Scharf auf allen Bildschirmen (DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4)
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        string version = null;
        try { version = CoreWebView2Environment.GetAvailableBrowserVersionString(null, null); } catch { }
        if (string.IsNullOrEmpty(version))
        {
            MessageBox.Show(Sprache.T("Für das Tipptrainer-Fenster fehlt die WebView2-Laufzeit von Windows.") + "\n\n" +
                Sprache.T("Sie ist in Windows 11 eingebaut und lässt sich bei Microsoft kostenlos nachinstallieren (\"WebView2 Runtime\")."),
                Titel, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 2;
        }

        Directory.CreateDirectory(profil);
        stateFile = Path.Combine(profil, "fenster.txt");

        form = new Form();
        form.Text = Titel;
        form.BackColor = Hintergrund(null);
        form.StartPosition = FormStartPosition.CenterScreen;
        form.ClientSize = new Size(1140, 960);
        form.MinimumSize = new Size(560, 420);
        try { form.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        RestoreBounds();

        view = new WebView2();
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = form.BackColor;
        var props = new CoreWebView2CreationProperties();
        props.UserDataFolder = profil;
        // Knöpfe der Rückfragen (OK/Abbrechen) in der Sprache der Oberfläche
        props.Language = Sprache.Englisch ? "en-US" : "de";
        view.CreationProperties = props;
        form.Controls.Add(view);

        form.HandleCreated += (s, e) => SetDarkTitle(true);
        form.Load += async (s, e) =>
        {
            try
            {
                await view.EnsureCoreWebView2Async(null, null);
                CoreWebView2 core = view.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsZoomControlEnabled = true;
                core.DocumentTitleChanged += (o, a) =>
                    form.Text = string.IsNullOrEmpty(core.DocumentTitle) ? Titel : core.DocumentTitle;
                core.WindowCloseRequested += (o, a) => form.Close();   // window.close() in der Seite
                core.NewWindowRequested += (o, a) => a.Handled = true;  // keine Popups/neuen Fenster
                core.WebMessageReceived += OnMessage;
                // Die Seite wählt bei „Automatisch“ nach der Windows-Sprache, nicht nach props.Language
                await core.AddScriptToExecuteOnDocumentCreatedAsync(
                    "window.TIPPTRAINER_SYSTEMSPRACHE = '" + system + "';");
                core.Navigate(url);
            }
            catch (Exception ex)
            {
                MessageBox.Show(Sprache.T("Das Fenster konnte nicht starten:") + "\n" + ex.Message, Titel,
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                form.Close();
            }
        };
        form.FormClosing += (s, e) => SaveBounds();

        Application.Run(form);
        return 0;
    }

    // Nachricht der Seite: "theme:<name>" (oled, hell, nacht, ruhig, sonst Standard dunkel)
    static void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string msg;
        try { msg = e.TryGetWebMessageAsString(); } catch { return; }
        if (msg == null || !msg.StartsWith("theme:")) return;
        string theme = msg.Substring(6);
        SetDarkTitle(theme != "hell");
        Color c = Hintergrund(theme);
        form.BackColor = c;
        view.DefaultBackgroundColor = c;
    }

    // Titelleiste hell/dunkel (DWMWA_USE_IMMERSIVE_DARK_MODE = 20)
    static void SetDarkTitle(bool dark)
    {
        if (form == null || !form.IsHandleCreated) return;
        int wert = dark ? 1 : 0;
        try { DwmSetWindowAttribute(form.Handle, 20, ref wert, 4); } catch { }
    }

    // Fensterlage aus fenster.txt: "x,y,breite,höhe,normal|max". Nur übernehmen, wenn sie
    // noch auf einem vorhandenen Bildschirm liegt und nicht winzig ist.
    static void RestoreBounds()
    {
        try
        {
            string[] t = File.ReadAllText(stateFile).Split(',');
            var r = new Rectangle(int.Parse(t[0]), int.Parse(t[1]), int.Parse(t[2]), int.Parse(t[3]));
            bool sichtbar = false;
            foreach (Screen s in Screen.AllScreens)
                if (s.WorkingArea.IntersectsWith(r)) sichtbar = true;
            if (!sichtbar || r.Width < 400 || r.Height < 300) return;
            form.StartPosition = FormStartPosition.Manual;
            form.Bounds = r;
            if (t.Length > 4 && t[4] == "max") form.WindowState = FormWindowState.Maximized;
        }
        catch { }
    }

    static void SaveBounds()
    {
        try
        {
            Rectangle r = form.WindowState != FormWindowState.Normal ? form.RestoreBounds : form.Bounds;
            File.WriteAllText(stateFile, string.Format("{0},{1},{2},{3},{4}",
                r.X, r.Y, r.Width, r.Height,
                form.WindowState == FormWindowState.Maximized ? "max" : "normal"));
        }
        catch { }
    }
}
