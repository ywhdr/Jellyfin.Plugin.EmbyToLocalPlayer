using Jellyfin.Plugin.EmbyToLocalPlayer.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.EmbyToLocalPlayer;

/// <summary>
/// Jellyfin plugin entry point that injects the Tampermonkey-free embyToLocalPlayer web client script.
/// </summary>
public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    /// <summary>
    /// Initializes a new instance of the <see cref="Plugin"/> class.
    /// </summary>
    /// <param name="applicationPaths">Application paths.</param>
    /// <param name="xmlSerializer">XML serializer.</param>
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
        Instance = this;
    }

    /// <summary>
    /// Gets the current plugin instance.
    /// </summary>
    public static Plugin? Instance { get; private set; }

    /// <inheritdoc />
    public override string Name => "EmbyToLocalPlayer";

    /// <inheritdoc />
    public override Guid Id => Guid.Parse("a7c4e182-9d3b-4f6a-8e21-3c5d7b9f4e10");

    /// <inheritdoc />
    public override string Description => "Injects embyToLocalPlayer client script into Jellyfin Web UI without requiring Tampermonkey.";

    /// <inheritdoc />
    public IEnumerable<PluginPageInfo> GetPages()
    {
        return
        [
            new PluginPageInfo
            {
                Name = Name,
                EmbeddedResourcePath = $"{GetType().Namespace}.Configuration.configPage.html"
            }
        ];
    }
}
