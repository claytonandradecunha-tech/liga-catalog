// Adapter for the future public runtime. Calling it is opt-in. The current
// build never imports it and continues to use the local taxonomy.
export async function readPublishedCatalog({ projectUrl, publishableKey, signal, fetcher = fetch }) {
  const origin = new URL(projectUrl);
  if (origin.protocol !== "https:" || !publishableKey.startsWith("sb_publishable_")) {
    throw new Error("Informe uma URL HTTPS e uma chave publicável do Supabase.");
  }
  const sources = {
    segments: ["liga_segments", "sort_order,slug"],
    categories: ["liga_categories", "segment_slug,sort_order,slug"],
    products: ["liga_products", "segment_slug,sort_order,id"],
    images: ["liga_images", "id"],
    productImages: ["liga_product_images", "product_id,sort_order"],
    banners: ["liga_banners", "sort_order,slug"]
  };
  const pageSize = 200;
  const result = await Promise.all(Object.entries(sources).map(async ([key, [table, order]]) => {
    const rows = [];
    for (let offset = 0; ; ) {
      const url = new URL("/rest/v1/" + table, origin);
      url.search = new URLSearchParams({ order, limit: pageSize, offset }).toString();
      const response = await fetcher(url, {
        headers: { apikey: publishableKey, Accept: "application/json" },
        signal
      });
      if (!response.ok) throw new Error("Falha ao ler " + table + " (HTTP " + response.status + ").");
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error("Resposta inválida para " + table + ".");
      if (!page.length) return [key, rows];
      rows.push(...page);
      offset += page.length;
    }
  }));
  return Object.fromEntries(result);
}
