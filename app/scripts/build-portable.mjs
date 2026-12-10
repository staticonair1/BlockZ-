/** Package the already-built, flat Vite canvas game as one offline HTML file. */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { init, parse } from "es-module-lexer";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = resolve(root, "dist");
const output = resolve(process.argv[2] ?? "BlockZ-Windows.html");
const taggedValue = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`, "i"))?.[1];
function assetPath(url) {
  if (!/^\.\/assets\/[a-z\d_.-]+$/i.test(url)) throw new Error(`Unsupported build asset URL: ${url}`);
  const result = resolve(dist, url);
  if (!relative(dist, result) || relative(dist, result).startsWith(".." + sep)) throw new Error("Asset escapes dist/");
  return result;
}
const cssUrlsAreEmbedded = css => !/@import\s/i.test(css) &&
  [...css.matchAll(/\burl\(\s*["']?([^"')]+)["']?\s*\)/gi)]
    .every(value => /^(?:data:|#)/.test(value[1].trim()));

let html = await readFile(resolve(dist, "index.html"), "utf8");
const scriptTags = [...html.matchAll(/<script\b[^>]*><\/script>/gi)].map(x => x[0]);
if (scriptTags.length !== 1) throw new Error("Expected one standalone Vite entry script.");
const scriptUrl = taggedValue(scriptTags[0], "src");
const script = await readFile(assetPath(scriptUrl ?? ""), "utf8");
await init;
const [imports] = parse(script);
// React Router bundles an unused runtime loader import(route.module). Static imports,
// import.meta URLs and concrete lazy chunks would create external dependencies.
if (imports.some(i => i.d < 0 || i.n || !/^\w+\.module$/.test(script.slice(i.s, i.e)))) {
  throw new Error("JS bundle has a module dependency that cannot be inlined safely.");
}
if (/(?:["'`])(?:\.\/|\/)assets\/[\w.-]+/.test(script)) {
  throw new Error("JS bundle refers to a separate Vite asset.");
}
html = html.replace(scriptTags[0], () => '<script type="module">' +
  script.replace(/<\/script/gi, '<\\/script') + '</script>');
const styleTags = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi)].map(x => x[0]);
for (const tag of styleTags) {
  const css = await readFile(assetPath(taggedValue(tag, "href") ?? ""), "utf8");
  if (!cssUrlsAreEmbedded(css) || /<\/style/i.test(css)) throw new Error("CSS cannot be fully embedded.");
  html = html.replace(tag, () => '<style>' + css + '</style>');
}
// Validate HTML resources without scanning the JS source inside <script>.
const shellOnly = html.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style>[\s\S]*?<\/style>/gi, "");
for (const attr of shellOnly.matchAll(/\s(?:src|href)=(["'])(.*?)\1/gi)) {
  if (!/^(?:data:|#)/.test(attr[2])) throw new Error(`HTML refers to a nonembedded asset: ${attr[2]}`);
}
// No network is needed; make this an enforced property of the distributed file.
html = html.replace(/<head\b[^>]*>/i, head =>
  `${head}\n    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; base-uri 'none'; form-action 'none'">`);
await mkdir(dirname(output), { recursive: true });
await writeFile(output, html, "utf8");
console.log(`Portable BlockZ: ${output} (${Buffer.byteLength(html)} bytes)`);
