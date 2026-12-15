import { createClient } from "@supabase/supabase-js";
import { projectUrl, publishableKey } from "./supabase-config.js";

const client = createClient(projectUrl, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
const bucket = client.storage.from("liga-media");
const signed = new Map();

export async function loadCatalogStructure() {
  async function read(table, columns, keys) {
    const rows = [];
    for (let offset = 0; ; ) {
      let query = client.from(table).select(columns);
      for (const key of keys) query = query.order(key);
      const { data, error } = await query.range(offset, offset + 199);
      if (error) throw error;
      if (!data.length) return rows;
      rows.push(...data);
      offset += data.length;
    }
  }
  const [segments, categories, banners] = await Promise.all([
    read("liga_segments", "slug,name,description,cover_x,cover_y,banner_x,banner_y,cover:liga_images!liga_segments_cover_id_fkey(object_path)", ["sort_order", "slug"]),
    read("liga_categories", "segment_slug,slug,name", ["segment_slug", "sort_order", "slug"]),
    read("liga_banners", "slug,placement,segment_slug,image_x,image_y,image:liga_images!liga_banners_image_id_fkey(object_path)", ["sort_order", "slug"])
  ]);
  const bySegment = new Map();
  for (const category of categories) {
    if (!bySegment.has(category.segment_slug)) bySegment.set(category.segment_slug, new Map());
    bySegment.get(category.segment_slug).set(category.slug, category.name);
  }
  return {
    segments: segments.map(row => ({ ...row, id: row.slug, categories: Object.fromEntries(bySegment.get(row.slug) ?? []) })),
    banners
  };
}

export async function loadCommercialSettings() {
  const { data, error } = await client.from("liga_settings")
    .select("whatsapp,instagram,email,address,minimum_order,commercial_text").eq("id", true).maybeSingle();
  if (error) throw error;
  return data;
}

export async function signPhotos(paths) {
  const now = Date.now();
  const missing = [...new Set(paths)].filter(path => !signed.has(path) || signed.get(path).until <= now);
  if (missing.length) {
    const { data, error } = await bucket.createSignedUrls(missing, 300);
    if (error) throw error;
    for (const image of data ?? []) {
      if (image.signedUrl) signed.set(image.path, { url: image.signedUrl, until: now + 240_000 });
    }
  }
  return new Map(paths.map(path => [path, signed.get(path)?.url]));
}

export async function loadPublishedProducts(segments) {
  const products = [];
  for (let offset = 0; ; ) {
    const { data, error } = await client.from("liga_products")
      .select("id,title,description,reference_code,segment_slug,category_slug,photos:liga_product_images(is_primary,sort_order,photo:liga_images!liga_product_images_image_id_fkey(object_path))")
      .eq("is_published", true).order("sort_order").order("id").range(offset, offset + 99);
    if (error) throw error;
    if (!data.length) break;
    products.push(...data);
    offset += data.length;
  }
  const catalog = [];
  for (const row of products) {
    const segment = segments.find(item => item.id === row.segment_slug);
    const type = segment && Object.hasOwn(segment.categories, row.category_slug) ? segment.categories[row.category_slug] : null;
    if (!type) continue;
    const photos = row.photos.filter(item => item.photo)
      .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
    if (!photos.length) continue;
    catalog.push({
      id: row.id, title: row.title, description: row.description, reference: row.reference_code ?? row.id,
      segment: row.segment_slug, type, paths: photos.map(item => item.photo.object_path)
    });
  }
  return catalog;
}
