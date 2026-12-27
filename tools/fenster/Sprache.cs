// Sprache.cs – englische Texte des Programmfensters. Deutscher Text = Schlüssel.
using System;
using System.Collections.Generic;

static class Sprache
{
    public static bool Englisch { get; private set; }

    static readonly Dictionary<string, string> En = new Dictionary<string, string>
    {
        { "Aufruf: Fenster.exe <url> <profilordner> [--sprache de|en]",
          "Usage: Fenster.exe <url> <profile folder> [--sprache de|en]" },
        { "Für das Tipptrainer-Fenster fehlt die WebView2-Laufzeit von Windows.",
          "The Tipptrainer window needs the WebView2 Runtime for Windows, which is missing." },
        { "Sie ist in Windows 11 eingebaut und lässt sich bei Microsoft kostenlos nachinstallieren (\"WebView2 Runtime\").",
          "It is built into Windows 11 and is available as a free download from Microsoft (\"WebView2 Runtime\")." },
        { "Das Fenster konnte nicht starten:", "The window could not start:" },
    };

    // wahl: "de", "en" oder anderes = nach der Windows-Anzeigesprache (Deutsch, sonst Englisch)
    public static void Setzen(string wahl, string system)
    {
        string s = wahl == "de" || wahl == "en" ? wahl : system;
        Englisch = !(s == "de" || s.StartsWith("de-", StringComparison.OrdinalIgnoreCase));
    }

    public static string T(string text)
    {
        string en;
        return Englisch && En.TryGetValue(text, out en) ? en : text;
    }
}
