document.body.style.visibility = "hidden";
const ready = new URLSearchParams(location.search).has("lab")
  ? import("./main.ts")
  : import("./player.ts");
ready.finally(() => (document.body.style.visibility = ""));
