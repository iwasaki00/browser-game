import { forge } from "./forge.ts";
self.onmessage = ({ data }) => {
  try {
    self.postMessage(forge(data.order, data.seen));
  } catch {
    self.postMessage(null);
  }
};
