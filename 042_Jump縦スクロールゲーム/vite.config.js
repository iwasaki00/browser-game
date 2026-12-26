import { defineConfig } from "vite";
export default defineConfig({
  plugins: [
    {
      name: "dev-entry",
      apply: "serve",
      transformIndexHtml(html) {
        return html.replace(
          'src="./dist/game.js"',
          'type="module" src="/src/main.ts"',
        );
      },
    },
  ],
  build: {
    lib: {
      entry: "src/main.ts",
      name: "Jump",
      formats: ["iife"],
      fileName: () => "game.js",
    },
  },
});
