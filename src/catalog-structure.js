import editorial from "./editorial.json";
import { signPhotos } from "./public-products.js";

const original = new Map(editorial.segments.map(item => [item.id, item]));
const find = id => document.getElementById(id);

export function segmentUrl(root, id) {
  return original.has(id)
    ? root + "segmentos/" + id + "/index.html"
    : root + "segmentos/index.html?segmento=" + encodeURIComponent(id);
}

function imageNode(url, position, className, eager = false) {
  const image = document.createElement(url ? "img" : "span");
  image.className = className + (url ? "" : " photo-placeholder");
  if (url) {
    image.src = url;
    image.alt = "";
    image.loading = eager ? "eager" : "lazy";
    if (eager) image.fetchPriority = "high";
    image.style.setProperty("--position", position);
  } else image.setAttribute("aria-hidden", "true");
  return image;
}

const position = (x, y) => x + "% " + y + "%";
const fileUrl = (root, file) => file ? root + "assets/editorial/" + file : "";

export function applyCatalogStructure(structure, root, segmentId) {
  const active = structure.segments.find(item => item.id === segmentId);
  const nav = document.querySelector("#nav-menu .nav-panel");
  for (const link of [...nav.children].slice(2)) link.remove();
  for (const segment of structure.segments) {
    const link = document.createElement("a");
    link.href = segmentUrl(root, segment.id);
    link.textContent = segment.name;
    if (segment.id === segmentId) link.setAttribute("aria-current", "page");
    nav.append(link);
  }

  const segmentPage = document.querySelector(".segment");
  if (segmentPage && !active) {
    segmentPage.hidden = true;
    let status = find("segment-status");
    if (!status) {
      status = document.createElement("p");
      status.className = "shell";
      status.setAttribute("role", "status");
      segmentPage.before(status);
    }
    status.textContent = "Este segmento está indisponível.";
  } else if (segmentPage && active) {
    find("segment-title").textContent = active.name;
    segmentPage.querySelector(".breadcrumb [aria-current]").textContent = active.name;
    segmentPage.querySelector(".segment-heading p:last-child").textContent = active.description;
    document.title = active.name + " | LIGA Catalog";
    segmentPage.hidden = false;
    if (find("segment-status")) find("segment-status").hidden = true;
  }

  const grid = document.querySelector(".line-grid");
  const banners = structure.banners;
  const jobs = [];
  if (grid) {
    const existing = new Map([...grid.querySelectorAll(".line-cover")].map(link => [link.getAttribute("href"), link]));
    grid.replaceChildren(...structure.segments.map(segment => {
      const href = segmentUrl(root, segment.id);
      const item = original.get(segment.id);
      const link = existing.get(href) ?? document.createElement("a");
      link.className = "line-cover" + (segment.id === "acessorios" ? " line-wide" : "");
      link.href = href;
      const media = link.querySelector(".cover-media") ?? document.createElement("div");
      media.className = "cover-media";
      const current = media.firstElementChild;
      if (current) current.style.setProperty("--position", position(segment.cover_x, segment.cover_y));
      else media.append(imageNode(fileUrl(root, item?.image), position(segment.cover_x, segment.cover_y), "cover-photo"));
      const label = document.createElement("span");
      label.className = "cover-label";
      label.textContent = segment.name;
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      label.append(arrow);
      link.replaceChildren(media, label);
      const path = segment.cover?.object_path;
      if (path) jobs.push([path, url => media.replaceChildren(imageNode(url, position(segment.cover_x, segment.cover_y), "cover-photo"))]);
      return link;
    }));
  }

  if (segmentPage && active) {
    const banner = banners.find(item => item.placement === "segment-banner" && item.segment_slug === segmentId);
    const current = segmentPage.querySelector(".segment-photo");
    const initial = original.get(segmentId);
    if (current.tagName !== "IMG" && (initial || active.cover?.object_path)) {
      current.replaceWith(imageNode(fileUrl(root, initial?.image), position(active.banner_x, active.banner_y), "segment-photo", true));
    }
    const path = banner?.image?.object_path ?? (!initial && active.cover?.object_path);
    if (path) jobs.push([path, url => {
      const photo = segmentPage.querySelector(".segment-photo");
      const point = banner ? position(banner.image_x, banner.image_y) : position(active.cover_x, active.cover_y);
      photo.replaceWith(imageNode(url, point, "segment-photo", true));
    }]);
  }

  const hero = document.querySelector(".hero-photo");
  if (hero?.tagName === "IMG") {
    const desktop = banners.find(item => item.slug === "home-hero")
      ?? banners.find(item => item.placement === "home-hero" && item.slug !== "home-hero-mobile");
    const mobile = banners.find(item => item.slug === "home-hero-mobile");
    if (desktop?.image?.object_path) jobs.push([desktop.image.object_path, url => {
      hero.src = url;
      hero.style.setProperty("--position", position(desktop.image_x, desktop.image_y));
    }]);
    if (mobile?.image?.object_path) jobs.push([mobile.image.object_path, url => {
      const picture = document.createElement("picture");
      const source = document.createElement("source");
      source.media = "(max-width: 43rem)";
      source.srcset = url;
      hero.style.setProperty("--mobile-position", position(mobile.image_x, mobile.image_y));
      hero.replaceWith(picture);
      picture.append(source, hero);
    }]);
  }

  void (async () => {
    for (let index = 0; index < jobs.length; index += 100) {
      const batch = jobs.slice(index, index + 100);
      const urls = await signPhotos(batch.map(([path]) => path));
      for (const [path, apply] of batch) if (urls.get(path)) apply(urls.get(path));
    }
  })().catch(() => { /* The local editorial image remains available. */ });
}
