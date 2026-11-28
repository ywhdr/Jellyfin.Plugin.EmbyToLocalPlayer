'use strict';
/*global ApiClient*/

(function () {
    'use strict';
    if (window.__ETLP_PLUGIN_LOADED__) return;
    window.__ETLP_PLUGIN_LOADED__ = true;

    const pluginCfg = Object.assign({
        localServerUrl: 'http://127.0.0.1:58000',
        autoDetectLocalServer: true,
        probeTimeoutMs: 300,
        showQuickToggle: true,
        enableResumeReorder: true,
        disableOpenFolder: false,
        disableForLiveTv: false,
    }, window.__ETLP_PLUGIN_CONFIG__ || {});

    const localServerBaseUrl = String(pluginCfg.localServerUrl || 'http://127.0.0.1:58000').replace(/\/+$/, '');
    const unsafeWindow = window;
    const GM_info = {
        script: { version: '2026.02.11-jfplugin' },
        scriptHandler: 'JellyfinPlugin',
        version: '1.0.0.0',
    };

    function GM_getValue(key, defaultValue = null) {
        try {
            const raw = localStorage.getItem('etlp_gm_' + key);
            if (raw === null) return defaultValue;
            return JSON.parse(raw);
        } catch (_e) {
            return defaultValue;
        }
    }

    function GM_setValue(key, value) {
        try {
            localStorage.setItem('etlp_gm_' + key, JSON.stringify(value));
        } catch (_e) {
            // pass
        }
    }

    function GM_deleteValue(key) {
        try {
            localStorage.removeItem('etlp_gm_' + key);
        } catch (_e) {
            // pass
        }
    }

    function GM_registerMenuCommand() {
        return 0;
    }

    function GM_unregisterMenuCommand() {
        // no-op in server-injected mode
    }

    let fistTime = true;
    let config = {
        logLevel: 2,
        disableOpenFolder: pluginCfg.disableOpenFolder ? true : undefined,
        crackFullPath: undefined,
        disableForLiveTv: pluginCfg.disableForLiveTv ? true : undefined,
        enableResumeReorder: pluginCfg.enableResumeReorder ? true : undefined,
        resumeHideSomeSeries: undefined,
    };

    let etlpStorageKeys = {
        webPlayerEnable: 'webPlayerEnable',
        mountDiskEnable: 'mountDiskEnable',
        crackFullPath: 'etlpCrackFullPath',
        resumeHide: 'etlpResumeHideSomeSeries',
        cacheResumeIds: 'etlpCacheResumeIds',
        hideSeriesIds: 'etlpResumeHideSeriesIds',
    };

    const originFetch = window.fetch.bind(window);

    let logger = {
        error: function (...args) {
            if (config.logLevel >= 1) {
                console.log('%cERROR', 'color: #fff; background: #d32f2f; font-weight: bold; padding: 2px 6px; border-radius: 3px;', ...args);
            }
        },
        info: function (...args) {
            if (config.logLevel >= 2) {
                console.log('%cINFO', 'color: #fff; background: #1976d2; font-weight: bold; padding: 2px 6px; border-radius: 3px;', ...args);
            }
        },
        debug: function (...args) {
            if (config.logLevel >= 3) {
                console.log('%cDEBUG', 'color: #333; background: #ffeb3b; font-weight: bold; padding: 2px 6px; border-radius: 3px;', ...args);
            }
        },
    };

    let lastProbeAlive = null;
    let lastProbeAt = 0;
    let probeInFlight = null;
    let onStatusChange = null;

    async function checkLocalServerAlive(force = false) {
        if (!pluginCfg.autoDetectLocalServer) {
            lastProbeAlive = true;
            return true;
        }
        const now = Date.now();
        if (!force && lastProbeAlive !== null && (now - lastProbeAt) < 5000) {
            return lastProbeAlive;
        }
        if (probeInFlight) {
            return probeInFlight;
        }

        const timeoutMs = Math.max(50, Number(pluginCfg.probeTimeoutMs) || 300);
        probeInFlight = (async () => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                await originFetch(`${localServerBaseUrl}/`, {
                    method: 'OPTIONS',
                    mode: 'cors',
                    cache: 'no-store',
                    signal: controller.signal,
                });
                lastProbeAlive = true;
            } catch (_err) {
                lastProbeAlive = false;
            } finally {
                clearTimeout(timer);
                lastProbeAt = Date.now();
                probeInFlight = null;
                if (typeof onStatusChange === 'function') onStatusChange();
            }
            return lastProbeAlive;
        })();

        return probeInFlight;
    }

    if (pluginCfg.autoDetectLocalServer) {
        checkLocalServerAlive(true);
    }

    function myBool(value) {
        if (Array.isArray(value) && value.length === 0) return false;
        if (value !== null && typeof value === 'object' && Object.keys(value).length === 0) return false;
        return Boolean(value);
    }

    async function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function isHidden(el) {
        return (el.offsetParent === null);
    }

    function getVisibleElement(elList) {
        if (!elList) return;
        if (Object.prototype.isPrototypeOf.call(NodeList.prototype, elList)) {
            for (let i = 0; i < elList.length; i++) {
                if (!isHidden(elList[i])) {
                    return elList[i];
                }
            }
        } else {
            return elList;
        }
    }

    function overwriteConfByStore() {
        function overwriteByKey(confKey) {
            let confLocal = localStorage.getItem(confKey);
            if (confLocal == null) return;
            if (confLocal == 'true') {
                GM_setValue(confKey, true);
            } else if (confLocal == 'false') {
                GM_setValue(confKey, false);
            }
            let confGM = GM_getValue(confKey, null);
            if (confGM !== null) {
                let _confKey = confKey.replace(/^etlp/, '');
                _confKey = _confKey.charAt(0).toLowerCase() + _confKey.slice(1);
                config[_confKey] = confGM;
            }
        }
        overwriteByKey(etlpStorageKeys.crackFullPath);
        overwriteByKey(etlpStorageKeys.resumeHide);
    }

    function playNotifiy(title = '正在播放', subtitle = '开始享受您的内容') {
        if (!document.getElementById('play-notification-style')) {
            const style = document.createElement('style');
            style.id = 'play-notification-style';
            style.textContent = `
                @keyframes slideIn { from { transform: translateX(400px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
                @keyframes slideOut { from { transform: translateX(0); opacity: 1; } to { transform: translateX(400px); opacity: 0; } }
                @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }
            `;
            document.head.appendChild(style);
        }

        const notification = document.createElement('div');
        notification.innerHTML = `
            <svg width="40" height="40" viewBox="0 0 24 24" style="animation: pulse 1.5s ease-in-out infinite; flex-shrink: 0;">
                <circle cx="12" cy="12" r="10" stroke="white" stroke-width="2" fill="none" opacity="0.3"/>
                <path d="M9 8L17 12L9 16V8Z" fill="white"/>
            </svg>
            <div>
                <div style="font-weight: 600; font-size: 16px;">${title}</div>
                <div style="font-size: 13px; opacity: 0.9;">${subtitle}</div>
            </div>
        `;

        notification.style.cssText = `
            position: fixed; bottom: 30px; right: 30px; z-index: 999999;
            background: linear-gradient(135deg, #0296beff 0%, #008a51ff 100%);
            border-radius: 12px; padding: 20px 25px; color: white;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
            display: flex; align-items: center; gap: 15px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            animation: slideIn 0.5s ease-out;
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.5s ease-in';
            setTimeout(() => notification.remove(), 500);
        }, 3000);
    }

    let menuRegistry = [];
    let registeredMenus = [];

    function switchLocalStorage(key, defaultValue = 'true', trueValue = 'true', falseValue = 'false') {
        if (key in localStorage) {
            let value = (localStorage.getItem(key) === trueValue) ? falseValue : trueValue;
            localStorage.setItem(key, value);
        } else {
            localStorage.setItem(key, defaultValue);
        }
        logger.info('switchLocalStorage', key, 'to', localStorage.getItem(key));
    }

    function registerAllMenus() {
        registeredMenus.forEach(id => GM_unregisterMenuCommand(id));
        registeredMenus = [];

        menuRegistry.forEach(item => {
            let id;
            if (item.type === 'switch') {
                let title = item.menuStart + item.switchNameMap[localStorage.getItem(item.storageKey)] + item.menuEnd;
                id = GM_registerMenuCommand(title, () => {
                    switchLocalStorage(item.storageKey);
                    registerAllMenus();
                });
            } else if (item.type === 'callback') {
                id = GM_registerMenuCommand(item.title, item.callback);
            }
            registeredMenus.push(id);
            item.menuId = id;
        });
    }

    function setModeSwitchMenu(storageKey, menuStart = '', menuEnd = '', defaultValue = '关闭', trueValue = '开启', falseValue = '关闭') {
        let switchNameMap = { 'true': trueValue, 'false': falseValue, null: defaultValue };
        menuRegistry.push({
            type: 'switch',
            storageKey,
            menuStart,
            menuEnd,
            switchNameMap
        });
        registerAllMenus();
    }

    function setCallbackMenu(title, callback) {
        menuRegistry.push({
            type: 'callback',
            title,
            callback
        });
        registerAllMenus();
    }

    function hideCurrentSeries() {
        const urlMatch = window.location.href.match(/id=(\d+)/);
        let hint = '请在需要隐藏的电视剧【条目根页面】操作';
        if (!urlMatch) {
            alert(hint);
            return;
        }
        const seriesId = urlMatch[1];
        if (!seriesId) {
            alert(hint);
            return;
        }
        let hideList = [];
        const stored = localStorage.getItem(etlpStorageKeys.hideSeriesIds);
        if (stored) {
            try {
                hideList = JSON.parse(stored);
            } catch (e) {
                logger.error('解析隐藏列表失败:', e);
                hideList = [];
            }
        }
        if (!hideList.includes(seriesId)) {
            hideList.push(seriesId);
            localStorage.setItem(etlpStorageKeys.hideSeriesIds, JSON.stringify(hideList));
            logger.info('已隐藏电视剧, SeriesId:', seriesId);
            alert(`已隐藏该电视剧，注意要电视剧条目主页面操作 SeriesId=${seriesId}`);
        } else {
            alert('该电视剧已在隐藏列表中');
        }
    }

    function resetHiddenSeries() {
        localStorage.removeItem(etlpStorageKeys.hideSeriesIds);
        logger.info('已重置隐藏设置');
        alert('已重置隐藏设置,刷新页面后生效');
    }

    function removeErrorWindows() {
        let okButtonList = document.querySelectorAll('button[data-id="ok"]');
        let state = false;
        for (let index = 0; index < okButtonList.length; index++) {
            const element = okButtonList[index];
            if (element.textContent.search(/.+/) != -1) {
                element.click();
                if (isHidden(element)) { continue; }
                state = true;
            }
        }

        let jellyfinSpinner = document.querySelector('div.docspinner');
        if (jellyfinSpinner) {
            jellyfinSpinner.remove();
            state = true;
        }

        let plexErrorSelector = '[class*="Modal-small"] [class*="ModalContent-modalContent"] [class*="PlayerErrorModal-modalHeader"]';
        if (document.querySelector(plexErrorSelector)) {
            let escEvent = new KeyboardEvent('keydown', {
                key: 'Escape',
                keyCode: 27,
                code: 'Escape',
                which: 27,
                bubbles: true,
            });
            document.dispatchEvent(escEvent);
            state = true;
        }

        return state;
    }

    async function removeErrorWindowsMultiTimes() {
        for (const times of Array(15).keys()) {
            await sleep(200);
            if (removeErrorWindows()) {
                logger.info(`remove error window used time: ${(times + 1) * 0.2}`);
                break;
            }
        }
    }

    function sendDataToLocalServer(data, path) {
        let url = `${localServerBaseUrl}/${path}/`;
        originFetch(url, {
            method: 'POST',
            mode: 'cors',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(data),
        })
            .then(resp => {
                if (!resp.ok) {
                    throw new Error(`HTTP ${resp.status}`);
                }
            })
            .catch(error => {
                lastProbeAlive = false;
                lastProbeAt = Date.now();
                if (typeof onStatusChange === 'function') onStatusChange();
                if (!pluginCfg.autoDetectLocalServer) {
                    alert(`${url}\n请求错误，本地服务未运行，请查看使用说明。\nhttps://github.com/kjtsune/embyToLocalPlayer`);
                }
                console.error('请求错误:', error);
            });
        logger.info(path, data);
    }

    let serverName = null;
    let episodesInfoCache = [];
    let episodesInfoRe = /\/Episodes\?IsVirtual|\/NextUp\?Series|\/Items\?ParentId=\w+&Filters=IsNotFolder&Recursive=true/;
    let playlistInfoCache = null;
    let resumeRawInfoCache = null;
    let resumePlaybackCache = {};
    let resumeItemDataCache = {};
    let allPlaybackCache = {};
    let allItemDataCache = {};
    let episodesWithPathCache = {};

    let metadataChangeRe = /\/MetadataEditor|\/Refresh\?/;
    let metadataMayChange = false;

    function cleanOptionalCache() {
        resumeRawInfoCache = null;
        resumePlaybackCache = {};
        resumeItemDataCache = {};
        allPlaybackCache = {};
        allItemDataCache = {};
        episodesInfoCache = [];
        episodesWithPathCache = {};
    }

    function throttle(fn, delay) {
        let lastTime = 0;
        return function (...args) {
            const now = Date.now();
            if (now - lastTime >= delay) {
                lastTime = now;
                fn.apply(this, args);
            }
        };
    }

    let addOpenFolderElement = throttle(_addOpenFolderElement, 100);

    async function _addOpenFolderElement(itemId) {
        if (config.disableOpenFolder) return;
        let mediaSources = null;
        for (const _ of Array(5).keys()) {
            await sleep(500);
            mediaSources = getVisibleElement(document.querySelectorAll('div.mediaSources'));
            if (mediaSources) break;
        }
        if (!mediaSources) return;
        let pathDiv = mediaSources.querySelector('div[class^="sectionTitle sectionTitle-cards"] > div');
        if (!pathDiv || pathDiv.className == 'mediaInfoItems' || pathDiv.id == 'addFileNameElement') return;
        let full_path = pathDiv.textContent;
        if (!full_path.match(/[\\/:]/)) return;
        if (full_path.match(/\d{1,3}\.?\d{0,2} (MB|GB)/)) return;

        let itemData = (itemId in allItemDataCache) ? allItemDataCache[itemId] : null;
        let strmFile = (full_path.startsWith('http')) ? itemData?.Path : null;

        let openButtonHtml = `<a id="openFolderButton" is="emby-linkbutton" class="raised item-tag-button 
        nobackdropfilter emby-button" ><i class="md-icon button-icon button-icon-left">link</i>Open Folder</a>`;
        pathDiv.insertAdjacentHTML('beforebegin', openButtonHtml);
        let btn = mediaSources.querySelector('a#openFolderButton');
        if (strmFile) {
            pathDiv.innerHTML = pathDiv.innerHTML + '<br>' + strmFile;
            full_path = strmFile;
        }
        btn.addEventListener('click', () => {
            logger.info(full_path);
            sendDataToLocalServer({ full_path: full_path }, 'openFolder');
        });
    }

    async function addFileNameElement(resp) {
        let mediaSources = null;
        for (const _ of Array(5).keys()) {
            await sleep(500);
            mediaSources = getVisibleElement(document.querySelectorAll('div.mediaSources'));
            if (mediaSources) break;
        }
        if (!mediaSources) return;
        let pathDivs = mediaSources.querySelectorAll('div[class^="sectionTitle sectionTitle-cards"] > div');
        if (!pathDivs) return;
        pathDivs = Array.from(pathDivs);
        let _pathDiv = pathDivs[0];
        if (!_pathDiv || _pathDiv.id == 'addFileNameElement') return;
        let isAdmin = !/\d{4}\/\d+\/\d+/.test(_pathDiv.textContent);
        let isStrm = _pathDiv.textContent.startsWith('http');
        if (isAdmin) {
            if (!isStrm) { return; }
            pathDivs = pathDivs.filter((_, index) => index % 2 === 0);
        }

        let sources = await resp.clone().json();
        sources = sources.MediaSources;
        for (let index = 0; index < pathDivs.length; index++) {
            const pathDiv = pathDivs[index];
            let fileName = sources[index].Name;
            let filePath = sources[index].Path;
            let strmFile = filePath.startsWith('http');
            if (!strmFile) {
                fileName = filePath.split('\\').pop().split('/').pop();
                fileName = (config.crackFullPath && !isAdmin) ? filePath : fileName;
            }
            let fileDiv = `<div id="addFileNameElement">${fileName}</div> `;
            if (strmFile && (!isAdmin && config.crackFullPath)) {
                fileDiv = `<div id="addFileNameElement">${fileName}<br>${filePath}</div> `;
            }
            pathDiv.insertAdjacentHTML('beforebegin', fileDiv);
        }
    }

    function makeItemIdCorrect(itemId) {
        if (serverName !== 'emby') { return itemId; }
        if (!resumeRawInfoCache || !episodesInfoCache) { return itemId; }
        let resumeIds = resumeRawInfoCache.map(item => item.Id);
        if (resumeIds.includes(itemId)) { return itemId; }
        let pageId = window.location.href.match(/\/item\?id=(\d+)/)?.[1];
        if (resumeIds.includes(pageId) && itemId == episodesInfoCache[0].Id) {
            return pageId;
        } else if (window.location.href.match(/serverId=/)) {
            return itemId;
        }
        let correctSeaId = episodesInfoCache.find(item => item.Id == itemId)?.SeasonId;
        let correctItemId = resumeRawInfoCache.find(item => item.SeasonId == correctSeaId)?.Id;
        if (correctSeaId && correctItemId) {
            logger.info(`makeItemIdCorrect, old=${itemId}, new=${correctItemId}`);
            return correctItemId;
        }
        return itemId;
    }

    async function embyToLocalPlayer(playbackUrl, request, playbackData, extraData) {
        let data = {
            ApiClient: ApiClient,
            playbackData: playbackData,
            playbackUrl: playbackUrl,
            request: request,
            mountDiskEnable: localStorage.getItem(etlpStorageKeys.mountDiskEnable),
            extraData: extraData,
            fistTime: fistTime,
        };
        sendDataToLocalServer(data, 'embyToLocalPlayer');
        removeErrorWindowsMultiTimes();
        fistTime = false;
    }

    async function apiClientGetWithCache(itemId, cacheList, funName) {
        if (!itemId) {
            logger.info(`Skip ${funName} ${itemId}`);
        }
        for (const cache of cacheList) {
            if (itemId in cache) {
                logger.info(`HIT ${funName} itemId=${itemId}`);
                return cache[itemId];
            }
        }
        logger.info(`MISS ${funName} itemId=${itemId}`);
        let resInfo;
        switch (funName) {
            case 'getPlaybackInfo':
                resInfo = await ApiClient.getPlaybackInfo(itemId);
                break;
            case 'getItem':
                resInfo = await ApiClient.getItem(ApiClient._serverInfo.UserId, itemId);
                break;
            case 'getEpisodes':
                {
                    let seasonId = itemId;
                    let options = {
                        'Fields': 'MediaSources,Path,ProviderIds',
                        'SeasonId': seasonId,
                    };
                    resInfo = await ApiClient.getEpisodes(seasonId, options);
                    break;
                }
            default:
                break;
        }
        for (const cache of cacheList) {
            if (funName == 'getPlaybackInfo') {
                let runtime = resInfo?.MediaSources?.[0]?.RunTimeTicks;
                if (!runtime)
                    break;
            }
            cache[itemId] = resInfo;
        }
        return resInfo;
    }

    async function getPlaybackWithCace(itemId) {
        return apiClientGetWithCache(itemId, [resumePlaybackCache, allPlaybackCache], 'getPlaybackInfo');
    }

    async function getItemInfoWithCace(itemId) {
        return apiClientGetWithCache(itemId, [resumeItemDataCache, allItemDataCache], 'getItem');
    }

    async function getEpisodesWithCace(seasonId) {
        return apiClientGetWithCache(seasonId, [episodesWithPathCache], 'getEpisodes');
    }

    async function dealWithPlaybackInfo(raw_url, url, options) {
        console.time('dealWithPlaybackInfo');
        let rawId = url.match(/\/Items\/(\w+)\/PlaybackInfo/)[1];
        episodesInfoCache = episodesInfoCache[0] ? episodesInfoCache[1].clone() : null;
        let itemId = rawId;
        let [playbackData, mainEpInfo, episodesInfoData] = await Promise.all([
            getPlaybackWithCace(itemId),
            getItemInfoWithCace(itemId),
            episodesInfoCache?.json(),
        ]);
        console.timeEnd('dealWithPlaybackInfo');
        episodesInfoData = (episodesInfoData && episodesInfoData.Items) ? episodesInfoData.Items : null;
        episodesInfoCache = episodesInfoData;
        let correctId = makeItemIdCorrect(itemId);
        url = url.replace(`/${rawId}/`, `/${correctId}/`);
        if (itemId != correctId) {
            itemId = correctId;
            [playbackData, mainEpInfo] = await Promise.all([
                getPlaybackWithCace(itemId),
                getItemInfoWithCace(itemId),
            ]);
            let startPos = mainEpInfo.UserData.PlaybackPositionTicks;
            url = url.replace('StartTimeTicks=0', `StartTimeTicks=${startPos}`);
        }
        let playlistData = (playlistInfoCache && playlistInfoCache.Items) ? playlistInfoCache.Items : null;
        episodesInfoCache = [];
        let extraData = {
            mainEpInfo: mainEpInfo,
            episodesInfo: episodesInfoData,
            playlistInfo: playlistData,
            gmInfo: GM_info,
            userAgent: navigator.userAgent,
        };
        playlistInfoCache = null;
        logger.info(extraData);
        if (mainEpInfo?.Type == 'Trailer') {
            alert('etlp: Does not support Trailers plugin. Please disable it.');
            return false;
        }
        if (config.disableForLiveTv && mainEpInfo?.Type == 'TvChannel') { return 'disableForLiveTv'; }
        let notBackdrop = Boolean(playbackData.MediaSources[0].Path.search(/\Wbackdrop/i) == -1);
        if (notBackdrop) {
            let _req = options ? options : raw_url;
            playNotifiy();
            embyToLocalPlayer(url, _req, playbackData, extraData);
            return true;
        }
        return false;
    }

    async function deailWithItemInfo(item) {
        let itemId = item.Id;
        let seasonId = item.SeasonId;

        let [mainEpInfo, playbackData, episodesInfoData] = await Promise.all([
            getItemInfoWithCace(itemId),
            getPlaybackWithCace(itemId),
            (seasonId) ? getEpisodesWithCace(seasonId) : null,
        ]);

        let positonTicks = item.UserData.PlaybackPositionTicks;
        let userId = ApiClient._serverInfo.UserId;
        let deviceId = ApiClient._deviceId;
        let accessToken = ApiClient._userAuthInfo?.AccessToken || ApiClient._serverInfo?.AccessToken;
        if (!accessToken) {
            playNotifiy('Not accessToken');
        }
        let urlParams = {
            'X-Emby-Device-Id': deviceId,
            'StartTimeTicks': positonTicks,
            'X-Emby-Token': accessToken,
            'UserId': userId,
            'IsPlayback': true
        };
        let baseUrl = `${window.location.origin}/emby/Items/${itemId}/PlaybackInfo`;
        let searchParams = new URLSearchParams(urlParams);
        let playbackUrl = `${baseUrl}?${searchParams.toString()}`;
        let episodesInfo = episodesInfoData?.Items || [];
        let extraData = {
            mainEpInfo: mainEpInfo,
            episodesInfo: episodesInfo,
            playlistInfo: [],
            gmInfo: GM_info,
            userAgent: navigator.userAgent,
        };
        embyToLocalPlayer(playbackUrl, {}, playbackData, extraData);
    }

    document.addEventListener('click', e => {
        if (localStorage.getItem(etlpStorageKeys.webPlayerEnable) == 'true') { return; }
        if (pluginCfg.autoDetectLocalServer && lastProbeAlive === false) { return; }
        const cardPlayBtn = e.target.closest('button.cardOverlayFab-primary[data-action="play"]');
        const playButton = cardPlayBtn;

        if (!playButton) {
            return;
        }
        const container = e.target.closest('div[is="emby-itemscontainer"]');
        if (!container || (!container._itemSource && !container.items)) {
            logger.info('🎬 Play button clicked, but not within a recognized item list container.');
            return;
        }
        const parentCard = e.target.closest('.virtualScrollItem.card, .backdropCard[data-index]');
        if (!parentCard) {
            return;
        }

        const index = parentCard._dataItemIndex ?? parentCard.dataset.index;
        const itemList = container._itemSource || container.items;
        const item = itemList[index];
        const action = playButton.dataset.action || playButton.dataset.mode;
        let itemType = item.Type;
        if (!['Movie', 'Episode'].includes(itemType)) {
            logger.info('🎬 Play button clicked, but not within legal itemType.');
            return;
        }
        logger.info(`🎬 Action '${action}' triggered for item at index ${index}:`, item);
        e.preventDefault();
        e.stopImmediatePropagation();
        deailWithItemInfo(item);
        let title = item.SeriesName || item.Name;
        let subTitle = item.SeriesName && item.Name || item.ProductionYear;
        playNotifiy(title, subTitle);
    }, true);

    async function cacheResumeItemInfo() {
        let inInit = !myBool(resumeRawInfoCache);
        let resumeIds;
        let storageKey = etlpStorageKeys.cacheResumeIds;
        if (inInit) {
            resumeIds = localStorage.getItem(storageKey);
            if (resumeIds) {
                resumeIds = JSON.parse(resumeIds);
            } else {
                return;
            }
        } else {
            resumeIds = resumeRawInfoCache.slice(0, 5).map(item => item.Id);
            let seasonIds = resumeRawInfoCache.slice(0, 5).map(item => item.SeasonId);
            await Promise.all(seasonIds.filter(Boolean).map(sid => getEpisodesWithCace(sid)));
            localStorage.setItem(storageKey, JSON.stringify(resumeIds));
        }

        for (let [globalCache, getFun] of [[resumePlaybackCache, getPlaybackWithCace], [resumeItemDataCache, getItemInfoWithCace]]) {
            let cacheDataAcc = {};
            if (myBool(globalCache)) {
                cacheDataAcc = globalCache;
                resumeIds = resumeIds.filter(id => !(id in globalCache));
                if (resumeIds.length == 0) { return; }
            }
            let itemInfoList = await Promise.all(
                resumeIds.map(id => getFun(id))
            );
            globalCache = itemInfoList.reduce((acc, result, index) => {
                acc[resumeIds[index]] = result;
                return acc;
            }, cacheDataAcc);
        }
    }

    async function cloneAndCacheFetch(resp, key, cache) {
        try {
            const data = await resp.clone().json();
            cache[key] = data;
            return data;
        } catch (_error) {
            // pass
        }
    }

    let itemInfoRe = /\/Items\/(\w+)\?/;

    unsafeWindow.fetch = async (input, options) => {
        let isStrInput = typeof input === 'string';
        let urlStr = isStrInput ? input : input.url;

        if (serverName === null) {
            serverName = typeof ApiClient === 'undefined' ? null : ApiClient._appName.split(' ')[0].toLowerCase();
        } else {
            const localEnabled = localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true';
            const serverAvailable = !pluginCfg.autoDetectLocalServer || lastProbeAlive === true;
            if (typeof ApiClient != 'undefined' && ApiClient._deviceName != 'embyToLocalPlayer' && localEnabled && serverAvailable) {
                ApiClient._deviceName = 'embyToLocalPlayer';
                cacheResumeItemInfo();
            }
        }
        if (metadataMayChange && urlStr.includes('Items')) {
            if (urlStr.includes('reqformat') && !urlStr.includes('fields')) {
                cleanOptionalCache();
                metadataMayChange = false;
                logger.info('cleanOptionalCache by metadataMayChange');
            }
        }
        if (urlStr.includes('Items?') && /Limit=(300|1000|5\d\d\d)/.test(urlStr)) {
            let _resp = await originFetch(input, options);
            if (serverName == 'emby') {
                await ApiClient._userViewsPromise?.then(result => {
                    let viewsItems = result.Items;
                    let viewsIds = [];
                    viewsItems.forEach(item => {
                        viewsIds.push(item.Id);
                    });
                    let viewsRegex = viewsIds.join('|');
                    viewsRegex = `ParentId=(${viewsRegex})`;
                    if (!RegExp(viewsRegex).test(urlStr)) {
                        episodesInfoCache = ['Items', _resp.clone()];
                        logger.info('episodesInfoCache', episodesInfoCache);
                        logger.info('viewsRegex', viewsRegex);
                        return _resp;
                    }
                }).catch(error => {
                    console.error('Error occurred: ', error);
                });
            }

            playlistInfoCache = null;
            let _resd = await _resp.clone().json();
            if (!_resd.Items[0]) {
                logger.error('playlist is empty, skip');
                return _resp;
            }
            if (['Movie', 'MusicVideo', 'Episode'].includes(_resd.Items[0].Type)) {
                playlistInfoCache = _resd;
                logger.info('playlistInfoCache', playlistInfoCache);
            }
            return _resp;
        }
        let _epMatch = urlStr.match(episodesInfoRe);
        if (_epMatch) {
            _epMatch = _epMatch[0].split(['?'])[0].substring(1);
            let _resp = await originFetch(input, options);
            episodesInfoCache = [_epMatch, _resp.clone()];
            logger.info('episodesInfoCache', episodesInfoCache);
            return _resp;
        }

        if (urlStr.includes('Items/Resume') && urlStr.includes('MediaTypes=Video')) {
            let reqUrl = urlStr;

            if (config.enableResumeReorder) {
                reqUrl = urlStr.replace(/Fields=([^&]*)/, 'Fields=$1,DateCreated');
            }

            let fetchInput = isStrInput ? reqUrl : new Request(reqUrl, input);

            let _resp = await originFetch(fetchInput, options);
            let _resd = await _resp.clone().json();

            if (config.resumeHideSomeSeries && _resd.Items && _resd.Items.length > 0) {
                const hideListStr = localStorage.getItem(etlpStorageKeys.hideSeriesIds);
                if (hideListStr) {
                    try {
                        const hideList = JSON.parse(hideListStr);
                        const originalLength = _resd.Items.length;
                        _resd.Items = _resd.Items.filter(item => {
                            if (!item.SeriesId) return true;
                            return !hideList.includes(item.SeriesId);
                        });
                        const hiddenCount = originalLength - _resd.Items.length;
                        if (hiddenCount > 0) {
                            logger.info(`已隐藏 ${hiddenCount} 个电视剧条目`);
                        }
                    } catch (e) {
                        logger.error('解析隐藏列表失败:', e);
                    }
                }
            }

            if (config.enableResumeReorder && _resd.Items && _resd.Items.length > 2) {
                const now = new Date();
                const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
                const firstTwo = _resd.Items.slice(0, 2);
                const rest = _resd.Items.slice(2);
                const recentItems = [];
                const olderItems = [];
                rest.forEach(item => {
                    const dateCreated = new Date(item.DateCreated);
                    if (dateCreated >= threeDaysAgo) {
                        recentItems.push(item);
                    } else {
                        olderItems.push(item);
                    }
                });
                _resd.Items = [...firstTwo, ...recentItems, ...olderItems];
                logger.info(`重排序完成: 前2位保持, ${recentItems.length}个近3天项目前移, ${olderItems.length}个旧项目后移`);
            }

            const modifiedBody = JSON.stringify(_resd);
            const modifiedResponse = new Response(modifiedBody, {
                status: _resp.status,
                statusText: _resp.statusText,
                headers: _resp.headers
            });

            resumeRawInfoCache = _resd.Items;
            cacheResumeItemInfo();
            logger.info('resumeRawInfoCache', resumeRawInfoCache);

            return modifiedResponse;
        }
        if (urlStr.match(itemInfoRe)) {
            let itemId = urlStr.match(itemInfoRe)[1];
            let resp = await originFetch(input, options);
            logger.info(`CACHE allItemDataCache itemId=${itemId}`);
            cloneAndCacheFetch(resp, itemId, allItemDataCache);
            return resp;
        }
        try {
            if (urlStr.indexOf('/PlaybackInfo?UserId') != -1) {
                if (urlStr.indexOf('IsPlayback=true') != -1 && localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true') {
                    const alive = pluginCfg.autoDetectLocalServer ? await checkLocalServerAlive() : true;
                    if (alive) {
                        let dealRes = await dealWithPlaybackInfo(input, urlStr, options);
                        if (dealRes && dealRes != 'disableForLiveTv') { return; }
                    } else {
                        logger.info('本地服务离线，自动回退网页播放器');
                    }
                } else {
                    let itemId = urlStr.match(/\/Items\/(\w+)\/PlaybackInfo/)[1];
                    let resp = await originFetch(input, options);
                    addFileNameElement(resp.clone());
                    addOpenFolderElement(itemId);
                    logger.info(`CACHE allPlaybackCache itemId=${itemId}`);
                    cloneAndCacheFetch(resp.clone(), itemId, allPlaybackCache);
                    return resp;
                }
            } else if (urlStr.indexOf('/Playing/Stopped') != -1 &&
                localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true' &&
                (!pluginCfg.autoDetectLocalServer || lastProbeAlive === true)) {
                return;
            }
        } catch (error) {
            logger.error(error, input, urlStr);
            removeErrorWindowsMultiTimes();
            return;
        }

        if (urlStr.match(metadataChangeRe)) {
            if (urlStr.includes('MetadataEditor')) {
                metadataMayChange = true;
            } else {
                cleanOptionalCache();
                logger.info('cleanOptionalCache by Refresh');
            }
        }
        return originFetch(input, options);
    };

    function initXMLHttpRequest() {
        const originOpen = XMLHttpRequest.prototype.open;
        const originSend = XMLHttpRequest.prototype.send;
        const originSetHeader = XMLHttpRequest.prototype.setRequestHeader;

        XMLHttpRequest.prototype.setRequestHeader = function (header, value) {
            this._headers[header] = value;
            return originSetHeader.apply(this, arguments);
        };

        XMLHttpRequest.prototype.open = function (method, url) {
            this._method = method;
            this._url = url;
            this._headers = {};

            if (serverName === null && this._url.indexOf('X-Plex-Product') != -1) { serverName = 'plex'; }
            let catchPlex = (serverName == 'plex' && this._url.indexOf('playQueues?type=video') != -1);
            if (catchPlex && localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true' &&
                (!pluginCfg.autoDetectLocalServer || lastProbeAlive !== false)) {
                originFetch(this._url, {
                    method: this._method,
                    headers: {
                        'Accept': 'application/json',
                    }
                })
                    .then(response => response.json())
                    .then((res) => {
                        let extraData = {
                            gmInfo: GM_info,
                            userAgent: navigator.userAgent,
                        };
                        let data = {
                            playbackData: res,
                            playbackUrl: this._url,
                            mountDiskEnable: localStorage.getItem(etlpStorageKeys.mountDiskEnable),
                            extraData: extraData,
                        };
                        sendDataToLocalServer(data, 'plexToLocalPlayer');
                        removeErrorWindowsMultiTimes();
                    });
                return;
            }
            return originOpen.apply(this, arguments);
        };

        XMLHttpRequest.prototype.send = function (body) {
            let catchJellyfin = (this._method === 'POST' && this._url.endsWith('PlaybackInfo'));
            if (catchJellyfin && localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true') {
                const xhr = this;
                const savedArgs = arguments;
                const rawUrl = this._url;
                const reqHeaders = this._headers;

                const runLocalPlayback = () => {
                    let pbUrl = rawUrl;
                    let parsedBody = {};
                    try {
                        parsedBody = JSON.parse(body || '{}');
                    } catch (_e) {
                        parsedBody = {};
                    }
                    let _body = {};
                    ['MediaSourceId', 'StartTimeTicks', 'UserId', 'SubtitleStreamIndex', 'AudioStreamIndex'].forEach(key => {
                        if (parsedBody[key] != undefined) {
                            _body[key] = parsedBody[key];
                        }
                    });
                    let query = new URLSearchParams(_body).toString();
                    pbUrl = `${pbUrl}?${query}`;
                    let options = {
                        headers: reqHeaders,
                    };
                    dealWithPlaybackInfo(pbUrl, pbUrl, options);
                };

                if (pluginCfg.autoDetectLocalServer) {
                    checkLocalServerAlive().then(alive => {
                        if (alive) {
                            runLocalPlayback();
                        } else {
                            logger.info('本地服务离线，自动回退网页播放器');
                            originSend.apply(xhr, savedArgs);
                        }
                    });
                    return;
                }

                runLocalPlayback();
                return;
            }
            return originSend.apply(this, arguments);
        };
    }

    initXMLHttpRequest();

    setModeSwitchMenu(etlpStorageKeys.webPlayerEnable, '脚本在当前服务器 已', '', '可用', '禁用', '可用');
    setModeSwitchMenu(etlpStorageKeys.mountDiskEnable, '读取硬盘模式已经 ');

    overwriteConfByStore();

    function initQuickToggleWidget() {
        if (!pluginCfg.showQuickToggle) return;

        let popover = null;

        function ensureStyles() {
            if (document.getElementById('etlp-quick-style')) return;
            const style = document.createElement('style');
            style.id = 'etlp-quick-style';
            style.textContent = `
                #etlp-quick-toggle-btn {
                    display: inline-flex; align-items: center; gap: 5px;
                    padding: 4px 10px; margin-right: 6px; border-radius: 14px;
                    border: 1px solid rgba(255,255,255,0.2);
                    background: rgba(255,255,255,0.08); color: #fff;
                    font-size: 12px; cursor: pointer; vertical-align: middle;
                    transition: background 0.15s ease;
                }
                #etlp-quick-toggle-btn:hover { background: rgba(255,255,255,0.18); }
                #etlp-quick-toggle-btn .etlp-dot {
                    width: 8px; height: 8px; border-radius: 50%; display: inline-block;
                    background: #888;
                }
                #etlp-quick-toggle-btn .etlp-dot.online { background: #4caf50; }
                #etlp-quick-toggle-btn .etlp-dot.paused { background: #ff9800; }
                #etlp-quick-toggle-btn .etlp-dot.offline { background: #9e9e9e; }
                #etlp-quick-popover {
                    position: fixed; top: 58px; right: 18px; z-index: 999999;
                    width: 270px; padding: 14px; border-radius: 10px;
                    background: #1f2229; color: #eaecef;
                    border: 1px solid rgba(255,255,255,0.12);
                    box-shadow: 0 10px 28px rgba(0,0,0,0.45);
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    font-size: 13px; display: none;
                }
                #etlp-quick-popover .etlp-row {
                    display: flex; align-items: center; justify-content: space-between;
                    margin-top: 10px; gap: 8px;
                }
                #etlp-quick-popover button.etlp-pill {
                    border: none; border-radius: 6px; padding: 4px 10px;
                    cursor: pointer; font-size: 12px; color: #fff; background: #3b4252;
                }
                #etlp-quick-popover button.etlp-pill.on { background: #00a4dc; }
            `;
            document.head.appendChild(style);
        }

        function updateStatusDot() {
            const btn = document.getElementById('etlp-quick-toggle-btn');
            const dot = btn?.querySelector('.etlp-dot');
            if (!dot) return;
            const localEnabled = localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true';
            dot.classList.remove('online', 'paused', 'offline');
            if (lastProbeAlive === true && localEnabled) {
                dot.classList.add('online');
                btn.title = '本地播放：在线且已启用';
            } else if (lastProbeAlive === true && !localEnabled) {
                dot.classList.add('paused');
                btn.title = '本地播放：本地服务在线，但当前浏览器已手动禁用（将使用网页播放）';
            } else if (lastProbeAlive === false) {
                dot.classList.add('offline');
                btn.title = '本地播放：本地服务离线（自动回退网页播放）';
            } else {
                btn.title = '本地播放：正在探测本地服务...';
            }
        }

        function renderPopoverContent() {
            if (!popover) return;
            const localEnabled = localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true';
            const mountDisk = localStorage.getItem(etlpStorageKeys.mountDiskEnable) == 'true';
            let statusText = '探测中...';
            if (lastProbeAlive === true && localEnabled) {
                statusText = '在线 (PotPlayer 就绪)';
            } else if (lastProbeAlive === true && !localEnabled) {
                statusText = '在线 (已手动禁用，当前走网页播放)';
            } else if (lastProbeAlive === false) {
                statusText = '离线 (自动回退网页播放)';
            }

            popover.innerHTML = `
                <div style="font-weight:600;display:flex;justify-content:space-between;align-items:center;">
                    <span>EmbyToLocalPlayer</span>
                    <button type="button" class="etlp-pill" id="etlp-reprobe-btn">刷新检测</button>
                </div>
                <div style="margin-top:6px;font-size:12px;color:#aeb5c0;">本地服务: ${statusText}</div>
                <div class="etlp-row">
                    <span>本机启用本地播放</span>
                    <button type="button" class="etlp-pill ${localEnabled ? 'on' : ''}" id="etlp-toggle-local">
                        ${localEnabled ? '已开启' : '已禁用'}
                    </button>
                </div>
                <div class="etlp-row">
                    <span>读取硬盘模式 (SMB)</span>
                    <button type="button" class="etlp-pill ${mountDisk ? 'on' : ''}" id="etlp-toggle-disk">
                        ${mountDisk ? '已开启' : '已关闭'}
                    </button>
                </div>
                ${lastProbeAlive === false ? `
                <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);">
                    <a href="../EmbyToLocalPlayer/download-client" download="embyToLocalPlayer-win-configured.zip"
                       style="display:block;text-align:center;padding:6px 10px;border-radius:6px;background:#00a4dc;color:#fff;text-decoration:none;font-size:12px;">
                        下载 Windows 预配置客户端 (.zip)
                    </a>
                </div>` : ''}
            `;

            popover.querySelector('#etlp-reprobe-btn').addEventListener('click', async () => {
                await checkLocalServerAlive(true);
                updateStatusDot();
                renderPopoverContent();
            });
            popover.querySelector('#etlp-toggle-local').addEventListener('click', () => {
                const currentlyEnabled = localStorage.getItem(etlpStorageKeys.webPlayerEnable) != 'true';
                localStorage.setItem(etlpStorageKeys.webPlayerEnable, currentlyEnabled ? 'true' : 'false');
                updateStatusDot();
                renderPopoverContent();
            });
            popover.querySelector('#etlp-toggle-disk').addEventListener('click', () => {
                const currentlyDisk = localStorage.getItem(etlpStorageKeys.mountDiskEnable) == 'true';
                localStorage.setItem(etlpStorageKeys.mountDiskEnable, currentlyDisk ? 'false' : 'true');
                renderPopoverContent();
            });
        }

        onStatusChange = () => {
            updateStatusDot();
            if (popover && popover.style.display === 'block') {
                renderPopoverContent();
            }
        };

        function attachHeaderButton() {
            if (!document.body) return;
            ensureStyles();

            if (!popover) {
                popover = document.createElement('div');
                popover.id = 'etlp-quick-popover';
                document.body.appendChild(popover);
                document.addEventListener('click', (ev) => {
                    if (!popover || popover.style.display === 'none') return;
                    if (ev.target.closest('#etlp-quick-popover') || ev.target.closest('#etlp-quick-toggle-btn')) return;
                    popover.style.display = 'none';
                });
            }

            const headerRight = document.querySelector('.skinHeader .headerRight');
            if (!headerRight || document.getElementById('etlp-quick-toggle-btn')) {
                updateStatusDot();
                return;
            }

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'etlp-quick-toggle-btn';
            btn.title = 'EmbyToLocalPlayer 本地播放器设置';
            btn.innerHTML = '<span class="etlp-dot"></span><span>本地播放</span>';
            btn.addEventListener('click', async () => {
                const opening = popover.style.display === 'none' || !popover.style.display;
                if (opening) {
                    popover.style.display = 'block';
                    renderPopoverContent();
                    await checkLocalServerAlive(true);
                    updateStatusDot();
                    renderPopoverContent();
                } else {
                    popover.style.display = 'none';
                }
            });
            headerRight.prepend(btn);
            updateStatusDot();
        }

        function startObserver() {
            attachHeaderButton();
            const observer = new MutationObserver(() => attachHeaderButton());
            observer.observe(document.documentElement, { childList: true, subtree: true });
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startObserver);
        } else {
            startObserver();
        }
    }

    initQuickToggleWidget();
})();
