import { optimizePhoto } from "./product-draft.js";

export function node(tag, text, props = {}) {
  return Object.assign(document.createElement(tag), props, text == null ? {} : { textContent: text });
}

export function action(text, handler, primary = false) {
  const button = node("button", text, { type: "button", className: primary ? "primary" : "secondary" });
  button.addEventListener("click", handler);
  return button;
}

export function field(form, title, name, props = {}, tag = "input") {
  const input = node(tag, null, { name, ...props });
  const label = node("label", title);
  label.append(input);
  form.append(label);
  return input;
}

export function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export async function allRows(client, table, columns, sort) {
  const rows = [];
  for (let offset = 0; ; ) {
    let query = client.from(table).select(columns);
    for (const key of sort) query = query.order(key);
    const page = unwrap(await query.range(offset, offset + 199));
    if (!page.length) return rows;
    rows.push(...page);
    offset += page.length;
  }
}

export function imageEditor(client, form, { path, x = 50, y = 50, fallback, format = "cover" } = {}) {
  const photo = field(form, "Substituir imagem", "photo", { type: "file", accept: "image/jpeg,image/png,image/webp,image/avif" });
  const position = node("div", null, { className: "position-fields" });
  const horizontal = field(position, "Posição horizontal (%)", "photo_x", { type: "number", required: true, min: 0, max: 100, value: x });
  const vertical = field(position, "Posição vertical (%)", "photo_y", { type: "number", required: true, min: 0, max: 100, value: y });
  form.append(position);
  const preview = node("img", null, { className: "asset-preview asset-" + format, alt: "Pré-visualização do enquadramento", hidden: true });
  form.append(preview);
  const bucket = client.storage.from("liga-media");
  let objectUrl;
  let version = 0;
  function display(url) {
    preview.hidden = !url;
    if (url) preview.src = url;
    preview.style.objectPosition = horizontal.value + "% " + vertical.value + "%";
  }
  display(fallback);
  if (path) void bucket.createSignedUrl(path, 3600).then(({ data }) => {
    if (!version && data?.signedUrl) display(data.signedUrl);
  });
  photo.addEventListener("change", () => {
    version++;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = photo.files[0] && URL.createObjectURL(photo.files[0]);
    if (objectUrl) display(objectUrl);
  });
  for (const input of [horizontal, vertical]) input.addEventListener("input", () => {
    preview.style.objectPosition = horizontal.value + "% " + vertical.value + "%";
  });

  return {
    dispose() { if (objectUrl) URL.revokeObjectURL(objectUrl); },
    async upload(imageId, progress) {
      const file = photo.files[0];
      if (file) {
        progress("Otimizando imagem…");
        let blob;
        try { blob = await optimizePhoto(file); }
        catch { throw new Error("Não foi possível preparar esta imagem. Escolha um arquivo válido de até 5 MB após a otimização."); }
        progress("Enviando imagem…");
        const extension = blob.type === "image/webp" ? "webp" : "jpg";
        const object_path = "editorial/" + crypto.randomUUID() + "." + extension;
        unwrap(await bucket.upload(object_path, blob, { contentType: blob.type }));
        imageId = unwrap(await client.from("liga_images").insert({ object_path }).select("id").single()).id;
      }
      return { id: imageId, x: Number(horizontal.value), y: Number(vertical.value) };
    }
  };
}
