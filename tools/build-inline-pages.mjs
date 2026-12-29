import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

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
const escapeAttribute = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const escapeText = (value) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const toPascalCase = (name) =>
  name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");

function loadLucideIcons(source) {
  const context = {};
  vm.createContext(context);
  vm.runInContext(source, context, { filename: "lucide.min.js" });
  if (!context.lucide?.icons || typeof context.lucide.icons !== "object") {
    throw new Error("Unable to read icon definitions from lucide.min.js");
  }
  return context.lucide.icons;
}

function collectUsedIconNames(htmlSource, appSource) {
  const names = new Set();
  for (const source of [htmlSource, appSource]) {
    for (const match of source.matchAll(/data-lucide="([a-z0-9-]+)"/g)) {
      names.add(match[1]);
    }
    for (const match of source.matchAll(/data-lucide="\$\{([^}]+)\}"/g)) {
      for (const quoted of match[1].matchAll(/["']([a-z0-9-]+)["']/g)) {
        names.add(quoted[1]);
      }
    }
    for (const match of source.matchAll(
      /emptyStateHtml\(\s*["']([a-z0-9-]+)["']/g,
    )) {
      names.add(match[1]);
    }
  }
  return [...names].sort();
}

function buildIconDefinitions(lucideIcons, names) {
  const definitions = {};
  for (const name of names) {
    const definition = lucideIcons[toPascalCase(name)];
    if (!definition) {
      throw new Error(`Unknown Lucide icon: ${name}`);
    }
    definitions[name] = definition;
  }
  return definitions;
}

function serializeIconNode(node) {
  if (typeof node === "string") return escapeText(node);
  if (!Array.isArray(node) || typeof node[0] !== "string") return "";
  const [tag, attributes = {}, children = []] = node;
  const attributesText = Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`)
    .join("");
  const childrenText = Array.isArray(children)
    ? children.map(serializeIconNode).join("")
    : "";
  return `<${tag}${attributesText}>${childrenText}</${tag}>`;
}

function serializeIconSvg(name, definition, extraAttributes = {}) {
  const [, baseAttributes = {}, children = []] = definition;
  const attributes = {
    ...baseAttributes,
    ...extraAttributes,
  };
  const extraClasses = attributes.class || "";
  delete attributes.class;
  attributes["data-lucide"] = name;
  attributes.class = ["lucide", `lucide-${name}`, extraClasses]
    .filter(Boolean)
    .join(" ");
  const attributesText = Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escapeAttribute(value)}"`)
    .join("");
  const childrenText = children.map(serializeIconNode).join("");
  return `<svg${attributesText}>${childrenText}</svg>`;
}

function prerenderStaticIcons(htmlSource, definitions) {
  const attributes = {
    "stroke-width": 1.8,
    "aria-hidden": "true",
  };
  return htmlSource.replace(
    /<i\b([^>]*\bdata-lucide="([^"]+)"[^>]*)>\s*<\/i>/gi,
    (original, sourceAttributes, name) => {
      const definition = definitions[name];
      if (!definition) return original;
      const classMatch = sourceAttributes.match(/\bclass="([^"]*)"/i);
      return serializeIconSvg(name, definition, {
        ...attributes,
        ...(classMatch ? { class: classMatch[1] } : {}),
      });
    },
  );
}

function buildIconRuntime(definitions) {
  const serializedDefinitions = JSON.stringify(definitions).replaceAll(
    "<",
    "\\u003c",
  );
  return `(() => {
  const definitions = ${serializedDefinitions};
  const namespace = "http://www.w3.org/2000/svg";
  const createNode = (node, inheritedAttributes) => {
    if (typeof node === "string") return document.createTextNode(node);
    if (!Array.isArray(node) || typeof node[0] !== "string") return null;
    const [tag, attributes = {}, children = []] = node;
    const element = document.createElementNS(namespace, tag);
    const merged = inheritedAttributes ? { ...attributes, ...inheritedAttributes } : attributes;
    Object.entries(merged).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      element.setAttribute(key, String(value));
    });
    if (Array.isArray(children)) {
      children.forEach((child) => {
        const childNode = createNode(child);
        if (childNode) element.appendChild(childNode);
      });
    }
    return element;
  };
  const createIcon = (name, attributes = {}) => {
    const definition = definitions[name];
    if (!definition) return null;
    const [, baseAttributes = {}, children = []] = definition;
    const merged = { ...baseAttributes, ...attributes };
    const extraClasses = merged.class || "";
    delete merged.class;
    const svg = createNode(["svg", merged, children]);
    if (!svg) return null;
    svg.setAttribute("data-lucide", name);
    svg.setAttribute("class", ["lucide", "lucide-" + name, extraClasses].filter(Boolean).join(" "));
    return svg;
  };
  window.lucide = {
    createIcons(options = {}) {
      const attributes = options.attrs || {};
      document.querySelectorAll("[data-lucide]").forEach((node) => {
        if (node.tagName.toLowerCase() === "svg") return;
        const name = node.getAttribute("data-lucide");
        const svg = createIcon(name, attributes);
        if (!svg) return;
        const nodeClass = typeof node.className === "string" ? node.className.trim() : "";
        if (nodeClass) {
          svg.setAttribute("class", svg.getAttribute("class") + " " + nodeClass);
        }
        node.replaceWith(svg);
      });
    },
  };
})();`;
}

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
const usedIconNames = collectUsedIconNames(html, appSource);
const iconDefinitions = buildIconDefinitions(
  loadLucideIcons(lucideSource),
  usedIconNames,
);
const iconRuntime = buildIconRuntime(iconDefinitions);
html = prerenderStaticIcons(html, iconDefinitions);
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
  `    <script>\n${safeScript(iconRuntime)}\n    </script>`,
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
    icons: usedIconNames.length,
  }),
);
