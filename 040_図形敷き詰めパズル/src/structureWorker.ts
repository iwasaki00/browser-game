import { structural } from "./structural.ts";
self.onmessage = ({ data: { c, parent, style, n } }) => {
  for (let i = 0; i < n; i++)
    self.postMessage({
      i,
      r: structural({ ...c, seed: c.seed + i }, style, parent),
    });
};
