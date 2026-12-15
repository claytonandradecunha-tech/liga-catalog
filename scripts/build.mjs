import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

if (existsSync("dist/assets/modelos") ||
    (existsSync("dist/modelos") && readdirSync("dist/modelos").some(entry => entry !== "index.html"))) {
  throw new Error("Arquive a versão anterior de dist antes de gerar o catálogo sem mockups.");
}

const taxonomy = JSON.parse(readFileSync("src/taxonomy.json", "utf8"));
mkdirSync("dist/assets", { recursive: true });

if (process.env.NETLIFY === "true") {
  const origins = [...new Set([process.env.URL, process.env.DEPLOY_URL, process.env.DEPLOY_PRIME_URL]
    .filter(Boolean).map(url => new URL(url).origin))];
  if (!origins.length) throw new Error("A Netlify não forneceu a URL do deploy.");
  const scripts = ["catalog-data.js", "catalog.js", "admin/admin.js"];
  const sources = origins.flatMap(origin => scripts.map(script => origin + "/" + script));
  writeFileSync("dist/_headers", "/*\n  Content-Security-Policy: script-src " + sources.join(" ") + "\n");
}

copyFileSync("src/styles.css", "dist/styles.css");
await build({ entryPoints: ["src/catalog.js"], bundle: true, minify: true, format: "esm", outfile: "dist/catalog.js" });
for (const [folder, files] of Object.entries({
  "logo-svg": ["liga-logo-branco-e-amarelo.svg", "liga-simbolo.svg"],
  fonts: ["Barlow-Regular.ttf", "Barlow-SemiBold.ttf", "BarlowCondensed-Bold.ttf", "OFL-Barlow.txt", "OFL-BarlowCondensed.txt"]
})) {
  for (const file of files) copyFileSync(folder + "/" + file, "dist/assets/" + file);
}

const data = { segments: taxonomy, products: [] };
writeFileSync("dist/catalog-data.js", "window.LIGA_DATA = " + JSON.stringify(data) + ";");
await import("./render-pages.mjs");
mkdirSync("dist/admin", { recursive: true });
for (const file of ["index.html", "admin.css"]) copyFileSync("src/admin/" + file, "dist/admin/" + file);
copyFileSync("fonts/Manrope-VariableFont_wght.ttf", "dist/admin/Manrope-VariableFont_wght.ttf");
copyFileSync("fonts/OFL.txt", "dist/admin/OFL-Manrope.txt");
await build({ entryPoints: ["src/admin/admin.js"], bundle: true, minify: true, format: "esm", outfile: "dist/admin/admin.js" });
console.log("Catálogo inicial gerado com " + taxonomy.length + " segmentos e nenhum mockup.");
