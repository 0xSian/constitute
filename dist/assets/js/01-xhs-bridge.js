/* ============================================================================
 * 01-xhs-bridge.js — 小红书小工具容器平台能力封装（依据 2026-11-25 在线文档契约）
 * 严格兼容 ES2017 / Chrome 61；所有端能力按版本与方法存在性逐级探测，不回退禁用 Web API。
 * ============================================================================ */
(function (global) {
  'use strict';

  global.Constitute = global.Constitute || {};

  var cachedBuildVersion = undefined;
  var cachedLaunchOptions = null;
  var activeGyroCallback = null;
  var gyroRunning = false;

  function getMiniTool() {
    var xhs = global.xhs;
    return (xhs && xhs.miniTool) ? xhs.miniTool : null;
  }

  function readBuildVersionFromOptions(opts) {
    var env = opts && opts.miniToolEnv;
    var val = env && env.buildVersion;
    if (typeof val !== 'number' && typeof val !== 'string') {
      return null;
    }
    var str = String(val);
    if (!/^[1-9]\d{6,}$/.test(str)) {
      return null;
    }
    var num = Number(str);
    return Number.isSafeInteger(num) ? num : null;
  }

  async function getLaunchOptionsSafe() {
    if (cachedLaunchOptions) {
      return cachedLaunchOptions;
    }
    var xhs = global.xhs;
    if (xhs && xhs.launchOptions) {
      cachedLaunchOptions = xhs.launchOptions;
      return cachedLaunchOptions;
    }
    var mt = getMiniTool();
    if (!mt || typeof mt.getLaunchOptions !== 'function') {
      return null;
    }
    try {
      var opts = await mt.getLaunchOptions();
      if (opts) {
        cachedLaunchOptions = opts;
      }
      return opts || null;
    } catch (e) {
      return null;
    }
  }

  async function getBuildVersion() {
    if (cachedBuildVersion !== undefined) {
      return cachedBuildVersion;
    }
    var xhs = global.xhs;
    var syncVer = readBuildVersionFromOptions(xhs && xhs.launchOptions);
    if (syncVer !== null) {
      cachedBuildVersion = syncVer;
      return syncVer;
    }
    var opts = await getLaunchOptionsSafe();
    var asyncVer = readBuildVersionFromOptions(opts);
    cachedBuildVersion = asyncVer;
    return asyncVer;
  }

  function getClientVersion(buildVersion) {
    if (typeof buildVersion !== 'number' || !Number.isSafeInteger(buildVersion) || buildVersion <= 0) {
      return null;
    }
    return Math.floor(buildVersion / 1000);
  }

  function isClientVersionAtLeast(buildVersion, minClientVersion) {
    var cv = getClientVersion(buildVersion);
    return cv !== null && cv >= minClientVersion;
  }

  async function getCapableMiniTool(minClientVersion, methodNames) {
    var mt = getMiniTool();
    if (!mt) {
      return null;
    }
    if (typeof minClientVersion === 'number' && minClientVersion > 0) {
      var bv = await getBuildVersion();
      if (!isClientVersionAtLeast(bv, minClientVersion)) {
        return null;
      }
    }
    for (var i = 0; i < methodNames.length; i += 1) {
      if (typeof mt[methodNames[i]] !== 'function') {
        return null;
      }
    }
    return mt;
  }

  function isInXhsContainer() {
    return !!getMiniTool();
  }

  /**
   * 读取从评论区点击小工具回流携带的 miniToolSnapshotInfo（若存在）
   */
  async function getIncomingSnapshot() {
    var opts = await getLaunchOptionsSafe();
    if (!opts) {
      return null;
    }
    var raw = opts.miniToolSnapshotInfo ||
      (opts.query && opts.query.miniToolSnapshotInfo) ||
      (opts.extra && opts.extra.miniToolSnapshotInfo) ||
      (opts.miniToolEnv && opts.miniToolEnv.miniToolSnapshotInfo);
    if (!raw) {
      return null;
    }
    if (typeof raw === 'object') {
      return raw;
    }
    if (typeof raw === 'string' && raw.length > 0 && raw.length <= 2048) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  /**
   * 获取窗口尺寸、安全区与右上角原生胶囊避让高度（9.49+，胶囊信息 9.55+）
   */
  async function getSafeTopClearance() {
    var mt = await getCapableMiniTool(9490, ['getWindowInfo']);
    if (!mt) {
      return null;
    }
    try {
      var info = await mt.getWindowInfo();
      if (!info) {
        return null;
      }
      var top = 0;
      if (info.safeArea && typeof info.safeArea.top === 'number') {
        top = Math.max(top, info.safeArea.top);
      }
      if (typeof info.statusBarHeight === 'number') {
        top = Math.max(top, info.statusBarHeight);
      }
      // 9.55+ 胶囊按钮避让位置
      var capsule = info.menuButtonBoundingClientRect || info.capsuleRect || info.rightButtonRect;
      if (capsule && typeof capsule.bottom === 'number') {
        top = Math.max(top, capsule.bottom + 8);
      }
      return {
        top: top,
        bottom: (info.safeArea && typeof info.windowHeight === 'number' && typeof info.safeArea.bottom === 'number')
          ? Math.max(0, info.windowHeight - info.safeArea.bottom)
          : 0,
        windowWidth: info.windowWidth || 0,
        windowHeight: info.windowHeight || 0
      };
    } catch (e) {
      return null;
    }
  }

  /**
   * 触感短震动（9.50+）：type = 'light' | 'medium' | 'heavy'
   */
  async function vibrateShort(type) {
    var mt = await getCapableMiniTool(9500, ['vibrateShort']);
    if (!mt) {
      return;
    }
    var strength = (type === 'medium' || type === 'heavy') ? type : 'light';
    try {
      await mt.vibrateShort({ type: strength });
    } catch (e) {
      // 忽略不支持或用户关闭触感的设备异常
    }
  }

  /**
   * 原生陀螺仪三层视差监听（9.50+）
   */
  async function startGyroscope(onChange) {
    if (typeof onChange !== 'function') {
      return false;
    }
    var mt = await getCapableMiniTool(9500, ['startGyroscope', 'onGyroscopeChange']);
    if (!mt) {
      return false;
    }
    try {
      if (activeGyroCallback && typeof mt.offGyroscopeChange === 'function') {
        mt.offGyroscopeChange(activeGyroCallback);
      }
      activeGyroCallback = function (res) {
        if (res && typeof res.x === 'number' && typeof res.y === 'number') {
          onChange(res);
        }
      };
      mt.onGyroscopeChange(activeGyroCallback);
      await mt.startGyroscope({ interval: 'ui' });
      gyroRunning = true;
      return true;
    } catch (e) {
      gyroRunning = false;
      return false;
    }
  }

  async function stopGyroscope() {
    var mt = getMiniTool();
    if (!mt) {
      gyroRunning = false;
      activeGyroCallback = null;
      return;
    }
    try {
      if (activeGyroCallback && typeof mt.offGyroscopeChange === 'function') {
        mt.offGyroscopeChange(activeGyroCallback);
      }
      if (gyroRunning && typeof mt.stopGyroscope === 'function') {
        await mt.stopGyroscope();
      }
    } catch (e) {
      // 忽略停止异常
    } finally {
      gyroRunning = false;
      activeGyroCallback = null;
    }
  }

  /**
   * 小工具容器本地缓存（9.46+）：严格仅使用容器 Storage 接口，不回退浏览器存储
   */
  async function saveDraft(key, dataObj) {
    var serialized;
    try {
      serialized = JSON.stringify(dataObj);
    } catch (e) {
      return false;
    }
    if (typeof serialized !== 'string' || serialized.length > 900000) {
      return false;
    }
    var mt = await getCapableMiniTool(9460, ['setStorage']);
    if (!mt) {
      return false;
    }
    try {
      var res = await mt.setStorage({ key: key, data: serialized });
      return !!(res && res.errMsg === 'setStorage:ok');
    } catch (e) {
      return false;
    }
  }

  async function loadDraft(key) {
    var mt = await getCapableMiniTool(9460, ['getStorage']);
    if (!mt) {
      return null;
    }
    try {
      var res = await mt.getStorage({ key: key });
      // iOS 缺失 key 时可能返回 data: ""，按无缓存处理，禁止直接 JSON.parse("")
      if (!res || res.data === null || res.data === undefined || res.data === '') {
        return null;
      }
      return JSON.parse(res.data);
    } catch (e) {
      return null;
    }
  }

  /**
   * 写入临时文件，换取本地 filePath（大图/视频传给其他端能力前推荐落盘）
   */
  async function writeTempFile(dataUri) {
    var mt = getMiniTool();
    if (!mt || typeof mt.writeTempFile !== 'function') {
      return null;
    }
    try {
      var res = await mt.writeTempFile({ data: dataUri });
      return (res && res.filePath) ? res.filePath : null;
    } catch (e) {
      return null;
    }
  }

  /**
   * 保存高清图片至系统相册（9.42+）
   */
  async function saveImageToAlbum(dataUri) {
    var mt = await getCapableMiniTool(9420, ['saveImageToPhotosAlbum']);
    if (!mt) {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      var filePath = await writeTempFile(dataUri);
      await mt.saveImageToPhotosAlbum({ filePath: filePath || dataUri });
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.errMsg) ? e.errMsg : 'failed' };
    }
  }

  /**
   * 拉起笔记发布页（单张高清海报 或 两图悬念叙事组图）
   */
  async function postPhotoNote(options) {
    var mt = getMiniTool();
    if (!mt || typeof mt.postNote !== 'function') {
      return { ok: false, reason: 'unavailable' };
    }
    var uris = options.imageDataUris || [];
    if (uris.length === 0) {
      return { ok: false, reason: 'empty' };
    }
    try {
      var resources = [];
      for (var i = 0; i < uris.length; i += 1) {
        var fp = await writeTempFile(uris[i]);
        resources.push({ url: fp || uris[i] });
      }
      await mt.postNote({
        title: String(options.title || '').slice(0, 20),
        content: String(options.content || '').slice(0, 1000),
        pageType: 'photo_publish',
        mediaInfo: {
          image_resources: resources
        }
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.errMsg) ? e.errMsg : 'failed' };
    }
  }

  /**
   * 拉起实况 Live 图笔记发布页（9.43+，需封面图 + MP4 视频）
   */
  async function postLivePhotoNote(options) {
    var mt = await getCapableMiniTool(9430, ['postNote', 'writeTempFile']);
    if (!mt) {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      var coverPath = await writeTempFile(options.coverDataUri);
      var videoPath = await writeTempFile(options.videoDataUri);
      if (!coverPath || !videoPath) {
        return { ok: false, reason: 'temp_file_failed' };
      }
      await mt.postNote({
        title: String(options.title || '').slice(0, 20),
        content: String(options.content || '').slice(0, 1000),
        pageType: 'slides_edit',
        mediaInfo: {
          live_photo_resources: [{
            url: coverPath,
            video_url: videoPath
          }]
        }
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.errMsg) ? e.errMsg : 'failed' };
    }
  }

  /**
   * 评论区带图晒同款接力（9.49+，携带 < 2KB 艺术基因快照）
   */
  async function postToComment(options) {
    var mt = await getCapableMiniTool(9490, ['interactionOpenApi', 'writeTempFile']);
    if (!mt) {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      var filePath = await writeTempFile(options.imageDataUri);
      if (!filePath) {
        return { ok: false, reason: 'temp_file_failed' };
      }
      var snapshotStr = '';
      if (options.snapshot) {
        try {
          var raw = JSON.stringify(options.snapshot);
          if (raw.length <= 1900) {
            snapshotStr = raw;
          }
        } catch (err) {
          snapshotStr = '';
        }
      }
      var payload = {
        action: 'post_comment',
        content: String(options.content || ''),
        media_bean: [{
          media_type: 'image',
          cover_image_url: filePath
        }]
      };
      if (snapshotStr) {
        payload.miniToolSnapshotInfo = snapshotStr;
      }
      var res = await mt.interactionOpenApi({
        payload: payload,
        saveToAlbum: true
      });
      return { ok: !!(res && res.routed !== false), detail: res };
    } catch (e) {
      return { ok: false, reason: (e && e.errMsg) ? e.errMsg : 'failed' };
    }
  }

  /**
   * 拉起全屏小工具分享面板（9.53+）
   */
  async function sharePoster(dataUri) {
    var mt = await getCapableMiniTool(9530, ['share']);
    if (!mt) {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      var fp = await writeTempFile(dataUri);
      await mt.share(fp ? { imageUrl: fp } : {});
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: (e && e.errMsg) ? e.errMsg : 'failed' };
    }
  }

  global.Constitute.xhs = {
    isInXhsContainer: isInXhsContainer,
    getBuildVersion: getBuildVersion,
    getClientVersion: getClientVersion,
    isClientVersionAtLeast: isClientVersionAtLeast,
    getIncomingSnapshot: getIncomingSnapshot,
    getSafeTopClearance: getSafeTopClearance,
    vibrateShort: vibrateShort,
    startGyroscope: startGyroscope,
    stopGyroscope: stopGyroscope,
    saveDraft: saveDraft,
    loadDraft: loadDraft,
    writeTempFile: writeTempFile,
    saveImageToAlbum: saveImageToAlbum,
    postPhotoNote: postPhotoNote,
    postLivePhotoNote: postLivePhotoNote,
    postToComment: postToComment,
    sharePoster: sharePoster
  };
}(window));
