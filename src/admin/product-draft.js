const bucket = "liga-media";
const maxPhotos = 12;

export async function optimizePhoto(file) {
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif"];
  if (!allowed.includes(file.type)) throw new Error("Escolha arquivos JPEG, PNG, WebP ou AVIF.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encode = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
    let blob = await encode("image/webp", .88);
    if (blob?.type !== "image/webp") blob = await encode("image/jpeg", .9);
    if (!blob || blob.size > 5_000_000) throw new Error("A foto não pôde ser preparada dentro do limite de 5 MB.");
    return blob;
  } finally {
    bitmap.close();
  }
}

export function mountProductDraft(supabase, onSaved) {
  const get = id => document.getElementById(id);
  const form = get("draft-form");
  const list = get("draft-photos");
  const drop = get("photo-drop");
  const input = get("draft-files");
  const message = get("draft-notice");
  const preview = get("draft-preview");
  const save = get("draft-save");
  const segment = form.elements.segment;
  const category = form.elements.category;
  let taxonomy;
  let photos = [];
  let mainId;
  let draftId = crypto.randomUUID();
  let busy = false;
  let storageReady = false;
  let editing = false;
  let existingReference = "";

  function showMessage(text, tone = "neutral") {
    message.textContent = text;
    message.dataset.tone = tone;
    message.hidden = !text;
  }

  function setBusy(value) {
    busy = value;
    for (const element of form.elements) element.disabled = value;
    get("product-back").disabled = value;
    save.disabled = value || !storageReady || !photos.length;
  }

  function move(id, to) {
    const from = photos.findIndex(photo => photo.id === id);
    if (busy || from < 0 || to < 0 || to >= photos.length || from === to) return;
    const [photo] = photos.splice(from, 1);
    photos.splice(to, 0, photo);
    render();
  }

  function button(label, action) {
    const node = document.createElement("button");
    node.className = "secondary";
    node.type = "button";
    node.textContent = label;
    node.addEventListener("click", action);
    return node;
  }

  function render() {
    list.replaceChildren(...photos.map((photo, index) => {
      const item = document.createElement("li");
      item.draggable = true;
      item.addEventListener("dragstart", event => {
        if (busy) return event.preventDefault();
        event.dataTransfer.setData("text/plain", photo.id);
      });
      item.addEventListener("dragover", event => event.preventDefault());
      item.addEventListener("drop", event => {
        event.preventDefault();
        move(event.dataTransfer.getData("text/plain"), index);
      });
      const image = new Image();
      image.src = photo.url;
      image.alt = "Foto " + (index + 1);
      const main = button(photo.id === mainId ? "Foto principal" : "Tornar principal", () => {
        mainId = photo.id;
        render();
        list.children[index].querySelector("button").focus();
      });
      main.setAttribute("aria-pressed", String(photo.id === mainId));
      const order = document.createElement("div");
      order.className = "photo-actions";
      const up = button("Mover para trás", () => move(photo.id, index - 1));
      const down = button("Mover para frente", () => move(photo.id, index + 1));
      const remove = button("Remover", () => {
        URL.revokeObjectURL(photo.url);
        photos.splice(index, 1);
        if (mainId === photo.id) mainId = photos[0]?.id;
        render();
        input.focus();
      });
      up.disabled = index === 0;
      down.disabled = index === photos.length - 1;
      order.append(up, down, remove);
      item.append(image, main, order);
      return item;
    }));
    save.disabled = busy || !storageReady || !photos.length;
  }

  async function addFiles(files) {
    if (busy || !files.length) return;
    if (files.length + photos.length > maxPhotos) {
      showMessage("Você pode adicionar até 12 fotos por produto.", "error");
      return;
    }
    setBusy(true);
    showMessage("Preparando as fotos…");
    const rejected = [];
    try {
      for (const file of files) {
        try {
          const blob = await optimizePhoto(file);
          photos.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
        } catch {
          rejected.push(file.name);
        }
      }
      mainId ??= photos[0]?.id;
      showMessage(rejected.length ? "Não foi possível preparar: " + rejected.join(", ") + "." : "", "error");
    } finally {
      input.value = "";
      setBusy(false);
      render();
    }
  }

  input.addEventListener("change", () => addFiles([...input.files]));
  drop.addEventListener("dragover", event => event.preventDefault());
  drop.addEventListener("drop", event => {
    event.preventDefault();
    addFiles([...event.dataTransfer.files]);
  });

  function syncCategories() {
    const available = taxonomy?.categories.filter(row => row.segment_slug === segment.value) ?? [];
    category.replaceChildren(new Option("Escolha a categoria", ""), ...available.map(row => new Option(row.name, row.slug)));
  }
  function syncReference() {
    const type = taxonomy?.categories.find(row => row.segment_slug === segment.value && row.slug === category.value);
    form.elements.reference.value = existingReference || (type?.reference_prefix ?? "LIGA")
      + "-" + draftId.replaceAll("-", "").slice(0, 12).toUpperCase();
  }
  segment.addEventListener("change", () => { syncCategories(); syncReference(); });
  category.addEventListener("change", syncReference);

  get("draft-preview-open").addEventListener("click", () => {
    if (!form.reportValidity()) return;
    showPreview();
  });

  function showPreview() {
    get("draft-preview-title").textContent = form.elements.title.value.trim();
    get("draft-preview-category").textContent = [segment.selectedOptions[0]?.text, category.selectedOptions[0]?.text].filter(Boolean).join(" · ");
    get("draft-preview-description").textContent = form.elements.description.value.trim();
    const sorted = [...photos.filter(photo => photo.id === mainId), ...photos.filter(photo => photo.id !== mainId)];
    get("draft-preview-photos").replaceChildren(...sorted.map((photo, index) => {
      const item = document.createElement("li");
      const image = new Image();
      if (photo.url) image.src = photo.url;
      image.alt = index === 0 ? "Foto principal" : "Foto complementar " + index;
      item.append(image);
      return item;
    }));
    preview.showModal();
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !photos.length || !storageReady) return;
    const fields = new FormData(form);
    const title = fields.get("title").trim();
    if (!title) return showMessage("Informe o nome do produto.", "error");
    setBusy(true);
    try {
      const storage = supabase.storage.from(bucket);
      const paths = [];
      for (const [index, photo] of photos.entries()) {
        if (photo.path) {
          paths.push(photo.path);
          continue;
        }
        showMessage("Enviando foto " + (index + 1) + " de " + photos.length + "…");
        const extension = photo.blob.type === "image/webp" ? "webp" : "jpg";
        const path = "products/" + draftId + "/" + photo.id + "." + extension;
        if (!photo.uploaded) {
          const { error } = await storage.upload(path, photo.blob, { upsert: true, contentType: photo.blob.type });
          if (error) throw new Error("O envio de uma foto falhou. Tente salvar novamente.");
          photo.uploaded = true;
        }
        paths.push(path);
      }
      showMessage("Salvando os dados do produto…");
      const draft = {
        draft_id: draftId, draft_title: title, draft_reference: fields.get("reference").trim().toUpperCase(),
        draft_description: fields.get("description").trim(), draft_segment: fields.get("segment"),
        draft_category: fields.get("category"), photo_paths: paths,
        main_photo: photos.findIndex(photo => photo.id === mainId) + 1
      };
      const { data, error } = editing
        ? await supabase.rpc("liga_edit_product", {
          product_key: draftId, product_title: title, product_reference: draft.draft_reference,
          product_description: draft.draft_description, product_segment: draft.draft_segment,
          product_category: draft.draft_category, photo_paths: paths, main_photo: draft.main_photo
        })
        : await supabase.rpc("liga_create_product_draft", draft);
      if (error?.code === "23505") throw new Error("Esse código de referência já está em uso.");
      if (error || data !== draftId) throw new Error("O rascunho não foi confirmado. Tente salvar novamente.");
      for (const photo of photos) URL.revokeObjectURL(photo.url);
      photos = [];
      mainId = undefined;
      draftId = crypto.randomUUID();
      form.reset();
      syncCategories();
      onSaved(editing ? "Alterações salvas." : "Rascunho salvo. Ele ainda não está visível no catálogo.");
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      setBusy(false);
      render();
    }
  });

  async function load() {
    if (busy) return;
    storageReady = false;
    setBusy(true);
    try {
      const [segments, categories, readiness] = await Promise.all([
        supabase.from("liga_segments").select("slug,name").order("sort_order"),
        supabase.from("liga_categories").select("*").order("sort_order"),
        supabase.from("liga_products").select("reference_code").limit(0)
      ]);
      if (segments.error || categories.error) throw new Error();
      taxonomy = { categories: categories.data };
      segment.replaceChildren(new Option("Escolha o segmento", ""), ...segments.data.map(row => new Option(row.name, row.slug)));
      syncCategories();
      storageReady = !readiness.error;
      if (!storageReady) showMessage("Você já pode preparar e visualizar o produto. O salvamento depende da atualização do banco.");
    } catch {
      showMessage("Não foi possível carregar os segmentos e as categorias. Reabra Produtos para tentar novamente.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function open(product, previewOnly = false) {
    await load();
    if (!storageReady) return;
    for (const photo of photos) URL.revokeObjectURL(photo.url);
    form.reset();
    editing = Boolean(product);
    draftId = product?.id ?? crypto.randomUUID();
    photos = product?.photos.map(photo => ({ ...photo })) ?? [];
    mainId = photos.find(photo => photo.primary)?.id ?? photos[0]?.id;
    form.elements.title.value = product?.title ?? "";
    existingReference = product?.reference_code ?? "";
    form.elements.reference.readOnly = true;
    form.elements.description.value = product?.description ?? "";
    segment.value = product?.segment_slug ?? "";
    syncCategories();
    category.value = product?.category_slug ?? "";
    syncReference();
    get("draft-title").textContent = editing ? "Editar produto" : "Novo produto";
    save.textContent = editing ? "Salvar alterações" : "Salvar rascunho";
    showMessage("");
    render();
    if (previewOnly) showPreview();
  }

  return { open, isBusy: () => busy };
}
