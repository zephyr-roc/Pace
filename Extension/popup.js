(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const S = globalThis.PaceSpeed;
  const $ = id => document.getElementById(id);
  const controls = document.querySelector("main");
  const slider = $("slider");
  const picker = $("videos");
  const presets = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  const buttons = [];
  let tabId, selected, pinned, scanRequest, scanTimer, errorTimer;
  let items = [];
  let menuSignature = "";
  let editing = false;
  let busy = false;
  const queue = [];

  function warn(text) {
    clearTimeout(errorTimer);
    $("error").textContent = text || "";
    $("error").hidden = !text;
    if (text) errorTimer = setTimeout(() => warn(""), 3600);
  }
  function empty(title, hint) {
    $("source").hidden = true;
    controls.hidden = true;
    $("empty").hidden = false;
    $("emptyTitle").textContent = title;
    $("hint").textContent = hint;
    $("retry").hidden = false;
  }

  function showRate(rate) {
    $("readout").textContent = rate.toFixed(2);
    $("down").disabled = rate <= S.min;
    $("up").disabled = rate >= S.max;
    if (!editing) slider.value = S.clamp(rate);
    const fraction = (Number(slider.value) - S.min) / (S.max - S.min);
    slider.style.setProperty("--fill", "calc(" + (100 * fraction) + "% + " + (10 - 20 * fraction) + "px)");
    slider.setAttribute("aria-valuetext", S.label(rate));
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(S.same(rate, presets[i]))));
  }

  function render() {
    if (!selected) return;
    controls.hidden = false;
    $("source").hidden = false;
    $("empty").hidden = true;
    $("host").textContent = $("host").title = selected.host;
    $("remember").checked = selected.remember;
    $("lock").checked = selected.locked;
    $("dot").classList.toggle("playing", selected.playing);
    const many = items.length > 1;
    const position = items.findIndex(item => item.id === selected.id) + 1;
    $("status").textContent = (selected.playing ? "播放中" : "已暂停") +
      (many ? " · " + position + "/" + items.length : "");
    picker.disabled = !many;
    $("chevrons").toggleAttribute("hidden", !many);
    const choices = items.map((item, index) => {
      const dimensions = item.width && item.height ? item.width + "×" + item.height : "视频";
      return [item.id, (index + 1) + ". " + (item.playing ? "播放中" : "已暂停") + " · " +
        dimensions + " · " + item.host];
    });
    const signature = JSON.stringify(choices);
    if (menuSignature !== signature) {
      menuSignature = signature;
      picker.replaceChildren(...choices.map(([id, label]) => new Option(label, id)));
    }
    picker.value = selected.id;
    showRate(selected.rate);
  }

  // Collect subframe reports for this request only. Avoid granting history/tabs access.
  function accept(data, frameId) {
    if (!scanRequest || data?.channel !== "pace-frame" ||
        data.request !== scanRequest.id || !Array.isArray(data.items)) return;
    scanRequest.frames.set(data.frame, data.items.map(item => ({ ...item, frameId })));
  }
  function finish(request) {
    if (request !== scanRequest) return;
    scanRequest = null;
    if (busy || editing) return;
    const frames = request.frames;
    const next = [...frames.values()].flat();
    // Preserve the order even when iframe responses arrive in a different order.
    const previous = new Map(items.map((item, index) => [item.id, index]));
    next.sort((a, b) => (previous.get(a.id) ?? Infinity) - (previous.get(b.id) ?? Infinity));
    items = next;
    selected = items.find(item => item.id === pinned) || S.best(items);
    if (selected) return render();
    pinned = null;
    if (frames.size) {
      empty("还没找到视频", "先在网页中播放视频。如果是嵌入式播放器，请同时允许访问播放器所在的网站。");
    } else {
      empty("暂时无法访问页面", "请在普通网页中允许 Pace 访问此网站，然后刷新页面并重试。");
    }
  }

  function scan(force = false) {
    if (tabId == null || busy || editing || (!force && scanRequest)) return;
    const request = { id: S.uid(), frames: new Map() };
    scanRequest = request;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => finish(request), 850);
    api.tabs.sendMessage(tabId, {
      channel: "pace-v1", op: "scan", request: request.id, force
    }).then(data => accept(data, 0)).catch(() => {}).finally(() => {
      if (scanRequest !== request) return;
      clearTimeout(scanTimer);
      scanTimer = setTimeout(() => finish(request), request.frames.size ? 135 : 300);
    });
  }

  // Serialize storage writes. While dragging, discard superseded intermediate positions.
  async function flush() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      const message = queue.shift();
      try {
        const target = Number.isInteger(message.frameId) ? {frameId: message.frameId} : {};
        const reply = await api.tabs.sendMessage(tabId, message, target);
        if (!reply) throw new Error();
        if (reply.error) warn(reply.error);
        if (reply.item && selected?.id === message.id && !queue.length && !editing) {
          Object.assign(selected, reply.item);
          render();
        }
      } catch {
        warn("播放器未响应，请确认网站权限并刷新页面");
      }
    }
    busy = false;
  }

  function send(op, payload) {
    if (!selected) return;
    pinned = selected.id;
    scanRequest = null;
    const message = { channel: "pace-v1", op, id: selected.id, frame: selected.frame, frameId: selected.frameId, ...payload };
    const last = queue[queue.length - 1];
    if (op === "set" && last?.op === op && last.id === selected.id) queue.pop();
    queue.push(message);
    flush();
  }

  function setRate(rate) {
    if (!selected) return;
    selected.rate = S.clamp(rate);
    showRate(selected.rate);
    send("set", { rate: selected.rate });
  }
  for (const rate of presets) {
    const button = document.createElement("button");
    button.textContent = S.label(rate);
    if (rate === 1) button.title = "恢复原速";
    button.addEventListener("click", () => setRate(rate));
    $("presets").appendChild(button);
    buttons.push(button);
  }
  $("down").addEventListener("click", () => setRate(S.nudge(selected.rate, -1)));
  $("up").addEventListener("click", () => setRate(S.nudge(selected.rate, 1)));
  slider.addEventListener("pointerdown", () => { editing = true; });
  slider.addEventListener("input", () => setRate(Number(slider.value)));
  for (const event of ["pointerup", "pointercancel", "blur", "change"]) {
    window.addEventListener(event, () => { editing = false; }, true);
  }
  picker.addEventListener("change", () => {
    pinned = picker.value;
    selected = items.find(item => item.id === pinned);
    warn("");
    render();
  });
  for (const op of ["remember", "lock"]) {
    $(op).addEventListener("change", () => send(op, { value: $(op).checked }));
  }
  $("retry").addEventListener("click", () => {
    if (tabId == null) location.reload();
    else scan(true);
  });

  async function start() {
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (tab?.id == null) throw new Error();
      tabId = tab.id;
      api.runtime.onMessage.addListener((data, sender) => {
        if (sender.tab?.id != null && sender.tab.id !== tabId) return;
        accept(data, sender.frameId);
      });
      scan(true);
      setInterval(() => { if (!document.hidden) scan(); }, 1200);
    } catch {
      empty("无法连接到 Safari", "请在 Safari 的扩展菜单中打开 Pace。");
    }
  }
  start();
})();
