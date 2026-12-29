import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const publicDir = path.join(root, "public");
const indexPath = path.join(publicDir, "index.html");
const assets = {
  css: path.join(publicDir, "styles.css"),
  lucide: path.join(publicDir, "vendor", "lucide.min.js"),
  cloudClient: path.join(publicDir, "cloud-client.js"),
  config: path.join(publicDir, "config.js"),
  app: path.join(publicDir, "app.js"),
};

const safeScript = (content) =>
  content.replace(/<\/script/gi, "<\\/script");

let html = await fs.readFile(indexPath, "utf8");
const [
  cssSource,
  lucideSource,
  cloudClientSource,
  configSource,
  appSource,
] = await Promise.all(
  Object.values(assets).map((file) => fs.readFile(file, "utf8")),
);
let minify = null;
try {
  ({ transform: minify } = await import("esbuild"));
} catch {
  minify = null;
}
const optimize = async (content, loader) => {
  if (!minify) return content;
  const result = await minify(content, {
    loader,
    minify: true,
    legalComments: "none",
    target: ["es2020"],
  });
  return result.code;
};
const css = await optimize(cssSource, "css");
const lucide = await optimize(lucideSource, "js");
const cloudClient = await optimize(cloudClientSource, "js");
const config = await optimize(configSource, "js");
const app = await optimize(appSource, "js");

html = html.replace(
  /<link\s+id="appStylesheet"[\s\S]*?\/>/,
  `<style>\n${css.replace(/<\/style/gi, "<\\/style")}\n</style>`,
);
html = html.replace(
  /<!-- BOOT_FALLBACK_START -->[\s\S]*?<!-- BOOT_FALLBACK_END -->\s*/g,
  "",
);
const bodyClose = "  </body>";
const bodyCloseIndex = html.lastIndexOf(bodyClose);
if (bodyCloseIndex < 0) {
  throw new Error("Unable to find closing body tag");
}
const inlineScripts = [
  `    <script>\n${safeScript(config)}\n    </script>`,
  `    <script>\n${safeScript(cloudClient)}\n    </script>`,
  `    <script>\n${safeScript(lucide)}\n    </script>`,
  `    <script>\n${safeScript(app)}\n    </script>`,
  `    <script>
      (() => {
        if (!("serviceWorker" in navigator)) return;
        const hadController = Boolean(navigator.serviceWorker.controller);
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (hadController) location.reload();
        });
        navigator.serviceWorker
          .register("./sw.js", { updateViaCache: "none" })
          .catch(() => {});
      })();
    </script>`,
].join("\n");
html =
  html.slice(0, bodyCloseIndex) +
  `${inlineScripts}\n` +
  html.slice(bodyCloseIndex);

if (
  html.includes("__BUILD_SHA__") ||
  html.includes("BOOT_FALLBACK_START")
) {
  throw new Error("Inline build left unresolved placeholders");
}

await fs.writeFile(indexPath, html, "utf8");
console.log(
  JSON.stringify({
    output: indexPath,
    bytes: Buffer.byteLength(html),
  }),
);
