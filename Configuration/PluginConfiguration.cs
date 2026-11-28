using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.EmbyToLocalPlayer.Configuration;

/// <summary>
/// Configuration options for the EmbyToLocalPlayer web injector and local client bundle.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>
    /// Gets or sets a value indicating whether script injection is enabled.
    /// </summary>
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Gets or sets the local embyToLocalPlayer daemon URL reachable from the user's browser.
    /// </summary>
    public string LocalServerUrl { get; set; } = "http://127.0.0.1:58000";

    /// <summary>
    /// Gets or sets a value indicating whether the client probes the local daemon and falls back to web playback when offline.
    /// </summary>
    public bool AutoDetectLocalServer { get; set; } = true;

    /// <summary>
    /// Gets or sets the probe timeout in milliseconds when checking if the local daemon is alive.
    /// </summary>
    public int ProbeTimeoutMs { get; set; } = 300;

    /// <summary>
    /// Gets or sets a value indicating whether to render a quick-toggle button in the Jellyfin header bar.
    /// </summary>
    public bool ShowQuickToggle { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether recently added items in Continue Watching are moved forward.
    /// </summary>
    public bool EnableResumeReorder { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether the Open Folder button on media info is hidden.
    /// </summary>
    public bool DisableOpenFolder { get; set; } = false;

    /// <summary>
    /// Gets or sets a value indicating whether Live TV channels stay in the web player.
    /// </summary>
    public bool DisableForLiveTv { get; set; } = false;

    /// <summary>
    /// Gets or sets the default local player key (pot, mpv, vlc, hc, be).
    /// </summary>
    public string ClientPlayer { get; set; } = "pot";

    /// <summary>
    /// Gets or sets the Windows executable path for PotPlayer.
    /// </summary>
    public string PotPlayerPath { get; set; } = @"C:\Program Files\DAUM\PotPlayer\PotPlayerMini64.exe";

    /// <summary>
    /// Gets or sets the Windows executable path for mpv.
    /// </summary>
    public string MpvPath { get; set; } = @"C:\Green\mpv\mpv.exe";

    /// <summary>
    /// Gets or sets the Windows executable path for VLC.
    /// </summary>
    public string VlcPath { get; set; } = @"C:\Green\vlc\vlc.exe";

    /// <summary>
    /// Gets or sets the Windows executable path for MPC-HC.
    /// </summary>
    public string MpcHcPath { get; set; } = @"C:\Green\MPC-HC\mpc-hc64.exe";

    /// <summary>
    /// Gets or sets the Windows executable path for MPC-BE.
    /// </summary>
    public string MpcBePath { get; set; } = @"C:\Green\MPC-BE\mpc-be64.exe";

    /// <summary>
    /// Gets or sets a value indicating whether playback progress is synced back to Jellyfin after closing the player.
    /// </summary>
    public bool UpdateProgress { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether the local player starts in fullscreen.
    /// </summary>
    public bool Fullscreen { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether the player window title is formatted with series/episode metadata.
    /// </summary>
    public bool PrettyTitle { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether multi-episode playlists are enabled.
    /// </summary>
    public bool PlaylistEnabled { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether HTTP subtitle streams auto-advance when closed near the end.
    /// </summary>
    public bool HttpSubAutoNextEp { get; set; } = false;

    /// <summary>
    /// Gets or sets the comma-separated subtitle preference keywords.
    /// </summary>
    public string SubtitlePriority { get; set; } = "中英特效, 双语特效, 简中特效, 简体特效, 特效, 中上, 中英, 双语, 简, simp, 中, chi, ass, srt, sup, und, (";

    /// <summary>
    /// Gets or sets newline-delimited server-to-local SMB path mappings (e.g. "/data/animates => Z:\\animate").
    /// </summary>
    public string PathMappings { get; set; } = string.Empty;
}
