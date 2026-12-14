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
  supabase: path.join(publicDir, "vendor", "supabase.js"),
  config: path.join(publicDir, "config.js"),
  app: path.join(publicDir, "app.js"),
};

const safeScript = (content) =>
  content.replace(/<\/script/gi, "<\\/script");

let html = await fs.readFile(indexPath, "utf8");
const [css, lucide, supabase, config, app] = await Promise.all(
  Object.values(assets).map((file) => fs.readFile(file, "utf8")),
);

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
  `    <script>\n${safeScript(lucide)}\n    </script>`,
  `    <script>\n${safeScript(supabase)}\n    </script>`,
  `    <script>\n${safeScript(app)}\n    </script>`,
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
