import { loadCatalogStructure, loadCommercialSettings, loadPublishedProducts, signPhotos } from "./public-products.js";
import { applyCatalogStructure, segmentUrl } from "./catalog-structure.js";

const { segments: localSegments, products: localProducts } = window.LIGA_DATA;
const { root, segment: staticSegment, model } = document.body.dataset;
const params = new URLSearchParams(location.search);
const segment = staticSegment || (document.getElementById("segment-status") && params.get("segmento"));
const commercialRequest = loadCommercialSettings().catch(() => null);
let structure;
try {
  structure = await loadCatalogStructure();
  applyCatalogStructure(structure, root, segment);
} catch {
  const status = document.getElementById("segment-status");
  if (status) status.textContent = "Não foi possível carregar este segmento. Atualize a página para tentar novamente.";
}
const segments = structure?.segments ?? localSegments;
let products = localProducts;
let catalogUnavailable = false;
try {
  products = await loadPublishedProducts(segments);
} catch {
  catalogUnavailable = true;
}
const publicModel = params.get("id");
const segmentProducts = products.filter(product => product.segment === segment);
const productsById = new Map(products.map(product => [product.id, product]));
const segmentNames = new Map(segments.map(segment => [segment.id, segment.name]));
const find = id => document.getElementById(id);
const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const searchIndex = new Map(products.map(product => [
  product.id, normalize(`${product.title} ${product.type} ${segmentNames.get(product.segment)} ${product.reference ?? product.id}`)
]));
const pageSize = 12;
const storageKey = "liga-catalog-selection";
let selection = readSelection();
let limit = pageSize;
const activeProduct = productsById.get(model || publicModel);
const detailUrl = product => root + "modelos/index.html?id=" + encodeURIComponent(product.id);

const productGrid = segments.some(item => item.id === segment) ? find("products") : null;
let whatsapp = "5519997616604";
const selectionDialog = find("selection-dialog");
const search = find("search");
let pieceType = "";

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content) node.textContent = content;
  return node;
}

function button(label, handler) {
  const node = element("button", "button button-outline", label);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}

function readSelection() {
  try {
    const ids = JSON.parse(localStorage.getItem(storageKey));
    return new Set(Array.isArray(ids) ? ids.filter(id => productsById.has(id)) : []);
  } catch {
    return new Set();
  }
}

function updateSelectButton(node, product) {
  const selected = selection.has(product.id);
  node.textContent = selected ? "Salvo nos favoritos" : "Salvar nos favoritos";
  node.setAttribute("aria-pressed", String(selected));
  node.setAttribute("aria-label", `Salvar nos favoritos: ${product.title}`);
}

function toggleProduct(product) {
  const selected = selection.has(product.id);
  if (selected) selection.delete(product.id);
  else selection.add(product.id);

  try {
    localStorage.setItem(storageKey, JSON.stringify([...selection]));
  } catch {
    // The selection remains usable for this visit when storage is unavailable.
  }
  updateSelectionCount();
  find("selection-status").textContent = `${product.title} ${selected ? "removido dos favoritos" : "salvo nos favoritos"}.`;
  const cardButton = find(`select-${product.id}`);
  if (cardButton) updateSelectButton(cardButton, product);
  if (activeProduct === product) updateSelectButton(find("detail-select"), product);
}

function productCard(product) {
  const card = element("article", "card");
  const open = element("a", "card-open");
  open.href = detailUrl(product);
  open.setAttribute("aria-label", `Ver detalhes de ${product.title}, ${segmentNames.get(product.segment)}`);

  const media = element("span", "card-image");
  const image = element("img");
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  media.append(image);

  const info = element("div", "card-info");
  const title = element("h3", "", product.title);
  info.append(element("p", "", product.type), title);
  open.append(media, info);
  card.append(open);

  const select = button("", () => toggleProduct(product));
  select.className = "button button-quiet model-select";
  select.id = `select-${product.id}`;
  updateSelectButton(select, product);
  card.append(select);
  return card;
}

function renderCards(grid, entries) {
  const cards = entries.map(productCard);
  grid.replaceChildren(...cards);
  const images = entries.map((product, index) => [product.paths[0], cards[index].querySelector("img")]);
  void signPhotos(images.map(([path]) => path)).then(urls => {
    for (const [path, image] of images) if (urls.get(path)) image.src = urls.get(path);
  }).catch(() => {
    if (!grid.isConnected || !cards.some(card => card.isConnected)) return;
    const status = grid === productGrid ? find("result-count") : null;
    if (status) status.textContent = "Não foi possível carregar as fotos. Atualize a página para tentar novamente.";
  });
  revealItems(cards);
}

function revealItems(items) {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("reveal-in");
      observer.unobserve(entry.target);
    }
  });
  for (const item of items) observer.observe(item);
}

function searchProducts(list, query) {
  const tokens = normalize(query.trim()).split(/\s+/).filter(Boolean);
  return list.filter(product => tokens.every(token => searchIndex.get(product.id).includes(token)));
}

function renderProducts() {
  const matching = searchProducts(segmentProducts, search.value).filter(product =>
    !pieceType || product.type === pieceType
  );
  const visible = matching.slice(0, limit);
  renderCards(productGrid, visible);
  const total = matching.length;
  const hasModels = segmentProducts.length > 0;
  const label = total === 1 ? "1 modelo" : `${total} modelos`;
  find("result-count").textContent = total > visible.length ? `${visible.length} de ${label}` : label;
  find("catalog-empty").hidden = hasModels;
  find("empty").hidden = !hasModels || total > 0;
  find("more").hidden = total <= visible.length;
}

function resetLimit() {
  limit = pageSize;
  renderProducts();
}

function updateSelectionCount() {
  const count = find("selection-count");
  count.textContent = selection.size;
  count.hidden = selection.size === 0;
}

function renderSelection() {
  const chosen = [...selection].map(id => productsById.get(id));
  const items = find("selection-items");
  items.replaceChildren(...chosen.map(product => {
    const item = element("li");
    const label = element("div", "", product.title);
    label.append(element("small", "", segmentNames.get(product.segment)));
    const remove = button("Remover", () => {
      const index = [...items.children].indexOf(item);
      toggleProduct(product);
      renderSelection();
      const nextItem = items.children[Math.min(index, items.children.length - 1)];
      (nextItem?.querySelector("button") ?? selectionDialog.querySelector("button")).focus();
    });
    remove.setAttribute("aria-label", `Remover ${product.title}`);
    item.append(label, remove);
    return item;
  }));

  const quote = find("selection-quote");
  find("selection-empty").hidden = chosen.length > 0;
  quote.hidden = chosen.length === 0;
  if (chosen.length) {
    const lines = chosen.map(product => `• ${product.title} (${segmentNames.get(product.segment)}) — ref. ${product.reference ?? product.id}`);
    const message = ["Olá, LIGA! Gostaria de pedir um orçamento com estas referências:", "", ...lines].join("\n");
    quote.href = `https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`;
  } else {
    quote.removeAttribute("href");
  }
}

const navMenu = find("nav-menu");
const globalSearch = find("global-search");
const globalDialog = find("search-dialog");

function renderGlobalSearch() {
  const query = globalSearch.value.trim();
  const matchingSegments = new Set(searchProducts(products, query).map(product => product.segment));
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  const matches = segments.filter(item => {
    const label = normalize([item.name, ...Object.values(item.categories)].join(" "));
    return matchingSegments.has(item.id) || tokens.every(token => label.includes(token));
  });
  const items = matches.map(item => {
    const listItem = element("li");
    const link = element("a", "", item.name);
    const queryString = query ? "?q=" + encodeURIComponent(query) + "#catalogo" : "";
    const href = segmentUrl(root, item.id);
    link.href = href + (href.includes("?") ? queryString.replace("?", "&") : queryString);
    listItem.append(link);
    return listItem;
  });
  if (!matches.length) items.push(element("li", "", "Nenhuma linha ou categoria encontrada."));
  find("global-search-results").replaceChildren(...items);
  find("global-search-status").textContent = matches.length + (matches.length === 1 ? " segmento encontrado." : " segmentos encontrados.");
}

document.addEventListener("click", event => {
  if (navMenu.open && !navMenu.contains(event.target)) navMenu.open = false;
});
navMenu.addEventListener("keydown", event => {
  if (event.key === "Escape" && navMenu.open) {
    navMenu.open = false;
    navMenu.querySelector("summary").focus();
  }
});
find("open-search").addEventListener("click", () => {
  navMenu.open = false;
  renderGlobalSearch();
  globalDialog.showModal();
});
globalSearch.addEventListener("input", renderGlobalSearch);

updateSelectionCount();
function refreshSelection() {
  selection = readSelection();
  updateSelectionCount();
  for (const product of segmentProducts) {
    const cardButton = find("select-" + product.id);
    if (cardButton) updateSelectButton(cardButton, product);
  }
  if (activeProduct) updateSelectButton(find("detail-select"), activeProduct);
  if (selectionDialog.open) renderSelection();
}

window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});
window.addEventListener("storage", event => {
  if (event.key === storageKey) refreshSelection();
});

find("open-selection").addEventListener("click", () => {
  navMenu.open = false;
  renderSelection();
  selectionDialog.showModal();
});

if (productGrid) {
  find("gallery-loading")?.remove();
  const categories = segments.find(item => item.id === segment).categories;
  const types = [...new Set(Object.values(categories))];
  const filters = find("piece-filters");
  for (const name of ["", ...types]) {
    const filter = button(name || "Todos", () => filterByType(name));
    filter.className = "button button-quiet piece-filter";
    filter.dataset.type = name;
    filter.setAttribute("aria-pressed", String(!name));
    filters.append(filter);
  }
  function filterByType(name) {
    pieceType = name;
    for (const filter of filters.children) {
      filter.setAttribute("aria-pressed", String(filter.dataset.type === name));
    }
    resetLimit();
  }
  search.value = new URLSearchParams(location.search).get("q") ?? "";
  search.addEventListener("input", resetLimit);
  find("reset").addEventListener("click", () => {
    search.value = "";
    filterByType("");
    search.focus();
  });
  find("more").addEventListener("click", () => {
    const firstNewIndex = limit;
    limit += pageSize;
    renderProducts();
    productGrid.children[firstNewIndex]?.querySelector(".card-open").focus();
  });
  renderProducts();
  if (catalogUnavailable) {
    find("catalog-empty").hidden = true;
    find("result-count").textContent = "Não foi possível carregar os modelos. Atualize a página para tentar novamente.";
  }
}

const modelStatus = find("model-status");
if (modelStatus && !activeProduct) {
  modelStatus.textContent = catalogUnavailable ? "Não foi possível carregar o modelo." : "Este modelo está indisponível.";
}
if (modelStatus && activeProduct) {
  const page = document.querySelector(".model-page");
  const name = segmentNames.get(activeProduct.segment);
  const lineUrl = segmentUrl(root, activeProduct.segment);
  document.title = activeProduct.title + " | LIGA Catalog";
  find("detail-name").textContent = activeProduct.title;
  page.querySelector(".eyebrow").textContent = name + " · " + activeProduct.type;
  page.querySelector('[aria-current="page"]').textContent = activeProduct.title;
  const lineLink = page.querySelector(".breadcrumb a:nth-of-type(2)");
  lineLink.href = lineUrl;
  lineLink.textContent = name;
  page.querySelector(".back-link").href = lineUrl + "#catalogo";
  if (activeProduct.description) find("detail-name").after(element("p", "", activeProduct.description));
  setupGallery(activeProduct);
  find("related-title").textContent = "Mais da linha " + name;
  const related = products.filter(item => item.segment === activeProduct.segment && item.id !== activeProduct.id)
    .sort((a, b) => Number(b.type === activeProduct.type) - Number(a.type === activeProduct.type)).slice(0, 4);
  page.querySelector(".related-models").hidden = !related.length;
  renderCards(page.querySelector(".related-models .product-grid"), related);
  modelStatus.hidden = true;
  page.hidden = false;
}

if (activeProduct && find("detail-select")) {
  const select = find("detail-select");
  updateSelectButton(select, activeProduct);
  select.addEventListener("click", () => toggleProduct(activeProduct));
  find("detail-zoom").addEventListener("click", () => {
    setZoom(!find("detail-media").classList.contains("is-zoomed"));
  });
}

revealItems(document.querySelectorAll(".line-cover, .line-intro"));

void commercialRequest.then(settings => {
  if (!settings) return;
  whatsapp = settings.whatsapp;
  const quote = find("commercial-whatsapp");
  const existing = new URL(quote.href);
  existing.pathname = "/" + whatsapp;
  quote.href = existing.href;
  find("commercial-address").textContent = settings.address + " · Pedido mínimo de " + settings.minimum_order + " peças";
  find("commercial-email").href = "mailto:" + settings.email;
  find("commercial-instagram").href = "https://www.instagram.com/" + encodeURIComponent(settings.instagram) + "/";
  find("commercial-text").textContent = settings.commercial_text;
  find("commercial-text").hidden = !settings.commercial_text;
  if (selectionDialog.open) renderSelection();
});

function setupGallery(product) {
  const image = find("detail-image");
  const media = find("detail-media");
  const controls = find("gallery-controls");
  let index = 0;
  let start;
  async function showPhoto(next) {
    if (next < 0 || next >= product.paths.length) return;
    index = next;
    setZoom(false);
    image.removeAttribute("src");
    const label = (next + 1) + " de " + product.paths.length;
    image.alt = product.title + " · foto " + label;
    find("gallery-position").textContent = label;
    find("gallery-previous").disabled = next === 0;
    find("gallery-next").disabled = next === product.paths.length - 1;
    find("gallery-feedback").hidden = false;
    find("gallery-feedback").textContent = "Carregando foto…";
    const path = product.paths[next];
    try {
      const url = (await signPhotos([path])).get(path);
      if (!url) throw new Error();
      if (index !== next) return;
      image.src = url;
      find("gallery-feedback").hidden = true;
    } catch {
      if (index === next) find("gallery-feedback").textContent = "Não foi possível carregar esta foto.";
    }
  }
  controls.hidden = product.paths.length < 2;
  find("gallery-previous").addEventListener("click", () => showPhoto(index - 1));
  find("gallery-next").addEventListener("click", () => showPhoto(index + 1));
  media.addEventListener("keydown", event => {
    if (media.classList.contains("is-zoomed") || product.paths.length < 2) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    void showPhoto(index + (event.key === "ArrowRight" ? 1 : -1));
  });
  media.classList.toggle("has-gallery", product.paths.length > 1);
  media.addEventListener("touchstart", event => {
    const touch = event.touches[0];
    start = event.touches.length === 1 && !media.classList.contains("is-zoomed") ? [touch.clientX, touch.clientY] : null;
  }, { passive: true });
  media.addEventListener("touchend", event => {
    if (!start) return;
    const touch = event.changedTouches[0];
    const x = touch.clientX - start[0];
    const y = touch.clientY - start[1];
    start = null;
    if (Math.abs(x) >= 48 && Math.abs(x) > Math.abs(y) * 1.5) void showPhoto(index + (x < 0 ? 1 : -1));
  }, { passive: true });
  media.addEventListener("touchcancel", () => { start = null; }, { passive: true });
  void showPhoto(0);
}

function setZoom(zoomed) {
  const media = find("detail-media");
  media.classList.toggle("is-zoomed", zoomed);
  media.scrollTo(0, 0);
  const control = find("detail-zoom");
  control.setAttribute("aria-pressed", String(zoomed));
  control.textContent = zoomed ? "Reduzir imagem" : "Ampliar imagem";
}
