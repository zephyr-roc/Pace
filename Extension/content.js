(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const S = globalThis.PaceSpeed;
  if (!api?.runtime || !S || globalThis.__paceInstalled) return;
  globalThis.__paceInstalled = true;

  const frame = S.uid();
  const host = location.hostname;
  const prefKey = "pace.rate." + host;
  const states = new WeakMap();
  let preferred = null;
  let hydrated = false;
  let prefVersion = 0;
  let lastScan = -Infinity;
  let roots = [document];
  let watched = false;
  let toast, toastTimer;

  function flash(message) {
    const full = document.fullscreenElement || document.webkitFullscreenElement;
    const parent = full && full.localName !== "video" ? full : document.documentElement;
    if (!parent) return;
    toast?.remove();
    clearTimeout(toastTimer);
    toast = document.createElement("div");
    toast.setAttribute("role", "status");
    toast.style.cssText = "all:initial!important;display:block!important;position:fixed!important;" +
      "top:12%!important;left:50%!important;transform:translateX(-50%)!important;" +
      "pointer-events:none!important;z-index:2147483647!important;color:#fff!important;" +
      "background:rgba(21,21,32,.88)!important;border-radius:20px!important;" +
      "padding:9px 16px!important;font:600 16px/1.3 -apple-system,system-ui,sans-serif!important;" +
      "font-variant-numeric:tabular-nums!important;white-space:nowrap!important;";
    toast.textContent = message;
    parent.appendChild(toast);
    toastTimer = setTimeout(() => { toast?.remove(); toast = null; }, 950);
  }

  function apply(video, rate) {
    if (!S.valid(rate)) return false;
    try {
      if ("preservesPitch" in video) video.preservesPitch = true;
      else if ("webkitPreservesPitch" in video) video.webkitPreservesPitch = true;
      if (!S.same(video.playbackRate, rate)) video.playbackRate = rate;
      return S.same(video.playbackRate, rate);
    } catch { return false; }
  }

  // Lock is explicit, per video, and self-disables instead of fighting a player indefinitely.
  function enforce(video, state) {
    if (!state.locked || S.same(video.playbackRate, state.locked) || state.retry) return;
    state.retry = setTimeout(() => {
      state.retry = null;
      if (!video.isConnected || !state.locked || S.same(video.playbackRate, state.locked)) return;
      const now = Date.now();
      state.attempts = state.attempts.filter(t => now - t < 2500);
      if (state.attempts.length >= 4 || !apply(video, state.locked)) {
        state.locked = null;
        flash("播放器持续改速，已解除锁定");
        return;
      }
      state.attempts.push(now);
    }, 100);
  }

  function track(video) {
    let state = states.get(video);
    if (state) return state;
    state = {
      id: S.uid(), lastUsed: 0, previous: 1.5, initialized: false, pending: null,
      locked: null, retry: null, attempts: []
    };
    states.set(video, state);
    const initialize = () => {
      if (state.initialized) return;
      const target = state.locked ?? state.pending ?? preferred;
      if (!hydrated && target === null) return;
      if (target !== null && !apply(video, target)) return;
      state.initialized = true;
      state.pending = null;
    };
    state.initialize = initialize;
    video.addEventListener("emptied", () => {
      state.initialized = false;
    });
    video.addEventListener("loadedmetadata", initialize);
    video.addEventListener("play", () => {
      state.lastUsed = Date.now();
      if (video.readyState > 0) initialize();
    });
    video.addEventListener("ratechange", () => enforce(video, state));
    if (video.readyState > 0) initialize();
    return state;
  }

  // Use ordinary media events and a scoped observer. No prototype patching or page scripts.
  function findRoots(node, list) {
    if (node.shadowRoot) list.push(node.shadowRoot);
    for (const element of node.querySelectorAll("*")) {
      if (element.shadowRoot) list.push(element.shadowRoot);
    }
  }

  function rescan() {
    roots = [document];
    for (const root of roots) findRoots(root, roots);
    lastScan = performance.now();
  }

  function videos(force = false) {
    if (force || performance.now() - lastScan > 5000) rescan();
    const result = [];
    for (const root of roots) {
      if (root.host && !root.host.isConnected) continue;
      for (const video of root.querySelectorAll("video")) {
        if (video instanceof HTMLVideoElement && video.isConnected) result.push(video);
      }
    }
    return result;
  }

  function watchRoot(root) {
    observer.observe(root, { childList: true, subtree: true });
    for (const video of root.querySelectorAll("video")) {
      if (!(video instanceof HTMLVideoElement)) continue;
      const state = track(video);
      if (video.readyState > 0) state.initialize();
    }
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue;
        if (node instanceof HTMLVideoElement) track(node);
        const nested = [];
        findRoots(node, nested);
        for (const video of node.querySelectorAll("video")) {
          if (video instanceof HTMLVideoElement) track(video);
        }
        for (const root of nested) {
          watchRoot(root);
          lastScan = -Infinity;
          findRoots(root, nested);
        }
      }
    }
  });

  function newVideo(event) {
    if (event.target instanceof HTMLVideoElement) track(event.target);
  }

  function preference(rate) {
    hydrated = true;
    preferred = S.valid(rate) ? rate : null;
    const enabled = preferred !== null;
    if (enabled === watched) return;
    watched = enabled;
    if (enabled) {
      rescan();
      for (const root of roots) watchRoot(root);
      document.addEventListener("loadedmetadata", newVideo, true);
      document.addEventListener("play", newVideo, true);
    } else {
      observer.disconnect();
      document.removeEventListener("loadedmetadata", newVideo, true);
      document.removeEventListener("play", newVideo, true);
      roots = [document];
      lastScan = -Infinity;
    }
  }

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, prefKey)) return;
    prefVersion++;
    preference(changes[prefKey].newValue);
  });
  function restore() {
    const version = prefVersion;
    api.storage.local.get(prefKey).then(result => {
      if (prefVersion === version) preference(result[prefKey]);
    }).catch(() => { hydrated = true; });
  }
  restore();
  window.addEventListener("pageshow", event => { if (event.persisted) restore(); });

  async function save(rate) {
    const version = ++prefVersion;
    try {
      if (rate == null) await api.storage.local.remove(prefKey);
      else await api.storage.local.set({ [prefKey]: rate });
      if (version === prefVersion) preference(rate);
      return true;
    } catch { return false; }
  }

  function describe(video, index) {
    const state = track(video);
    const rect = video.getBoundingClientRect();
    const width = Math.max(0, Math.min(innerWidth, rect.right) - Math.max(0, rect.left));
    const height = Math.max(0, Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top));
    const full = document.fullscreenElement || document.webkitFullscreenElement;
    const playing = !video.paused && !video.ended;
    const focused = !!(document.pictureInPictureElement === video ||
      video.webkitPresentationMode === "picture-in-picture" ||
      video.webkitDisplayingFullscreen || full?.contains(video));
    return {
      frame, host, index, id: state.id, rate: video.playbackRate, playing, focused,
      audible: playing && !video.muted && video.volume > 0,
      area: width * height, lastUsed: state.lastUsed, locked: !!state.locked,
      remember: preferred !== null, width: video.videoWidth || Math.round(rect.width),
      height: video.videoHeight || Math.round(rect.height)
    };
  }

  function pick(id) {
    return videos().find(video => states.get(video)?.id === id);
  }

  async function change(video, message) {
    if (!video) return "视频已切换，请重新选择";
    const state = track(video);
    if (message.op === "remember") {
      if (message.value && !S.valid(video.playbackRate)) return "请先选择有效倍速";
      if (!await save(message.value ? video.playbackRate : null)) return "无法保存，请检查扩展权限";
    } else if (message.op === "lock") {
      if (message.value && !S.valid(video.playbackRate)) return "请先选择有效倍速";
      state.locked = message.value ? video.playbackRate : null;
      state.attempts = [];
    } else if (message.op === "set") {
      const before = video.playbackRate;
      if (!apply(video, message.rate)) return "播放器不支持此倍速";
      state.initialized = video.readyState > 0;
      state.pending = state.initialized ? null : message.rate;
      if (!S.same(before, 1) && S.valid(before)) state.previous = before;
      if (state.locked) state.locked = message.rate;
      state.attempts = [];
      state.lastUsed = Date.now();
      if (preferred !== null && !await save(message.rate)) return "已调速，但未能保存偏好";
    }
    return null;
  }

  document.addEventListener("keydown", event => {
    const key = S.shortcut(event);
    if (key == null) return;
    const list = videos();
    const item = S.best(list.map(describe));
    if (!item) return;
    const video = list[item.index];
    const rate = key ? S.nudge(item.rate, key) : (S.same(item.rate, 1) ? track(video).previous : 1);
    event.preventDefault();
    event.stopPropagation();
    change(video, { op: "set", rate }).then(error => flash(error || S.label(video.playbackRate)));
  }, true);

  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.channel !== "pace-v1") return;
    if (message.op === "scan") {
      const result = {
        channel: "pace-frame", request: message.request, frame,
        items: videos(message.force).map(describe)
      };
      // A broadcast may return just one response. Subframes also report to the popup.
      if (window === window.top) sendResponse(result);
      else if (result.items.length) api.runtime.sendMessage(result).catch(() => {});
      return;
    }
    if (message.frame !== frame || !["set", "remember", "lock"].includes(message.op)) return;
    const video = pick(message.id);
    change(video, message).then(error => sendResponse({
      error, item: video?.isConnected ? describe(video, 0) : null
    }), () => sendResponse({ error: "调速失败，请刷新视频页面" }));
    return true;
  });
})();
