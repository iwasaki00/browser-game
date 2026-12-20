import assert from "node:assert/strict";
export async function watch(p) {
  await p.evaluate(async () => {
    await new Promise((ok) =>
      requestAnimationFrame(() => requestAnimationFrame(ok)),
    );
    const q = (s) => document.querySelector(s),
      board = q("#surface .board"),
      tile = board.querySelector("i"),
      sample = q("#sample .piece"),
      surface = q("#surface");
    const rect = (e) => {
      const { x, y, width, height } = e.getBoundingClientRect();
      return [x, y, width, height];
    };
    const measure = () => ({
      board: rect(board),
      cell: [
        tile.offsetWidth,
        tile.offsetHeight,
        parseFloat(getComputedStyle(tile).width),
      ],
      sample: rect(sample),
      header: rect(q("#app header")),
      footer: rect(q("#dock")),
      zoom: [
        +board.classList.contains("large"),
        visualViewport.scale,
        parseFloat(board.style.getPropertyValue("--magnified")) || 0,
      ],
      scroll: [scrollX, scrollY, surface.scrollLeft, surface.scrollTop],
    });
    const data = { before: measure(), shift: null, max: 0, frames: 0 };
    if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) {
      data.shift = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) data.shift += e.value;
      }).observe({ type: "layout-shift" });
    }
    const check = () => {
      const m = measure();
      for (const k of Object.keys(m))
        for (const [i, v] of m[k].entries())
          data.max = Math.max(data.max, Math.abs(data.before[k][i] - v));
      data.frames++;
      return m;
    };
    const obs = new MutationObserver(() => {
      if (!board.matches(".finished")) return;
      obs.disconnect();
      data.immediate = check();
      data.clock = q("#clock").textContent;
      data.ready = !q("#skip").disabled;
      const frame = () => {
        if (!data.after) {
          check();
          requestAnimationFrame(frame);
        }
      };
      frame();
      setTimeout(() => {
        data.during = check();
        data.animations = board.getAnimations({ subtree: true }).length;
      }, 340);
    });
    obs.observe(board, { attributes: true, attributeFilter: ["class"] });
    window.endMeasure = () => {
      data.after = check();
      data.retained =
        board.isConnected &&
        tile.isConnected &&
        sample.isConnected &&
        data.clock === q("#clock").textContent;
      return data;
    };
  });
}
export async function result(p) {
  await p.waitForSelector("#skip");
  await p.waitForTimeout(420);
  await p.evaluate(async () => {
    await Promise.all(
      document
        .querySelector(".board")
        .getAnimations({ subtree: true })
        .map((a) => a.finished.catch(() => {})),
    );
  });
  const d = await p.evaluate(() => window.endMeasure());
  assert(
    d.immediate && d.during && d.retained && d.ready && d.max === 0,
    JSON.stringify(d),
  );
  return d;
}
