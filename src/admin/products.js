import { mountProductDraft } from "./product-draft.js";

const statusOf = product => product.is_published ? "published" : product.is_hidden ? "hidden" : "draft";
const labels = { draft: "Rascunho", published: "Publicado", hidden: "Oculto" };
const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function mountProducts(supabase) {
  const get = id => document.getElementById(id);
  const list = get("products-card");
  const form = get("draft-card");
  const notice = get("product-notice");
  const filters = ["search", "status", "segment", "category"].map(name => get("product-" + name));
  const [search, status, segment, category] = filters;
  const storage = supabase.storage.from("liga-media");
  const rows = get("product-rows");
  const editor = mountProductDraft(supabase, message => {
    void refresh(message);
  });
  let active = false;
  let editing = false;
  let busy = false;
  let products = [];
  let segments = [];
  let categories = [];
  let managementReady = false;

  function feedback(message, tone = "neutral") {
    notice.textContent = message;
    notice.dataset.tone = tone;
    notice.hidden = !message;
  }

  function show() {
    list.hidden = !active || editing;
    form.hidden = !active || !editing;
  }

  async function readAll(table, fields, order, secondaryOrder) {
    const result = [];
    for (let offset = 0; ; ) {
      let query = supabase.from(table).select(fields).order(order);
      if (secondaryOrder) query = query.order(secondaryOrder);
      const { data, error } = await query.range(offset, offset + 199);
      if (error) throw error;
      if (!data.length) return result;
      result.push(...data);
      offset += data.length;
    }
  }

  function setOptions(select, items, placeholder) {
    const previous = select.value;
    select.replaceChildren(new Option(placeholder, ""), ...items.map(item => new Option(item.name, item.value)));
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  const categoryKey = entry => entry.segment_slug + "/" + (entry.category_slug ?? entry.slug);

  function categoryOptions() {
    setOptions(category, categories.filter(item => !segment.value || item.segment_slug === segment.value)
      .map(item => ({ name: segment.value ? item.name : item.name + " · " + segmentName(item.segment_slug),
        value: categoryKey(item) })), "Todas");
  }

  const segmentName = slug => segments.find(item => item.slug === slug)?.name ?? slug;

  function button(label, action, requiresMigration = false) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "secondary";
    node.textContent = label;
    node.disabled = busy || (requiresMigration && !managementReady);
    node.addEventListener("click", action);
    return node;
  }

  function render() {
    const query = normalize(search.value.trim());
    const filtered = products.filter(product =>
      normalize(product.title + " " + (product.reference_code ?? "")).includes(query)
      && (!status.value || statusOf(product) === status.value)
      && (!segment.value || product.segment_slug === segment.value)
      && (!category.value || categoryKey(product) === category.value));
    rows.replaceChildren();
    for (const product of filtered) {
      const row = rows.insertRow();
      const thumb = row.insertCell();
      const primary = product.photos.find(photo => photo.primary) ?? product.photos[0];
      if (primary?.url) {
        const image = new Image(56, 56);
        image.src = primary.url;
        image.alt = "";
        image.loading = "lazy";
        thumb.append(image);
      } else thumb.textContent = "—";
      const name = row.insertCell();
      const title = document.createElement("strong");
      title.textContent = product.title;
      const reference = document.createElement("small");
      reference.textContent = product.reference_code ?? "Sem referência";
      name.append(title, reference);
      row.insertCell().textContent = segmentName(product.segment_slug) + " · "
        + (categories.find(item => categoryKey(item) === categoryKey(product))?.name ?? product.category_slug);
      const badge = document.createElement("span");
      badge.className = "product-status";
      badge.dataset.status = statusOf(product);
      badge.textContent = labels[badge.dataset.status];
      row.insertCell().append(badge);
      const actions = document.createElement("div");
      actions.className = "product-row-actions";
      actions.append(
        button("Editar", () => open(product), true),
        button("Pré-visualizar", () => open(product, true)),
        button(product.is_published ? "Ocultar" : "Publicar", () => changeProduct(product, false), true),
        button("Excluir", () => changeProduct(product, true), true)
      );
      row.insertCell().append(actions);
    }
    if (!filtered.length) {
      const cell = rows.insertRow().insertCell();
      cell.colSpan = 5;
      cell.textContent = products.length ? "Nenhum produto corresponde aos filtros." : "Nenhum produto cadastrado.";
    }
  }

  async function refresh(success = "") {
    if (busy) return;
    editing = false;
    show();
    busy = true;
    get("product-new").disabled = true;
    render();
    feedback("Carregando produtos…");
    try {
      const productFields = "id,title,reference_code,description,segment_slug,category_slug,is_published";
      const recordsQuery = readAll("liga_products", productFields + ",is_hidden", "id")
        .then(records => ({ records, ready: true }))
        .catch(async error => {
          if (error.code !== "42703") throw error;
          return { records: await readAll("liga_products", productFields, "id"), ready: false };
        });
      const [nextSegments, nextCategories, { records, ready }, links] = await Promise.all([
        readAll("liga_segments", "slug,name,is_published", "slug"),
        readAll("liga_categories", "segment_slug,slug,name,is_published", "segment_slug", "slug"),
        recordsQuery,
        readAll("liga_product_images", "product_id,is_primary,photo:liga_images!liga_product_images_image_id_fkey(id,object_path)", "product_id", "sort_order")
      ]);
      const photosByProduct = new Map();
      for (const link of links) {
        if (!link.photo) continue;
        const collection = photosByProduct.get(link.product_id) ?? [];
        collection.push({ id: link.photo.id, path: link.photo.object_path, primary: link.is_primary });
        photosByProduct.set(link.product_id, collection);
      }
      const photos = [...photosByProduct.values()].map(items => items.find(photo => photo.primary) ?? items[0]);
      let missingPhotos = false;
      for (let index = 0; index < photos.length; index += 100) {
        const batch = photos.slice(index, index + 100);
        const { data, error } = await storage.createSignedUrls(batch.map(photo => photo.path), 3600);
        const urls = new Map(data?.map(row => [row.path, row.signedUrl]));
        for (const photo of batch) photo.url = urls.get(photo.path);
        missingPhotos ||= Boolean(error || batch.some(photo => !photo.url));
      }
      segments = nextSegments;
      categories = nextCategories;
      managementReady = ready;
      products = records.map(product => ({ ...product, photos: photosByProduct.get(product.id) ?? [] }))
        .sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
      setOptions(segment, segments.map(item => ({ ...item, value: item.slug })), "Todos");
      categoryOptions();
      const message = [success,
        missingPhotos && "Algumas fotos não puderam ser carregadas.",
        !ready && "Edição, publicação, ocultação e exclusão serão habilitadas após a atualização do Supabase."
      ].filter(Boolean).join(" ");
      feedback(message, missingPhotos ? "error" : ready ? "success" : "neutral");
    } catch (error) {
      const message = "Não foi possível carregar os produtos. Reabra a seção para tentar novamente.";
      feedback([success, message].filter(Boolean).join(" "), "error");
    } finally {
      busy = false;
      get("product-new").disabled = false;
      render();
    }
  }

  async function open(product, previewOnly = false) {
    if (busy || editor.isBusy()) return;
    if (product?.photos.some(photo => !photo.url)) {
      busy = true;
      render();
      get("product-new").disabled = true;
      feedback("Carregando fotos do produto…");
      try {
        const { data, error } = await storage.createSignedUrls(product.photos.map(photo => photo.path), 3600);
        if (error) throw error;
        const urls = new Map(data.map(row => [row.path, row.signedUrl]));
        for (const photo of product.photos) photo.url = urls.get(photo.path);
        feedback(product.photos.some(photo => !photo.url) ? "Algumas fotos não puderam ser carregadas." : "");
      } catch {
        feedback("Não foi possível carregar as fotos. Tente abrir o produto novamente.", "error");
        return;
      } finally {
        busy = false;
        get("product-new").disabled = false;
        render();
      }
    }
    editing = !previewOnly;
    show();
    await editor.open(product, previewOnly);
    if (!previewOnly) get("draft-title").scrollIntoView({ block: "nearest" });
  }

  async function changeProduct(product, remove) {
    if (busy) return;
    const publish = !product.is_published;
    if (remove && !window.confirm("Excluir “" + product.title + "” permanentemente do catálogo?")) return;
    if (!remove && publish && (!product.photos.some(photo => photo.primary && photo.url)
      || !segments.find(item => item.slug === product.segment_slug)?.is_published
      || !categories.find(item => categoryKey(item) === categoryKey(product))?.is_published)) {
      feedback("Para publicar, o produto precisa de uma foto principal disponível e de um segmento e categoria publicados.", "error");
      return;
    }
    busy = true;
    render();
    get("product-new").disabled = true;
    feedback(remove ? "Excluindo produto…" : publish ? "Publicando produto…" : "Ocultando produto…");
    let success;
    try {
      const table = supabase.from("liga_products");
      const query = remove ? table.delete() : table.update({ is_published: publish, is_hidden: !publish });
      const { data, error } = await query.eq("id", product.id).select("id").single();
      if (error || !data) throw error ?? new Error();
      success = remove ? "Produto excluído." : publish ? "Produto publicado no catálogo." : "Produto ocultado.";
    } catch (error) {
      const message = error.code === "42501" ? "Sua conta não tem permissão para alterar este produto."
        : error.code === "PGRST116" ? "O produto não está mais disponível para alteração. Reabra a seção Produtos."
        : error.code === "42703" || error.code === "PGRST204" ? "A publicação precisa da atualização 006 no Supabase."
        : "Não foi possível concluir a alteração. Confira a conexão e tente novamente.";
      feedback(message, "error");
    } finally {
      busy = false;
      get("product-new").disabled = false;
      render();
    }
    if (success) await refresh(success);
  }

  get("product-new").addEventListener("click", () => open());
  get("product-back").addEventListener("click", () => { editing = false; show(); get("product-new").focus(); });
  for (const filter of filters) filter.addEventListener(filter === search ? "input" : "change", () => {
    if (filter === segment) categoryOptions();
    render();
  });

  return visible => {
    active = visible;
    show();
    if (active && !editing) void refresh();
  };
}
