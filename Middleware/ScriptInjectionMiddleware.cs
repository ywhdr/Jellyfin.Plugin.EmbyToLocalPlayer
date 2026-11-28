using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Jellyfin.Plugin.EmbyToLocalPlayer.Configuration;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.EmbyToLocalPlayer.Middleware;

/// <summary>
/// Middleware that serves the adapted embyToLocalPlayer JS bundle, downloads configured client packages, and injects into index.html.
/// </summary>
public class ScriptInjectionMiddleware
{
    private const string ClientScriptEndpointSuffix = "/EmbyToLocalPlayer/client.js";
    private const string DownloadClientEndpointSuffix = "/EmbyToLocalPlayer/download-client";
    private const string DownloadConfigEndpointSuffix = "/EmbyToLocalPlayer/download-config";
    private const string InjectMarker = "__ETLP_CLIENT_INJECTED__";
    private const string ScriptTag = "<script id=\"__ETLP_CLIENT_INJECTED__\" src=\"../EmbyToLocalPlayer/client.js?v=1.0.0.0\"></script>";

    private static readonly Regex HeadOpenRegex = new("<head\\b[^>]*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Lazy<string> EmbeddedClientJs = new(LoadEmbeddedClientScript);

    private readonly RequestDelegate _next;
    private readonly ILogger<ScriptInjectionMiddleware> _logger;

    /// <summary>
    /// Initializes a new instance of the <see cref="ScriptInjectionMiddleware"/> class.
    /// </summary>
    /// <param name="next">Next middleware delegate.</param>
    /// <param name="logger">Logger instance.</param>
    public ScriptInjectionMiddleware(RequestDelegate next, ILogger<ScriptInjectionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    /// <summary>
    /// Processes incoming HTTP requests.
    /// </summary>
    /// <param name="context">Current HTTP context.</param>
    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path.Value ?? string.Empty;

        if (HttpMethods.IsGet(context.Request.Method))
        {
            if (path.EndsWith(ClientScriptEndpointSuffix, StringComparison.OrdinalIgnoreCase))
            {
                await ServeClientScriptAsync(context).ConfigureAwait(false);
                return;
            }

            if (path.EndsWith(DownloadConfigEndpointSuffix, StringComparison.OrdinalIgnoreCase))
            {
                await ServeConfigIniAsync(context).ConfigureAwait(false);
                return;
            }

            if (path.EndsWith(DownloadClientEndpointSuffix, StringComparison.OrdinalIgnoreCase))
            {
                await ServeClientZipAsync(context).ConfigureAwait(false);
                return;
            }

            var config = Plugin.Instance?.Configuration;
            if (config?.Enabled == true && IsWebIndexPath(path))
            {
                await InjectIntoIndexHtmlAsync(context).ConfigureAwait(false);
                return;
            }
        }

        await _next(context).ConfigureAwait(false);
    }

    private static bool IsWebIndexPath(string path)
    {
        return path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/index.html", StringComparison.OrdinalIgnoreCase);
    }

    private static async Task ServeClientScriptAsync(HttpContext context)
    {
        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        var clientConfigJson = JsonSerializer.Serialize(new
        {
            localServerUrl = config.LocalServerUrl,
            autoDetectLocalServer = config.AutoDetectLocalServer,
            probeTimeoutMs = config.ProbeTimeoutMs,
            showQuickToggle = config.ShowQuickToggle,
            enableResumeReorder = config.EnableResumeReorder,
            disableOpenFolder = config.DisableOpenFolder,
            disableForLiveTv = config.DisableForLiveTv,
        });

        var payload = $"window.__ETLP_PLUGIN_CONFIG__ = {clientConfigJson};\n{EmbeddedClientJs.Value}";
        var bytes = Encoding.UTF8.GetBytes(payload);

        context.Response.StatusCode = StatusCodes.Status200OK;
        context.Response.ContentType = "application/javascript; charset=utf-8";
        context.Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
        context.Response.ContentLength = bytes.Length;
        await context.Response.Body.WriteAsync(bytes, context.RequestAborted).ConfigureAwait(false);
    }

    private static async Task ServeConfigIniAsync(HttpContext context)
    {
        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        var iniText = IniGenerator.GenerateConfigIni(config);
        var bytes = Encoding.UTF8.GetBytes(iniText);

        context.Response.StatusCode = StatusCodes.Status200OK;
        context.Response.ContentType = "text/plain; charset=utf-8";
        context.Response.Headers["Content-Disposition"] = "attachment; filename=\"embyToLocalPlayer_config.ini\"";
        context.Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
        context.Response.ContentLength = bytes.Length;
        await context.Response.Body.WriteAsync(bytes, context.RequestAborted).ConfigureAwait(false);
    }

    private async Task ServeClientZipAsync(HttpContext context)
    {
        var pluginDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? string.Empty;
        var bundleDir = Path.Combine(pluginDir, "client_bundle");
        if (!Directory.Exists(bundleDir))
        {
            _logger.LogWarning("client_bundle directory not found at {BundleDir}", bundleDir);
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            context.Response.ContentType = "text/plain; charset=utf-8";
            await context.Response.WriteAsync("client_bundle not found in plugin directory.", context.RequestAborted).ConfigureAwait(false);
            return;
        }

        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        var iniText = IniGenerator.GenerateConfigIni(config);

        using var zipStream = new MemoryStream();
        using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var filePath in Directory.EnumerateFiles(bundleDir, "*", SearchOption.AllDirectories))
            {
                var relativePath = Path.GetRelativePath(bundleDir, filePath).Replace('\\', '/');
                if (ShouldSkipBundleEntry(relativePath))
                {
                    continue;
                }

                var entry = archive.CreateEntry($"embyToLocalPlayer/{relativePath}", CompressionLevel.Optimal);
                using var entryStream = entry.Open();
                using var fileStream = File.OpenRead(filePath);
                await fileStream.CopyToAsync(entryStream, context.RequestAborted).ConfigureAwait(false);
            }

            var iniEntry = archive.CreateEntry("embyToLocalPlayer/embyToLocalPlayer_config.ini", CompressionLevel.Optimal);
            using (var iniStream = iniEntry.Open())
            {
                var iniBytes = Encoding.UTF8.GetBytes(iniText);
                await iniStream.WriteAsync(iniBytes, context.RequestAborted).ConfigureAwait(false);
            }
        }

        zipStream.Position = 0;
        context.Response.StatusCode = StatusCodes.Status200OK;
        context.Response.ContentType = "application/zip";
        context.Response.Headers["Content-Disposition"] = "attachment; filename=\"embyToLocalPlayer-win-configured.zip\"";
        context.Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
        context.Response.ContentLength = zipStream.Length;
        await zipStream.CopyToAsync(context.Response.Body, context.RequestAborted).ConfigureAwait(false);
    }

    private static bool ShouldSkipBundleEntry(string relativePath)
    {
        if (relativePath.Equals("embyToLocalPlayer_config.ini", StringComparison.OrdinalIgnoreCase)
            || relativePath.Equals("log.txt", StringComparison.OrdinalIgnoreCase)
            || relativePath.Equals("embyToLocalPlayer.user.js", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return relativePath.Contains("/__pycache__/", StringComparison.OrdinalIgnoreCase)
            || relativePath.StartsWith("__pycache__/", StringComparison.OrdinalIgnoreCase)
            || relativePath.EndsWith(".pyc", StringComparison.OrdinalIgnoreCase);
    }

    private async Task InjectIntoIndexHtmlAsync(HttpContext context)
    {
        // Strip compression and conditional cache headers so static file middleware yields plain 200 HTML.
        context.Request.Headers.Remove("Accept-Encoding");
        context.Request.Headers.Remove("If-None-Match");
        context.Request.Headers.Remove("If-Modified-Since");

        var originalBody = context.Response.Body;
        using var buffer = new MemoryStream();
        context.Response.Body = buffer;

        try
        {
            await _next(context).ConfigureAwait(false);

            buffer.Seek(0, SeekOrigin.Begin);
            var isHtml = context.Response.StatusCode == StatusCodes.Status200OK
                && (context.Response.ContentType?.Contains("text/html", StringComparison.OrdinalIgnoreCase) ?? false)
                && !context.Response.Headers.ContainsKey("Content-Encoding");

            if (!isHtml)
            {
                context.Response.Body = originalBody;
                await buffer.CopyToAsync(originalBody, context.RequestAborted).ConfigureAwait(false);
                return;
            }

            var html = Encoding.UTF8.GetString(buffer.ToArray());
            var transformed = TransformIndexHtml(html);
            var outBytes = Encoding.UTF8.GetBytes(transformed);

            context.Response.Body = originalBody;
            context.Response.Headers.Remove("ETag");
            context.Response.Headers.Remove("Last-Modified");
            context.Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
            context.Response.ContentLength = outBytes.Length;
            await originalBody.WriteAsync(outBytes, context.RequestAborted).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to inject EmbyToLocalPlayer script into index.html");
            context.Response.Body = originalBody;
            if (!context.Response.HasStarted && buffer.Length > 0)
            {
                buffer.Seek(0, SeekOrigin.Begin);
                await buffer.CopyToAsync(originalBody, context.RequestAborted).ConfigureAwait(false);
            }
            else
            {
                throw;
            }
        }
    }

    /// <summary>
    /// Injects the plugin client script tag immediately after the opening head tag.
    /// </summary>
    /// <param name="html">Original HTML document.</param>
    /// <returns>Transformed HTML document.</returns>
    public static string TransformIndexHtml(string html)
    {
        if (string.IsNullOrEmpty(html) || html.Contains(InjectMarker, StringComparison.Ordinal))
        {
            return html;
        }

        if (HeadOpenRegex.IsMatch(html))
        {
            return HeadOpenRegex.Replace(html, m => m.Value + ScriptTag, 1);
        }

        if (html.Contains("</body>", StringComparison.OrdinalIgnoreCase))
        {
            return Regex.Replace(html, "</body>", $"{ScriptTag}</body>", RegexOptions.IgnoreCase);
        }

        return html + ScriptTag;
    }

    private static string LoadEmbeddedClientScript()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var resourceName = $"{typeof(Plugin).Namespace}.Web.embyToLocalPlayer.client.js";
        using var stream = assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"Embedded resource not found: {resourceName}");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }
}
