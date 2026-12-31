// Shared only between extension contexts. No script runs in the page's main world.
(() => {
  const min = 0.25;
  const max = 4;
  const valid = rate => Number.isFinite(rate) && rate >= min && rate <= max;
  const clamp = rate => Math.min(max, Math.max(min, Math.round(rate * 100) / 100));
  const nudge = (rate, direction) => clamp(rate + direction * 0.1);
  const label = rate => Number(rate.toFixed(2)) + "×";
  const same = (a, b) => Math.abs(a - b) < 0.0001;
  function uid() {
    return Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join("-");
  }
  function shortcut(event) {
    if (!event.isTrusted || !event.altKey || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.isComposing || event.defaultPrevented) return;
    const editable = 'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]';
    if (event.composedPath().some(el => el?.isContentEditable || el?.matches?.(editable))) return;
    if (event.code === "BracketLeft") return -1;
    if (event.code === "BracketRight") return 1;
    if (event.code === "Backslash" && !event.repeat) return 0;
  }
  // Prioritize the video in PiP or fullscreen, then audible playback, then visible size.
  function score(item) {
    return Number(item.focused) * 100 + Number(item.playing) * 30 +
      Number(item.audible) * 10 + Math.min(8, Math.log10(1 + item.area)) +
      Number(item.area > 0) * 4;
  }
  function best(items) {
    return items.reduce((winner, item) => {
      if (!winner) return item;
      const delta = score(item) - score(winner);
      return delta > 0 || (delta === 0 && item.lastUsed > winner.lastUsed) ? item : winner;
    }, null);
  }
  globalThis.PaceSpeed = Object.freeze({ min, max, valid, clamp, nudge, label, same, uid, shortcut, best });
})();
