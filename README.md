# Jellyfin.Plugin.EmbyToLocalPlayer

适用于 **Jellyfin 10.10.x** 的服务端插件：由服务端向 Jellyfin 网页端动态注入去油猴化的 [embyToLocalPlayer](https://github.com/kjtsune/embyToLocalPlayer) 客户端脚本，实现 **无需安装 Tampermonkey/油猴扩展** 即可从网页端直接唤起本机外部播放器（PotPlayer / MPV / VLC / MPC-HC / MPC-BE）并自动回传观看进度，同时支持多设备自动回退、控制台统一配置热同步与预配置 Windows 客户端一键打包下载。

## 核心特性

- **免油猴 `<head>` 精准注入**：通过 ASP.NET Core 中间件（`IStartupFilter`）在运行时将客户端脚本注入 `/web/index.html` 的 `<head>` 最前方，不修改容器内物理文件，Docker 更新镜像后配置与插件均完整保留。
- **自动探测与无感回退**：拦截播放前先向本地服务（默认 `http://127.0.0.1:58000/`）发起快速 `OPTIONS` 探测（默认超时 `300ms`）。已运行后台的电脑直接拉起本地播放器；手机、平板或未安装后台的设备则静默无缝使用网页原生播放器，不会弹窗报错。
- **顶栏三态状态点与快捷开关**：
  - 🟢 **绿点**：本地后台在线且当前浏览器已启用本地播放
  - 🟠 **橙点**：本地后台在线，但当前浏览器已手动禁用（临时走网页播放）
  - ⚪ **灰点**：本地后台离线（自动回退网页播放），弹窗内直接提供预配置客户端下载入口
- **Jellyfin 控制台统一设置**：在「控制台 → 插件 → EmbyToLocalPlayer」中集中配置默认播放器、各播放器 `.exe` 路径、进度回传、自动全屏、标题美化、剧集连播、外挂字幕优先级与 SMB 读取硬盘路径映射（`[src] => [dst]`）。
- **一键热同步（`POST /syncConfig/`）**：在网页后台点「保存并热同步到当前电脑」即可把配置实时写入本机 `embyToLocalPlayer_config.ini` 并立即热生效，无需重启本地后台（出于安全边界，`.exe` 路径仅在下载安装包时生成，不通过网页远程覆盖）。
- **动态打包下载客户端（`GET /EmbyToLocalPlayer/download-client`）**：根据当前插件配置实时生成 `embyToLocalPlayer_config.ini`，与 `client_bundle.zip` 合并输出 `embyToLocalPlayer-win-configured.zip`，新电脑解压即用。

## 编译构建

需要 `.NET 8.0 SDK`（目标框架为 `net8.0`，适配 Jellyfin `10.10.7`）：

```powershell
dotnet build -c Release Jellyfin.Plugin.EmbyToLocalPlayer.csproj
```

## 服务端安装（Jellyfin）

1. 在 Jellyfin 配置目录新建 `plugins/EmbyToLocalPlayer_1.0.0.0/`，放入以下文件：
   - 编译产物：`bin/Release/net8.0/Jellyfin.Plugin.EmbyToLocalPlayer.dll`
   - 插件元数据：`meta.json`（`targetAbi` 为 `10.10.0.0`，`guid` 为 `a7c4e182-9d3b-4f6a-8e21-3c5d7b9f4e10`）
2. *（可选，用于开启网页一键下载客户端 `.zip`）* 将精简后的 Windows 便携版 `embyToLocalPlayer`（包含 `python_embed/`、`utils/`、`embyToLocalPlayer.py`、`embyToLocalPlayer_debug.bat`、`install_autostart.bat`）按 `embyToLocalPlayer/...` 目录前缀打包为 `client_bundle.zip`，放到 `plugins/EmbyToLocalPlayer_1.0.0.0/client_bundle.zip`。
   > 注意：务必以 `.zip` 形式存放而不要直接解压在插件目录下，否则 Jellyfin 的 `PluginManager` 会递归扫描子目录中的原生 Win32 DLL（如 `libcrypto-1_1.dll`）并因非 .NET 程序集报错禁用插件。
3. 重启 Jellyfin 容器/服务，并在浏览器中按 `Ctrl + F5` 强制刷新网页。

## 本机客户端配套补丁（`client_patches/`）

仓库内 `client_patches/` 目录附带了配合本插件使用的本地 Windows 后台增强文件：

- `sync_config.py`：放入本地 `utils/` 并由 `utils/http_server.py` 引入，用于处理 `POST /syncConfig/` 白名单热同步与配置持久化。
- `install_autostart.bat`：一键写入 Windows 启动目录 `embyToLocalPlayer.vbs`（`Wscript.Shell.Run` 异步后台启动）、立即拉起服务并检测 `127.0.0.1:58000` 连通性。
- **中文 Windows 主机名兼容提示**：若 Windows 计算机名为中文等非 ASCII 字符，请确保本地 `utils/emby_api_thin.py` 与 `utils/emby_api.py` 构造 `Device="..."` 请求头时对非 ASCII 主机名回退为纯 ASCII 名称（如 `WindowsPC`），避免 Python `http.client` 触发 `UnicodeEncodeError: 'latin-1'`。

## SMB 读取硬盘模式（可选）

如果希望局域网内由 PotPlayer 直接读取 NAS SMB 共享文件（大体积 4K 原盘快进零缓冲、外挂字幕连播更稳定），可在控制台「读取硬盘模式路径映射」中按行填写容器路径到 Windows 路径的映射，例如：

```text
/data/animates => \\192.168.x.x\media\animate
/data/movies => \\192.168.x.x\media\movies
/data/tvshows => Z:\tvshows
```

保存并热同步后，在网页顶栏「本地播放」弹窗中开启「读取硬盘模式 (SMB)」即可。
