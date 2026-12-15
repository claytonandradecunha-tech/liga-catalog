import { existsSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { segmentArrow } from "../src/segment-arrow.js";

const read = file => readFileSync(file, "utf8");
const editorial = JSON.parse(read("src/editorial.json"));
const dataScript = read("dist/catalog-data.js");
const { segments, products } = JSON.parse(dataScript.slice("window.LIGA_DATA = ".length, -1));
const names = new Map(segments.map(segment => [segment.id, segment.name]));
const page = read("src/index.html");
const home = read("src/home.html");
const segmentPage = read("src/segment.html");
const detail = read("src/product.html");
const escape = text => text.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const fill = (template, values) => template.replace(/\{\{([\w-]+)\}\}/g, (_, key) => {
  if (!(key in values)) throw new Error("Campo ausente: " + key);
  return values[key];
});

if (editorial.segments.length !== names.size || new Set(editorial.segments.map(item => item.id)).size !== names.size) {
  throw new Error("A configuração editorial deve listar todos os segmentos uma vez.");
}
mkdirSync("dist/assets/editorial", { recursive: true });

function photo(file, root, className, position, eager = false) {
  if (!/^[\w-]+\.jpg$/.test(file)) throw new Error("Nome de foto inválido: " + file);
  const source = resolve("editorial", file);
  if (!existsSync(source)) {
    console.warn("Foto editorial pendente: " + file);
    return '<span class="' + className + ' photo-placeholder" aria-hidden="true"></span>';
  }
  copyFileSync(source, resolve("dist/assets/editorial", file));
  const loading = eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"';
  return '<img class="' + className + '" src="' + root + 'assets/editorial/' + file +
    '" alt="" style="--position:' + escape(position) + '" ' + loading + '>';
}

function fullPage(root, item, content, product) {
  const name = item ? names.get(item.id) : "";
  const navLinks = editorial.segments.map(({ id }) =>
    '<a href="' + root + 'segmentos/' + id + '/index.html"' + (item?.id === id ? ' aria-current="page"' : '') + '>' +
    escape(names.get(id)) + '</a>'
  ).join("\n");
  return fill(page, {
    root,
    segment: item?.id ?? "",
    model: product?.id ?? "",
    title: product ? escape(product.title) + " | " + escape(name) + " | LIGA Catalog" :
      name ? escape(name) + " | LIGA Catalog" : "LIGA Catalog | Uniformes personalizados",
    description: item ? escape(item.description) : "Explore as linhas de uniformes personalizados da LIGA Sports Uniformes.",
    "nav-links": navLinks,
    "home-current": item ? "" : 'aria-current="page"',
    content
  });
}

for (const product of products) {
  const root = "../../";
  const item = editorial.segments.find(segment => segment.id === product.segment);
  const related = products.filter(entry => entry.segment === product.segment && entry.id !== product.id);
  const prioritized = [...related.filter(entry => entry.type === product.type), ...related.filter(entry => entry.type !== product.type)];
  const cards = prioritized.slice(0, 4).map(entry =>
    '<a class="related-card" href="../' + entry.id + '/index.html">' +
    '<span class="card-image"><img loading="lazy" src="' + root + entry.thumbnail + '" alt=""></span>' +
    '<span>' + escape(entry.title) + '</span></a>'
  ).join("\n");
  const content = fill(detail, {
    name: escape(product.title), type: escape(product.type),
    line: escape(names.get(item.id)), slug: item.id, image: root + product.image, related: cards
  });
  const folder = "dist/modelos/" + product.id;
  mkdirSync(folder, { recursive: true });
  writeFileSync(folder + "/index.html", fullPage(root, item, content, product));
}

const covers = editorial.segments.map(({ id, image, position }) =>
  '<a class="line-cover' + (id === "acessorios" ? " line-wide" : "") + '" href="segmentos/' + id + '/index.html">' +
  '<div class="cover-media">' + photo(image, "", "cover-photo", position) + '</div>' +
  '<span class="cover-label">' + escape(names.get(id)) + segmentArrow + '</span></a>'
).join("\n");
const homeContent = fill(home, { covers, "hero-image": photo(editorial.hero.image, "", "hero-photo", editorial.hero.position, true) });
writeFileSync("dist/index.html", fullPage("", null, homeContent));

mkdirSync("dist/modelos", { recursive: true });
const liveDetail = detail.replaceAll("../../", "../").replace('src="{{image}}" ', "");
const modelContent = fill(liveDetail, { name: "", type: "", line: "", slug: "", related: "" })
  .replace('<article class="shell model-page"', '<article hidden class="shell model-page"');
writeFileSync("dist/modelos/index.html", fullPage("../", null,
  '<p class="shell" id="model-status" role="status">Carregando modelo…</p>' + modelContent));

for (const item of editorial.segments) {
  const root = "../../";
  const folder = "dist/segmentos/" + item.id;
  const content = fill(segmentPage, {
    name: escape(names.get(item.id)),
    "segment-image": photo(item.image, root, "segment-photo", item.bannerPosition ?? item.position, true),
    "segment-description": escape(item.description)
  });
  mkdirSync(folder, { recursive: true });
  writeFileSync(folder + "/index.html", fullPage(root, item, content));
}

const liveSegment = fill(segmentPage.replaceAll("../../", "../"), {
  name: "Segmento", "segment-image": '<span class="segment-photo photo-placeholder" aria-hidden="true"></span>',
  "segment-description": ""
});
writeFileSync("dist/segmentos/index.html", fullPage("../", null,
  '<p class="shell" id="segment-status" role="status">Carregando segmento…</p>' +
  liveSegment.replace('<section class="shell segment"', '<section hidden class="shell segment"')));
