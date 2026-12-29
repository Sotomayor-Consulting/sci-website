import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";

// Keep repeated, parser-blocking scripts inline by hash. Move the remaining
// bundles to same-origin files to stay below Pages' 2,000 character line limit.
const digest = text => createHash("sha256").update(text).digest("base64");
const handlers = ["this.media='all'", "this.onload=null;this.rel='stylesheet'"];

function* scripts(node) {
  if (node.tagName === "script") {
    const attrs = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
    if (!("src" in attrs) && ["", "module", "text/javascript", "application/javascript"].includes(attrs.type ?? "")) {
      const text = node.childNodes[0]?.value;
      if (text) yield { text, module: attrs.type === "module", ...node.sourceCodeLocation };
    }
  }
  for (const child of node.childNodes ?? []) yield* scripts(child);
}

export default {
  name: "sci-csp-scripts",
  hooks: {
    async "astro:build:done"({ dir }) {
      const root = fileURLToPath(dir);
      const headerPath = join(root, "_headers");
      const template = await readFile(headerPath, "utf8");
      const policy = /^#  (Content-Security-Policy-Report-Only: .+)$/m;
      if (process.env.CSP_REPORT_ONLY !== "true") {
        await writeFile(headerPath, template.replace(/^#  Content-Security-Policy-Report-Only: .+\r?\n/m, ""));
        return;
      }
      if (!policy.test(template)) throw new Error("Missing CSP Report-Only template");
      const pages = [];
      const counts = new Map();
      for (const file of await readdir(root, { recursive: true })) {
        if (!file.endsWith(".html")) continue;
        const path = join(root, file);
        const html = await readFile(path, "utf8");
        const entries = [...scripts(parse(html, { sourceCodeLocationInfo: true }))];
        for (const { text, module } of entries) {
          if (!module) counts.set(text, (counts.get(text) ?? 0) + 1);
        }
        pages.push({ path, html, entries });
      }
      const inline = [...counts].filter(([, n]) => n >= 30).map(([text]) => text);
      const hashes = [...handlers, ...inline].map(text => `'sha256-${digest(text)}'`).join(" ");
      const headers = template.replace(policy, "  $1").replace(
        "script-src 'self'", `script-src 'self' 'unsafe-hashes' ${hashes}`
      );
      if (!headers.includes(hashes) || headers.split("\n").some(line => line.length > 2000))
        throw new Error("Invalid CSP or Cloudflare Pages header too long");
      await writeFile(headerPath, headers);
      await mkdir(join(root, "_astro"), { recursive: true });
      const written = new Set();
      for (let { path, html, entries } of pages) {
        for (const { text, startTag, endTag } of entries.reverse()) {
          if (inline.includes(text)) continue;
          if (!endTag || /\bimport\s*(?:\(|[^;]*?\bfrom\s*)["']\./.test(text))
            throw new Error(`Review inline script before moving it: ${path}`);
          const name = `csp-${createHash("sha256").update(text).digest("hex")}.js`;
          if (!written.has(name)) await writeFile(join(root, "_astro", name), text);
          written.add(name);
          html = html.slice(0, startTag.endOffset - 1) + ` src="/_astro/${name}">` + html.slice(endTag.startOffset);
        }
        await writeFile(path, html);
      }
    },
  },
};
