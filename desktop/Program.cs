using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace NanoLab;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new LabWindow());
    }
}

internal sealed class LabWindow : Form
{
    private readonly Color background = Color.FromArgb(22, 16, 37);
    private readonly WebView2 view = new() { Dock = DockStyle.Fill };
    private readonly Label status = new() { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter };
    private readonly ToolStripButton back = new("Back") { Enabled = false };
    private readonly ToolStripButton home = new("NanoLab") { Enabled = false };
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
        status.Text = "Starting NanoLab…";

        var navigation = new ToolStrip
        {
            Dock = DockStyle.Top, GripStyle = ToolStripGripStyle.Hidden,
            BackColor = background, ForeColor = status.ForeColor, RenderMode = ToolStripRenderMode.System,
        };
        navigation.Items.AddRange([back, home]);
        back.Click += (_, _) => { if (view.CanGoBack) view.GoBack(); };
        home.Click += (_, _) => { if (labAddress is not null) view.Source = labAddress; };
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
            browser.HistoryChanged += (_, _) => back.Enabled = view.CanGoBack;
            browser.NavigationStarting += (_, args) =>
            {
                if (!CanNavigate(args.Uri)) args.Cancel = true;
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
                if (!args.IsSuccess) status.Text = "The page could not load. Select NanoLab to return to the workspace.";
            };
            home.Enabled = true;
            view.Source = labAddress;
        }
        catch (Exception exception)
        {
            if (IsDisposed) return;
            status.Text = "NanoLab could not start.\n" + exception.Message;
            StopSolver();
        }
    }

    private bool CanNavigate(string address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri)) return false;
        return uri.Scheme == Uri.UriSchemeHttps && !uri.IsLoopback
            || labAddress is not null && uri.GetLeftPart(UriPartial.Authority) == labAddress.GetLeftPart(UriPartial.Authority);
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
