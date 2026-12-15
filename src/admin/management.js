import { action, allRows, field, imageEditor, node, unwrap } from "./management-ui.js";
import editorial from "../editorial.json";

const fallbackCovers = new Map(editorial.segments.map(item => [item.id, item.image]));
const fallbackImage = name => name && "../assets/editorial/" + name;
const slugify = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
const imageEmbed = "image:liga_images!liga_banners_image_id_fkey(object_path)";
const segmentsQuery = client => allRows(client, "liga_segments", "*,cover:liga_images!liga_segments_cover_id_fkey(object_path)", ["sort_order", "slug"]);

export function mountManagement(client, navigate) {
  const card = document.getElementById("management-card");
  const output = document.getElementById("management-content");
  const notice = document.getElementById("management-notice");
  const dialog = document.getElementById("management-dialog");
  const editor = document.getElementById("management-editor");
  let current;
  let ticket = 0;
  let locked = false;
  let dispose;

  function message(text, tone = "neutral") {
    notice.hidden = !text;
    notice.dataset.tone = tone;
    notice.textContent = text;
  }

  function explain(error) {
    if (error.code === "23503") return "Este item tem produtos vinculados. Transfira os produtos para outro item antes de excluir.";
    if (error.code === "23505") return "Já existe um item com esse identificador. Use outro nome ou identificador.";
    if (error.code === "42501") return "Sua conta não tem permissão para concluir esta ação.";
    if (["42P01", "42703", "PGRST205", "PGRST204"].includes(error.code)) return "Esta função será habilitada após a atualização 007 no Supabase.";
    return error instanceof Error ? error.message : "Não foi possível concluir a operação. Confira os dados e tente novamente.";
  }

  function open(title, build) {
    const form = node("form", null, { className: "management-form" });
    const status = node("p", null, { className: "notice", role: "status", hidden: true });
    const progress = (text, tone = "neutral") => {
      status.textContent = text;
      status.hidden = !text;
      status.dataset.tone = tone;
    };
    const submit = build(form, cleanup => { dispose = cleanup; });
    const fields = node("div", null, { className: "management-fields" });
    fields.append(...form.children);
    const controls = node("div", null, { className: "draft-actions" });
    const cancel = action("Cancelar", () => dialog.close());
    controls.append(cancel, node("button", "Salvar", { type: "submit", className: "primary" }));
    form.append(fields, status, controls);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (locked) return;
      const data = new FormData(form);
      locked = true;
      controls.querySelectorAll("button").forEach(button => { button.disabled = true; });
      progress("Salvando…");
      try {
        await submit(data, progress);
        locked = false;
        dialog.close();
        await load(current, "Alterações salvas.");
      } catch (error) {
        progress(explain(error), "error");
      } finally {
        locked = false;
        controls.querySelectorAll("button").forEach(button => { button.disabled = false; });
      }
    });
    document.getElementById("management-dialog-title").textContent = title;
    editor.replaceChildren(form);
    dialog.showModal();
  }
  dialog.addEventListener("cancel", event => { if (locked) event.preventDefault(); });
  dialog.addEventListener("close", () => { dispose?.(); dispose = undefined; });

  async function mutate(request, success) {
    if (locked) return;
    locked = true;
    message("Atualizando…");
    try {
      unwrap(await request());
      await load(current, success);
    } catch (error) {
      message(explain(error), "error");
    } finally {
      locked = false;
    }
  }

  function taxonomyEditor(segmentRows, row, isCategory, parent, nextOrder = 0) {
    open(row ? "Editar " + (isCategory ? "categoria" : "segmento") : (isCategory ? "Nova categoria" : "Novo segmento"), (form, cleanup) => {
      const name = field(form, "Título", "name", { required: true, maxLength: 120, value: row?.name ?? "" });
      const slug = field(form, "Identificador no endereço", "slug", { required: true, maxLength: 80, pattern: "[a-z0-9]+(-[a-z0-9]+)*", value: row?.slug ?? "", readOnly: Boolean(row) });
      if (!row) name.addEventListener("input", () => { slug.value = slugify(name.value); });
      if (isCategory) {
        const select = field(form, "Segmento", "segment_slug", { required: true, disabled: Boolean(row) }, "select");
        for (const segment of segmentRows) select.add(new Option(segment.name, segment.slug));
        select.value = row?.segment_slug ?? parent;
        const prefix = field(form, "Prefixo de referência", "reference_prefix", { required: true, pattern: "[A-Z0-9]{1,12}", maxLength: 12, value: row?.reference_prefix ?? "LIGA" });
        prefix.addEventListener("input", () => { prefix.value = prefix.value.toUpperCase(); });
      } else field(form, "Descrição", "description", { rows: 3, maxLength: 1000, value: row?.description ?? "" }, "textarea");
      field(form, "Ordem de exibição (menor primeiro)", "sort_order", { type: "number", min: 0, max: 100000, required: true, value: row?.sort_order ?? nextOrder });
      field(form, "Publicado", "published", { type: "checkbox", checked: row?.is_published ?? true }, "input");
      const image = isCategory ? null : imageEditor(client, form, {
        path: row?.cover?.object_path, x: row?.cover_x, y: row?.cover_y,
        fallback: fallbackImage(fallbackCovers.get(row?.slug))
      });
      if (image) cleanup(() => image.dispose());
      return async (data, progress) => {
        const values = { name: data.get("name").trim(), sort_order: Number(data.get("sort_order")), is_published: data.has("published") };
        if (!values.name) throw new Error("Informe um título.");
        if (isCategory) {
          values.reference_prefix = data.get("reference_prefix");
          if (!row) values.segment_slug = data.get("segment_slug");
        } else {
          values.description = data.get("description").trim();
          const cover = await image.upload(row?.cover_id ?? null, progress);
          Object.assign(values, { cover_id: cover.id, cover_x: cover.x, cover_y: cover.y });
        }
        const table = client.from(isCategory ? "liga_categories" : "liga_segments");
        if (!row) unwrap(await table.insert({ ...values, slug: data.get("slug") }).select("slug").single());
        else {
          let request = table.update(values).eq("slug", row.slug);
          if (isCategory) request = request.eq("segment_slug", row.segment_slug);
          unwrap(await request.select("slug").single());
        }
      };
    });
  }

  function taxonomyList(rows, segmentRows, isCategory, parent) {
    const fragment = document.createDocumentFragment();
    const nextOrder = rows.reduce((max, row) => Math.max(max, row.sort_order), -1) + 1;
    fragment.append(action(isCategory ? "Nova categoria" : "Novo segmento", () => taxonomyEditor(segmentRows, null, isCategory, parent, nextOrder), true));
    if (!rows.length) fragment.append(node("p", isCategory ? "Nenhuma categoria cadastrada neste segmento." : "Nenhum segmento cadastrado."));
    const list = node("ul", null, { className: "management-list" });
    for (const row of rows) {
      const item = node("li");
      const copy = node("div");
      copy.append(node("strong", row.name), node("small",
        (row.is_published ? "Publicado" : "Oculto") + " · Ordem " + row.sort_order
        + (isCategory && row.reference_prefix ? " · " + row.reference_prefix : "")));
      const table = isCategory ? "liga_categories" : "liga_segments";
      const scoped = query => {
        const match = query.eq("slug", row.slug);
        return isCategory ? match.eq("segment_slug", row.segment_slug) : match;
      };
      const actions = node("div", null, { className: "product-row-actions" });
      actions.append(
        action("Editar", () => taxonomyEditor(segmentRows, row, isCategory)),
        action(row.is_published ? "Ocultar" : "Publicar", () => mutate(
          () => scoped(client.from(table).update({ is_published: !row.is_published })).select("slug").single(),
          row.is_published ? "Item ocultado." : "Item publicado."
        )),
        action("Excluir", () => {
          const warning = isCategory ? "" : " As categorias e os banners internos desta linha também serão removidos.";
          if (!window.confirm("Excluir “" + row.name + "”?" + warning)) return;
          void mutate(() => scoped(client.from(table).delete()).select("slug").single(), "Item excluído.");
        })
      );
      item.append(copy, actions);
      list.append(item);
    }
    fragment.append(list);
    return fragment;
  }

  function bannerEditor(title, currentBanner, slug, placement, segmentSlug, fallback, format) {
    open(title, (form, cleanup) => {
      const image = imageEditor(client, form, {
        path: currentBanner?.image?.object_path, x: currentBanner?.image_x ?? (placement === "home-hero" ? 55 : 50),
        y: currentBanner?.image_y ?? (placement === "home-hero" ? 30 : 50), fallback, format
      });
      cleanup(() => image.dispose());
      return async (_, progress) => {
        const asset = await image.upload(currentBanner?.image_id, progress);
        if (!asset.id) throw new Error("Escolha uma imagem para salvar esta versão.");
        unwrap(await client.from("liga_banners").upsert({
          slug, placement, segment_slug: segmentSlug, image_id: asset.id,
          image_x: asset.x, image_y: asset.y, is_published: true
        }).select("slug").single());
      };
    });
  }

  function settings(data) {
    const fragment = document.createDocumentFragment();
    const form = node("form", null, { className: "management-form" });
    const labels = [
      ["WhatsApp com código do país e DDD", "whatsapp", { type: "tel", pattern: "[1-9][0-9]{9,14}" }],
      ["Usuário do Instagram, sem @", "instagram", { pattern: "[A-Za-z0-9_.]{1,30}" }],
      ["E-mail comercial", "email", { type: "email", maxLength: 254 }],
      ["Endereço ou cidade", "address", { maxLength: 240 }],
      ["Pedido mínimo em peças", "minimum_order", { type: "number", min: 1, max: 100000 }],
      ["Mensagem comercial", "commercial_text", { maxLength: 500 }]
    ];
    for (const [title, key, options] of labels) field(form, title, key, { ...options, value: data[key], required: key !== "commercial_text" });
    form.append(node("button", "Salvar configurações", { type: "submit", className: "primary" }));
    form.addEventListener("submit", event => {
      event.preventDefault();
      const changes = Object.fromEntries(new FormData(form));
      for (const key of Object.keys(changes)) changes[key] = changes[key].trim();
      changes.minimum_order = Number(changes.minimum_order);
      void mutate(() => client.from("liga_settings").update(changes).eq("id", true).select("id").single(), "Configurações salvas.");
    });
    fragment.append(form);
    return fragment;
  }
  async function load(section, success = "") {
    current = section;
    const request = ++ticket;
    card.hidden = !section;
    output.replaceChildren();
    if (!section) return;
    message("Carregando…");
    try {
      let content;
      if (section === "segments") {
        const segments = await segmentsQuery(client);
        content = taxonomyList(segments, segments, false);
      } else if (section === "categories") {
        const [segments, categories] = await Promise.all([
          segmentsQuery(client), allRows(client, "liga_categories", "*", ["segment_slug", "sort_order", "slug"])
        ]);
        content = document.createDocumentFragment();
        for (const segment of segments) {
          const group = node("section", null, { className: "management-group" });
          group.append(node("h2", segment.name), taxonomyList(categories.filter(row => row.segment_slug === segment.slug), segments, true, segment.slug));
          content.append(group);
        }
        if (!segments.length) content.append(node("p", "Cadastre um segmento antes de criar categorias."));
      } else if (section === "banners") {
        const [segments, banners] = await Promise.all([
          segmentsQuery(client), allRows(client, "liga_banners", "*," + imageEmbed, ["slug"])
        ]);
        content = document.createDocumentFragment();
        const home = node("section", null, { className: "management-group" });
        home.append(node("h2", "Capa principal"));
        for (const [device, slug, format] of [["Desktop", "home-hero", "wide"], ["Mobile", "home-hero-mobile", "mobile"]]) {
          home.append(action(device, () => bannerEditor("Capa principal · " + device, banners.find(row => row.slug === slug), slug, "home-hero", null, fallbackImage(editorial.hero.image), format)));
        }
        content.append(home);
        for (const segment of segments) {
          const group = node("section", null, { className: "management-group" });
          const slug = "segment-banner-" + segment.slug;
          group.append(node("h2", segment.name),
            action("Editar capa", () => taxonomyEditor(segments, segment, false)),
            action("Editar banner interno", () => bannerEditor("Banner · " + segment.name,
              banners.find(row => row.segment_slug === segment.slug), banners.find(row => row.segment_slug === segment.slug)?.slug ?? slug,
              "segment-banner", segment.slug, fallbackImage(fallbackCovers.get(segment.slug)), "wide")));
          content.append(group);
        }
      } else if (section === "settings") {
        content = settings(unwrap(await client.from("liga_settings").select("*").eq("id", true).single()));
      } else {
        const readCount = async (table, filter = query => query) => {
          const result = await filter(client.from(table).select("*", { count: "exact", head: true }));
          unwrap(result);
          return result.count;
        };
        const [published, drafts, segments, categories, recent] = await Promise.all([
          readCount("liga_products", q => q.eq("is_published", true)),
          readCount("liga_products", q => q.eq("is_published", false).eq("is_hidden", false)),
          readCount("liga_segments"), readCount("liga_categories"),
          client.from("liga_products").select("title,reference_code,is_published,is_hidden").order("created_at", { ascending: false, nullsFirst: false }).order("id").limit(5)
        ]);
        content = document.createDocumentFragment();
        const stats = node("div", null, { className: "management-stats" });
        for (const [label, count] of [["Publicados", published], ["Rascunhos", drafts], ["Segmentos", segments], ["Categorias", categories]]) {
          const tile = node("div");
          tile.append(node("strong", String(count)), node("span", label));
          stats.append(tile);
        }
        content.append(stats, node("h2", "Produtos recentes"));
        const rows = unwrap(recent);
        if (!rows.length) content.append(node("p", "Nenhum produto cadastrado."));
        for (const item of rows) content.append(node("p", item.title + (item.reference_code ? " · " + item.reference_code : "")));
        const shortcuts = node("div", null, { className: "product-row-actions management-shortcuts" });
        for (const [key, label] of [["products", "Gerenciar produtos"], ["segments", "Gerenciar segmentos"], ["banners", "Alterar banners"]]) {
          shortcuts.append(action(label, () => navigate(key)));
        }
        content.append(shortcuts);
      }
      if (request !== ticket) return;
      output.replaceChildren(content);
      message(success, "success");
    } catch (error) {
      if (request === ticket) message(explain(error), "error");
    }
  }
  return load;
}
