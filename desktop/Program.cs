using System.Diagnostics;
using System.Net.Http;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace NanoLab;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        using var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        using var window = new LabWindow();
        if (icon is not null) window.Icon = icon;
        Application.Run(window);
    }
}

internal sealed class LabWindow : Form
{
    private sealed record AppLanguage(string Id, string Name, string Back, string Notebook, string Language, string Starting, string Failed);

    private static readonly AppLanguage[] Languages =
    [
        new("en", "English", "Back", "Notebook", "Language", "Starting NanoLab…", "The page could not load."),
        new("sr-Latn", "Srpski (latinica)", "Nazad", "Beležnica", "Jezik", "NanoLab se pokreće…", "Stranica nije mogla da se učita."),
        new("de", "Deutsch", "Zurück", "Notizbuch", "Sprache", "NanoLab wird gestartet…", "Die Seite konnte nicht geladen werden."),
        new("fr", "Français", "Retour", "Carnet", "Langue", "Démarrage de NanoLab…", "Impossible de charger la page."),
        new("hr", "Hrvatski", "Natrag", "Bilježnica", "Jezik", "NanoLab se pokreće…", "Stranicu nije moguće učitati."),
        new("es", "Español", "Atrás", "Cuaderno", "Idioma", "Iniciando NanoLab…", "No se pudo cargar la página."),
        new("ru", "Русский", "Назад", "Блокнот", "Язык", "Запуск NanoLab…", "Не удалось загрузить страницу."),
        new("zh-Hans", "简体中文", "返回", "笔记本", "语言", "正在启动 NanoLab…", "无法加载页面。"),
    ];

    private sealed record UpdateText(string Menu, string Check, string Releases, string Latest, string Available, string Failed);

    private static readonly Dictionary<string, UpdateText> UpdateTexts = new()
    {
        ["en"] = new("Updates", "Check for updates", "Open GitHub releases", "Latest release: {0}\nInstalled: {1}",
            "NanoLab {0} is available. Open its release page?", "NanoLab could not check GitHub. You can still open the releases page from the Updates menu."),
        ["sr-Latn"] = new("Ažuriranja", "Proveri ažuriranja", "Otvori GitHub izdanja", "Najnovije izdanje: {0}\nInstalirano: {1}",
            "NanoLab {0} je dostupan. Otvoriti stranicu izdanja?", "Provera na GitHub-u nije uspela. Stranicu izdanja možeš otvoriti iz menija Ažuriranja."),
        ["de"] = new("Updates", "Nach Updates suchen", "GitHub-Releases öffnen", "Neuestes Release: {0}\nInstalliert: {1}",
            "NanoLab {0} ist verfügbar. Release-Seite öffnen?", "GitHub war für die Prüfung nicht erreichbar. Die Release-Seite lässt sich über das Update-Menü öffnen."),
        ["fr"] = new("Mises à jour", "Rechercher des mises à jour", "Ouvrir les versions GitHub", "Dernière version : {0}\nVersion installée : {1}",
            "NanoLab {0} est disponible. Ouvrir la page de la version ?", "La vérification GitHub a échoué. La page des versions reste accessible depuis le menu Mises à jour."),
        ["hr"] = new("Ažuriranja", "Provjeri ažuriranja", "Otvori GitHub izdanja", "Najnovije izdanje: {0}\nInstalirano: {1}",
            "NanoLab {0} dostupan je. Otvoriti stranicu izdanja?", "Provjera na GitHubu nije uspjela. Stranicu izdanja možeš otvoriti iz izbornika Ažuriranja."),
        ["es"] = new("Actualizaciones", "Buscar actualizaciones", "Abrir versiones de GitHub", "Última versión: {0}\nVersión instalada: {1}",
            "NanoLab {0} está disponible. ¿Abrir la página de la versión?", "No se pudo consultar GitHub. La página de versiones está en el menú Actualizaciones."),
        ["ru"] = new("Обновления", "Проверить обновления", "Открыть релизы GitHub", "Последний релиз: {0}\nУстановлено: {1}",
            "Вышла версия NanoLab {0}. Открыть страницу релиза?", "Проверка GitHub не удалась. Страницу релизов можно открыть из меню «Обновления»."),
        ["zh-Hans"] = new("更新", "检查更新", "打开 GitHub 发布页", "最新版本：{0}\n已安装：{1}",
            "NanoLab {0} 已发布。是否打开发布页？", "无法在 GitHub 上检查更新。请在更新菜单中打开发布页。"),
    };

    private const string ReleasesPage = "https://github.com/AP2003GIT/MicroelectronicsSimulation/releases";
    private const string ReleaseApi = "https://api.github.com/repos/AP2003GIT/MicroelectronicsSimulation/releases/latest";
    private static readonly HttpClient ReleaseClient = new() { Timeout = TimeSpan.FromSeconds(8) };
    private readonly Version installedVersion = typeof(Program).Assembly.GetName().Version ?? new Version(0, 0, 0);

    private readonly string settingsDirectory = Environment.GetEnvironmentVariable("NANOLAB_SETTINGS_DIR")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NanoLab");
    private readonly Color background = Color.FromArgb(20, 20, 29);
    private readonly WebView2 view = new() { Dock = DockStyle.Fill };
    private readonly Label status = new() { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter };
    private readonly ToolStripButton back = new("Back") { Enabled = false };
    private readonly ToolStripButton home = new("NanoLab") { Enabled = false };
    private readonly ToolStripButton notebook = new("Notebook") { Enabled = false };
    private readonly ToolStripDropDownButton languageMenu = new("Language");
    private readonly ToolStripDropDownButton updateMenu = new("Updates");
    private readonly ToolStripMenuItem installed = new() { Enabled = false };
    private readonly ToolStripMenuItem checkUpdates = new();
    private readonly ToolStripMenuItem openReleases = new();
    private AppLanguage language = Languages[0];
    private string? pendingWorkspace;
    private bool workspaceReady;
    private Process? solver;
    private Uri? labAddress;

    public LabWindow()
    {
        Text = "NanoLab";
        ClientSize = new Size(1280, 850);
        MinimumSize = new Size(500, 460);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = background;
        view.DefaultBackgroundColor = background;
        view.AccessibleName = "NanoLab simulation workspace";
        view.Visible = false;
        status.ForeColor = Color.FromArgb(237, 218, 255);
        language = ReadLanguage();
        status.Text = language.Starting;

        var navigation = new ToolStrip
        {
            AccessibleName = "NanoLab",
            Dock = DockStyle.Top, GripStyle = ToolStripGripStyle.Hidden,
            BackColor = background, ForeColor = status.ForeColor, Renderer = new NavigationRenderer(),
            Padding = new Padding(5, 2, 5, 2),
        };
        foreach (var choice in Languages)
        {
            var option = new ToolStripMenuItem(choice.Name) { Tag = choice.Id, ForeColor = status.ForeColor };
            option.Click += (_, _) => SelectLanguage(choice);
            languageMenu.DropDownItems.Add(option);
        }
        foreach (var item in new[] { installed, checkUpdates, openReleases }) item.ForeColor = status.ForeColor;
        updateMenu.DropDownItems.AddRange([installed, checkUpdates, openReleases]);
        checkUpdates.Click += async (_, _) => await CheckForUpdatesAsync();
        openReleases.Click += (_, _) => OpenReleasePage(ReleasesPage);
        foreach (var item in new ToolStripItem[] { back, home, notebook, languageMenu, updateMenu })
            item.Padding = new Padding(7, 2, 7, 2);
        navigation.Items.AddRange([back, home, notebook, languageMenu, updateMenu]);
        UpdateLanguageLabels();
        back.Click += (_, _) => { if (view.CanGoBack) view.GoBack(); };
        home.Click += (_, _) => ShowWorkspace("lab");
        notebook.Click += (_, _) => ShowWorkspace("notebook");
        Controls.Add(view);
        Controls.Add(status);
        Controls.Add(navigation);
        Shown += async (_, _) => await StartAsync();
    }

    private async Task StartAsync()
    {
        try
        {
            labAddress = await StartSolverAsync();
            if (IsDisposed) return;
            var profile = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NanoLab", "WebView");
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;

            var browser = view.CoreWebView2;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.WebMessageReceived += (_, args) =>
            {
                if (!IsWorkspace(args.Source)) return;
                try
                {
                    var message = args.TryGetWebMessageAsString();
                    const string notebookLink = "notebook-link:";
                    if (message.StartsWith(notebookLink, StringComparison.Ordinal))
                    {
                        OpenNotebookLink(message[notebookLink.Length..]);
                        return;
                    }
                    const string workbenchSave = "save-workbench:";
                    if (message.StartsWith(workbenchSave, StringComparison.Ordinal))
                    {
                        if (message.Length <= 65536) WriteSetting("workbench.json", message[workbenchSave.Length..]);
                        return;
                    }
                    if (message != "nanolab-ready") return;
                }
                catch (ArgumentException)
                {
                    return;
                }
                workspaceReady = true;
                Send("language", language.Id);
                Send("workbench", ReadSetting("workbench.json"));
                if (pendingWorkspace is string workspace)
                {
                    pendingWorkspace = null;
                    Send("workspace", workspace);
                }
            };
            browser.HistoryChanged += (_, _) => back.Enabled = view.CanGoBack;
            browser.NavigationStarting += (_, args) =>
            {
                if (!CanNavigate(args.Uri)) args.Cancel = true;
            };
            browser.SourceChanged += (_, args) =>
            {
                if (args.IsNewDocument) workspaceReady = false;
            };
            browser.NewWindowRequested += (_, args) =>
            {
                args.Handled = true;
                if (CanNavigate(args.Uri)) browser.Navigate(args.Uri);
            };
            browser.NavigationCompleted += (_, args) =>
            {
                status.Visible = !args.IsSuccess;
                view.Visible = args.IsSuccess;
                if (!args.IsSuccess) status.Text = language.Failed;
            };
            home.Enabled = true;
            notebook.Enabled = true;
            view.Source = labAddress;
        }
        catch (Exception exception)
        {
            if (IsDisposed) return;
            status.Text = language.Failed + "\n" + exception.Message;
            StopSolver();
        }
    }

    private bool CanNavigate(string address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri)) return false;
        return uri.Scheme == Uri.UriSchemeHttps && !uri.IsLoopback
            || labAddress is not null && uri.GetLeftPart(UriPartial.Authority) == labAddress.GetLeftPart(UriPartial.Authority);
    }

    private sealed class NavigationRenderer() : ToolStripProfessionalRenderer(new NavigationColors())
    {
        protected override void OnRenderArrow(ToolStripArrowRenderEventArgs args)
        {
            if (args.Item is ToolStripDropDownButton) args.ArrowColor = args.Item.ForeColor;
            base.OnRenderArrow(args);
        }
    }

    private sealed class NavigationColors : ProfessionalColorTable
    {
        private static readonly Color Surface = Color.FromArgb(25, 25, 35);
        private static readonly Color Highlight = Color.FromArgb(72, 47, 102);
        private static readonly Color Border = Color.FromArgb(125, 89, 164);

        public override Color ToolStripGradientBegin => Surface;
        public override Color ToolStripGradientMiddle => Surface;
        public override Color ToolStripGradientEnd => Surface;
        public override Color ToolStripBorder => Border;
        public override Color ToolStripDropDownBackground => Surface;
        public override Color ImageMarginGradientBegin => Surface;
        public override Color ImageMarginGradientMiddle => Surface;
        public override Color ImageMarginGradientEnd => Surface;
        public override Color MenuBorder => Border;
        public override Color MenuItemBorder => Border;
        public override Color MenuItemSelected => Highlight;
        public override Color MenuItemSelectedGradientBegin => Highlight;
        public override Color MenuItemSelectedGradientEnd => Highlight;
        public override Color MenuItemPressedGradientBegin => Highlight;
        public override Color MenuItemPressedGradientEnd => Highlight;
        public override Color ButtonSelectedBorder => Border;
        public override Color ButtonSelectedGradientBegin => Highlight;
        public override Color ButtonSelectedGradientEnd => Highlight;
        public override Color ButtonPressedGradientBegin => Highlight;
        public override Color ButtonPressedGradientEnd => Highlight;
        public override Color CheckBackground => Highlight;
        public override Color CheckSelectedBackground => Border;
    }

    private bool IsWorkspace(string address) =>
        labAddress is not null && Uri.TryCreate(address, UriKind.Absolute, out var uri)
        && uri.GetLeftPart(UriPartial.Authority) == labAddress.GetLeftPart(UriPartial.Authority);

    private void ShowWorkspace(string workspace)
    {
        if (labAddress is null || view.CoreWebView2 is null) return;
        if (workspaceReady && IsWorkspace(view.CoreWebView2.Source))
        {
            Send("workspace", workspace);
            return;
        }
        pendingWorkspace = workspace;
        if (!IsWorkspace(view.CoreWebView2.Source)) view.Source = labAddress;
    }

    private void Send(string type, string value)
    {
        var browser = view.CoreWebView2;
        if (workspaceReady && browser is not null && IsWorkspace(browser.Source))
            browser.PostWebMessageAsJson(JsonSerializer.Serialize(new { type, value }));
    }

    private string ReadSetting(string name)
    {
        try
        {
            var file = new FileInfo(Path.Combine(settingsDirectory, name));
            return file.Exists && file.Length <= 65536 ? File.ReadAllText(file.FullName).Trim() : "";
        }
        catch (IOException)
        {
            return "";
        }
        catch (UnauthorizedAccessException)
        {
            return "";
        }
    }

    private AppLanguage ReadLanguage()
    {
        var stored = ReadSetting("language.txt");
        return Languages.FirstOrDefault(choice => choice.Id == stored) ?? Languages[0];
    }

    private void SelectLanguage(AppLanguage choice)
    {
        language = choice;
        UpdateLanguageLabels();
        if (!view.Visible) status.Text = language.Starting;
        Send("language", choice.Id);
        WriteSetting("language.txt", choice.Id);
    }

    private void WriteSetting(string name, string value)
    {
        try
        {
            Directory.CreateDirectory(settingsDirectory);
            string temporary = Path.Combine(settingsDirectory, "setting-" + Guid.NewGuid() + ".tmp");
            try
            {
                File.WriteAllText(temporary, value);
                File.Move(temporary, Path.Combine(settingsDirectory, name), overwrite: true);
            }
            finally
            {
                File.Delete(temporary);
            }
        }
        catch (IOException)
        {
            // Keep the setting available for the current session.
        }
        catch (UnauthorizedAccessException)
        {
            // Keep the setting available for the current session.
        }
    }

    private void UpdateLanguageLabels()
    {
        back.Text = language.Back;
        notebook.Text = language.Notebook;
        languageMenu.Text = language.Language;
        var updates = UpdateTexts[language.Id];
        updateMenu.Text = updates.Menu;
        installed.Text = "NanoLab " + installedVersion.ToString(3);
        checkUpdates.Text = updates.Check;
        openReleases.Text = updates.Releases;
        foreach (ToolStripMenuItem option in languageMenu.DropDownItems)
            option.Checked = Equals(option.Tag, language.Id);
    }

    private async Task CheckForUpdatesAsync()
    {
        checkUpdates.Enabled = false;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, ReleaseApi);
            request.Headers.UserAgent.ParseAdd("NanoLab/" + installedVersion.ToString(3));
            request.Headers.Accept.ParseAdd("application/vnd.github+json");
            using var response = await ReleaseClient.SendAsync(request);
            response.EnsureSuccessStatusCode();
            using var release = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            var tag = release.RootElement.GetProperty("tag_name").GetString();
            if (tag is null || !tag.StartsWith('v') || !Version.TryParse(tag[1..], out var latest) ||
                latest.Build < 0 || latest.Revision >= 0) throw new FormatException();
            if (IsDisposed) return;

            var updates = UpdateTexts[language.Id];
            if (latest > installedVersion)
            {
                if (MessageBox.Show(this, string.Format(updates.Available, latest), updates.Menu,
                    MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                    OpenReleasePage(ReleasesPage + "/tag/v" + latest);
            }
            else
            {
                MessageBox.Show(this, string.Format(updates.Latest, latest, installedVersion.ToString(3)),
                    updates.Menu, MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException
            or JsonException or FormatException or InvalidOperationException or KeyNotFoundException)
        {
            if (!IsDisposed) ShowUpdateError();
        }
        finally
        {
            if (!IsDisposed) checkUpdates.Enabled = true;
        }
    }

    private void OpenReleasePage(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch (System.ComponentModel.Win32Exception)
        {
            ShowUpdateError();
        }
    }

    private void OpenNotebookLink(string address)
    {
        if (address.Length > 2048 || !Uri.TryCreate(address, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp) || !string.IsNullOrEmpty(uri.UserInfo)) return;
        try
        {
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        }
        catch (System.ComponentModel.Win32Exception exception)
        {
            MessageBox.Show(this, exception.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }

    private void ShowUpdateError()
    {
        var updates = UpdateTexts[language.Id];
        MessageBox.Show(this, updates.Failed, updates.Menu, MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private async Task<Uri> StartSolverAsync()
    {
        var start = new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory, "runtime", "bin", "java.exe"))
        {
            CreateNoWindow = true, UseShellExecute = false,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
        };
        start.ArgumentList.Add("-cp");
        start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "app", "NanoLab.jar"));
        start.ArgumentList.Add("LabServer");
        start.ArgumentList.Add("--embedded");
        solver = Process.Start(start) ?? throw new InvalidOperationException("The Java solver did not start.");
        _ = solver.StandardError.ReadToEndAsync();
        string? started = await solver.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(15));
        const string prefix = "NanoLab is listening at ";
        if (started?.StartsWith(prefix, StringComparison.Ordinal) != true
            || !Uri.TryCreate(started[prefix.Length..], UriKind.Absolute, out var address)
            || address.Scheme != Uri.UriSchemeHttp || address.Host != "127.0.0.1")
        {
            throw new InvalidOperationException("The Java solver did not provide a local address.");
        }
        return address;
    }

    private void StopSolver()
    {
        if (solver is null) return;
        try
        {
            solver.StandardInput.Close();
            if (!solver.WaitForExit(1500)) solver.Kill();
        }
        catch (InvalidOperationException)
        {
            // The process may already have exited.
        }
        finally
        {
            solver.Dispose();
            solver = null;
        }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        StopSolver();
        base.OnFormClosed(e);
    }
}
