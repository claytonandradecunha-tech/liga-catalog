import { readFileSync } from "node:fs";

const read = file => JSON.parse(readFileSync(new URL("../src/" + file, import.meta.url), "utf8"));
const taxonomy = read("taxonomy.json");
const descriptions = new Map(read("editorial.json").segments.map(item => [item.id, item.description]));
const literal = value => "'" + value.replaceAll("'", "''") + "'";

const segments = taxonomy.map(({ id, name }, index) =>
  "(" + [id, name, descriptions.get(id)].map(literal).join(", ") + ", " + index + ", true)"
);
const categories = taxonomy.flatMap(({ id, categories }) =>
  Object.entries(categories).map(([slug, name], index) =>
    "(" + [id, slug, name].map(literal).join(", ") + ", " + index + ", true)"
  )
);
console.log([
  "-- Taxonomia inicial. Gerado por scripts/print-taxonomy-sql.mjs.",
  "begin;",
  "insert into public.liga_segments (slug, name, description, sort_order, is_published) values",
  segments.join(",\n"),
  "on conflict (slug) do nothing;",
  "insert into public.liga_categories (segment_slug, slug, name, sort_order, is_published) values",
  categories.join(",\n"),
  "on conflict (segment_slug, slug) do nothing;",
  "commit;"
].join("\n"));
