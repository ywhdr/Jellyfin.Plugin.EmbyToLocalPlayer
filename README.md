# Jellyfin.Plugin.EmbyToLocalPlayer

A Jellyfin 10.10.x plugin that dynamically injects a Tampermonkey-free [embyToLocalPlayer](https://github.com/kjtsune/embyToLocalPlayer) client script into Jellyfin Web UI, with automatic local-daemon detection, seamless web playback fallback, unified Dashboard configuration, hot config sync, and one-click pre-configured Windows client packaging.

## Features

- **No Tampermonkey Required**: Injects the adapted client script directly into `<head>` of `/web/index.html` via ASP.NET Core middleware (`IStartupFilter`), without modifying container files on disk. Survives Docker image upgrades.
- **Auto-Detect & Seamless Fallback**: Probes `http://127.0.0.1:58000/` (`OPTIONS`, configurable timeout) before intercepting playback. Desktops running the local daemon launch PotPlayer/MPV/VLC automatically; phones, tablets, or other browsers seamlessly fall back to Jellyfin's native web player.
- **3-State Header Indicator**:
  - Green: local daemon online & enabled in this browser
  - Orange: local daemon online, manually paused in this browser
  - Gray: local daemon offline (auto-fallback active) + quick download link
- **Unified Dashboard Settings**: Configure player selection, executable paths, progress sync, fullscreen, title formatting, playlist auto-next, subtitle priority, and SMB path mappings (`[src] => [dst]`) directly inside Jellyfin Dashboard.
- **Hot Config Sync (`POST /syncConfig/`)**: Push whitelisted configuration updates directly from Jellyfin Dashboard to the running local daemon on `127.0.0.1:58000` without restarting it (`.exe` paths are excluded from remote sync for safety and only written to downloaded packages).
- **Dynamic Client Packaging**: `GET /EmbyToLocalPlayer/download-client` dynamically updates `client_bundle.zip` with a freshly generated `embyToLocalPlayer_config.ini` and streams `embyToLocalPlayer-win-configured.zip`.

## Build

Requires `.NET 8.0 SDK` and targets `Jellyfin 10.10.7`:

```powershell
dotnet build -c Release Jellyfin.Plugin.EmbyToLocalPlayer.csproj
```

## Installation (Jellyfin Server)

1. Create `<jellyfin-config>/plugins/EmbyToLocalPlayer_1.0.0.0/` and copy:
   - `bin/Release/net8.0/Jellyfin.Plugin.EmbyToLocalPlayer.dll`
   - `meta.json` (with `targetAbi: "10.10.0.0"` and `guid: "a7c4e182-9d3b-4f6a-8e21-3c5d7b9f4e10"`)
2. *(Optional, for one-click `.zip` download)* Pack a clean Windows `embyToLocalPlayer` portable bundle (`python_embed/`, `utils/`, `embyToLocalPlayer.py`, `embyToLocalPlayer_debug.bat`, `install_autostart.bat`) under an `embyToLocalPlayer/` prefix inside `<jellyfin-config>/plugins/EmbyToLocalPlayer_1.0.0.0/client_bundle.zip`. Keeping native Win32 DLLs inside a zip prevents Jellyfin's recursive plugin loader from attempting to load them as .NET assemblies.
3. Restart Jellyfin and hard-refresh (`Ctrl + F5`) the Web UI.

## Local Daemon Integration (`client_patches/`)

The `client_patches/` folder includes the companion helpers added for the local Windows `embyToLocalPlayer` daemon:

- `sync_config.py`: Whitelisted `POST /syncConfig/` config updater & hot-reload helper (imported by `utils/http_server.py`).
- `install_autostart.bat`: One-click Windows Startup `.vbs` installer and daemon health check.
- *Tip for non-ASCII Windows hostnames*: Ensure `utils/emby_api_thin.py` and `utils/emby_api.py` fall back to an ASCII `Device` name when `socket.gethostname()` contains non-ASCII characters to avoid `UnicodeEncodeError: 'latin-1'`.
