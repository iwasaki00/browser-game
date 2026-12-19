const el = (id: string) => document.getElementById(id)!;
function node(tag: string, id: string, parent?: HTMLElement) {
  const e = document.createElement(tag);
  e.id = id;
  parent?.append(e);
  return e;
}
function control(
  id: string,
  label: string,
  parent: HTMLElement,
  click: () => void,
) {
  const b = node("button", id, parent);
  b.textContent = label;
  b.onclick = click;
  return b;
}
function panel(
  id: string,
  label: string,
  trigger: string,
  parent: HTMLElement,
  close: string,
) {
  const dialog = node("dialog", id, el("app")) as HTMLDialogElement;
  dialog.setAttribute("aria-label", label);
  const bar = node("header", id + "Bar", dialog);
  bar.append(label);
  control(close, "閉じる", bar, () => dialog.close());
  const open = control(trigger, label, parent, () => dialog.showModal());
  open.setAttribute("aria-haspopup", "dialog");
  dialog.onclick = (e) => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        dialog.close();
    }
  };
  return dialog;
}
export function desk(mode: number, shape: number, count: number) {
  const app = el("app"),
    header = app.querySelector("header")!;
  header.append(el("clock"));
  const menu = panel(
    "optionsPanel",
    "その他",
    "options",
    header,
    "closeOptions",
  );
  el("options").textContent = "•••";
  el("options").setAttribute("aria-label", "その他");
  el("star").setAttribute("aria-label", "お気に入り");
  menu.append("テーマ", el("liveTheme"), el("reset"), el("answer"), el("next"));
  menu.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).matches("#answer,#next,#reset")) menu.close();
  });
  const info = app.querySelector(".info")!;
  el("progress").parentElement!.prepend(node("strong", "regions"));
  el("sample").after(node("span", "sizeTag"));
  el("sizeTag").textContent = shape + "マス × " + count;
  info.append(el("zoom"));
  const dock = node("div", "dock", app);
  const commands = node("div", "commands", dock);
  commands.append(el("undo"), el("redo"), el("note"), el("hint"));
  el("hint").textContent = "ヒント";
  const row = node("div", "modeRow", dock);
  const modes = panel("modesPanel", "操作方法", "modeMenu", row, "closeModes");
  const current = el("modeMenu");
  current.textContent =
    "ABCD"[mode] + " " + el("mode" + mode).textContent + " ▾";
  for (let i = 0; i < 4; i++) {
    const b = el("mode" + i);
    b.prepend("ABCD"[i] + "　");
    modes.append(b);
    b.addEventListener("click", () => modes.close());
  }
  row.append(el("extra"), el("cancel"), el("picker"));
  el("cancel").hidden = mode >= 2;
  el("cancel").textContent = "解除";
  el("tip").after(dock);
  app.querySelectorAll(".tools").forEach((e) => e.remove());
  const zoom = node("div", "zoomBar");
  info.after(zoom);
}
export function resultPanel() {
  const app = el("app"),
    finish = el("finish"),
    result = app.querySelector(".result")!;
  const bar = node("div", "artActions", app);
  bar.append(el("saveArt"), el("star"), el("learn"));
  el("options").hidden = true;
  el("study").textContent = "解法";
  el("saveArt").textContent = "PNG保存";
  el("star").setAttribute("aria-label", "お気に入り");
  el("skipFx").textContent = "スキップ";
  app.querySelector("header")!.append(el("skipFx"));
  if (el("rate")) {
    const form = panel("ratingPanel", "評価する", "rating", bar, "closeRating");
    form.append(...Array.from(finish.childNodes).slice(1));
  }
  result.after(finish, bar);
}
export function preferences() {
  const box = el("preferences");
  const buttons = node("div", "categories");
  box.before(buttons);
  const groups = ["操作", "表示", "サウンド", "データ管理"].map((label, i) => {
    control("cat" + i, label, buttons, () => select(i));
    return node("section", "group" + i, box);
  });
  function select(i: number) {
    groups.forEach((g, j) => {
      g.hidden = i !== j;
      el("cat" + j).classList.toggle("accent", i === j);
      el("cat" + j).setAttribute("aria-pressed", String(i === j));
    });
    box.scrollTop = 0;
  }
  const modes = node("div", "defaultMode", groups[0]);
  for (let i = 0; i < 4; i++) modes.append(el("m" + i));
  const label = (id: string) => el(id).closest("label")!;
  groups[0].append(...["errors", "basic", "visibleHint", "offset"].map(label));
  groups[1].append(
    ...["theme", "motion", "zoomPref"].map(label),
    el("default6"),
  );
  groups[2].append(
    ...["mute", "sound", "volume", "tone"].map(label),
    el("listen"),
  );
  groups[3].append(
    label("record"),
    el("app").querySelector("small")!,
    box.querySelector("p")!,
    el("export6"),
    label("restore6"),
    el("feedback6"),
    box.querySelector("a")!,
  );
  el("app")
    .querySelectorAll("h2")
    .forEach((e) => e.remove());
  select(0);
}
export function capacity(kind: string) {
  const wide = innerWidth >= 700,
    short = innerHeight < 510;
  const cols = kind === "rows" ? 1 : wide ? 4 : 3;
  const reserved =
    kind === "rows"
      ? 420
      : kind === "art"
        ? 300
        : kind === "shapes"
          ? 365
          : 220;
  const height =
    kind === "rows" ? 78 : kind === "art" ? 122 : kind === "shapes" ? 125 : 145;
  return (
    cols *
    Math.max(
      1,
      Math.min(
        5,
        Math.floor((innerHeight - (short ? reserved - 55 : reserved)) / height),
      ),
    )
  );
}
export function paginate(
  key: string,
  host: HTMLElement,
  count: number,
  kind: string,
  draw: (offset: number, size: number) => void,
) {
  el(host.id + "Nav")?.remove();
  const nav = node("nav", host.id + "Nav");
  host.after(nav);
  let first = positions.get(key) ?? 0;
  function render() {
    const size = capacity(kind),
      pages = Math.ceil(count / size);
    const page = Math.max(0, Math.min(pages - 1, Math.floor(first / size)));
    first = page * size;
    positions.set(key, first);
    draw(first, size);
    nav.replaceChildren();
    if (pages <= 1) return;
    const move = (delta: number) => {
      first += delta * size;
      render();
    };
    control(host.id + "Prev", "‹ 前", nav, () => move(-1)).toggleAttribute(
      "disabled",
      page === 0,
    );
    nav.append(page + 1 + " / " + pages);
    control(host.id + "Next", "次 ›", nav, () => move(1)).toggleAttribute(
      "disabled",
      page === pages - 1,
    );
  }
  render();
  onResize(nav, render);
}
const positions = new Map<string, number>();
export function onResize(host: HTMLElement, render: () => void) {
  const resize = () => {
    if (host.isConnected) render();
  };
  window.addEventListener("resize", resize);
  const observer = new MutationObserver(() => {
    if (!host.isConnected) {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    }
  });
  observer.observe(el("app"), { childList: true, subtree: true });
}
