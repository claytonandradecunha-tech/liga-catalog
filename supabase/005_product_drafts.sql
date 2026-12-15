begin;

alter table public.liga_products
  add column description text not null default '' check (char_length(description) <= 4000),
  add column reference_code text unique check (reference_code ~ '^[A-Z0-9][A-Z0-9-]{0,39}$');

create function public.liga_create_product_draft(
  draft_id text, draft_title text, draft_reference text, draft_description text,
  draft_segment text, draft_category text, photo_paths text[], main_photo integer
)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  path_pattern text;
  photo_count integer := coalesce(cardinality(photo_paths), 0);
begin
  if not liga_private.is_admin() then
    raise exception 'Acesso administrativo obrigatório.' using errcode = '42501';
  end if;
  if draft_id is null or draft_id !~ '^[a-f0-9-]{36}$'
    or draft_reference is null or photo_count not between 1 and 12
    or main_photo is null or main_photo not between 1 and photo_count then
    raise exception 'Os dados do rascunho ou das fotos estão incompletos.';
  end if;
  path_pattern := '^products/' || draft_id || '/[a-f0-9-]{36}\.(webp|jpg)$';
  if exists (
    select 1 from unnest(photo_paths) as photo(path)
    where photo.path is null or photo.path !~ path_pattern
      or not exists (
        select 1 from storage.objects
        where bucket_id = 'liga-media' and name = photo.path
      )
  ) or (select count(distinct path) from unnest(photo_paths) as photo(path)) <> photo_count then
    raise exception 'O conjunto de fotos não está completo no armazenamento.';
  end if;

  -- An identical request after a lost response can safely recover the draft.
  insert into public.liga_products (id, title, reference_code, description, segment_slug, category_slug, is_published)
  values (draft_id, draft_title, draft_reference, coalesce(draft_description, ''), draft_segment, draft_category, false)
  on conflict (id) do nothing;
  if not found then
    if exists (
      select 1 from public.liga_products
      where id = draft_id and reference_code = draft_reference and not is_published
        and title = draft_title and description = coalesce(draft_description, '')
        and segment_slug = draft_segment and category_slug = draft_category
        and (select array_agg(image.object_path order by item.sort_order)
             from public.liga_product_images as item
             join public.liga_images as image on image.id = item.image_id
             where item.product_id = draft_id) = photo_paths
        and exists (select 1 from public.liga_product_images
                    where product_id = draft_id and sort_order = main_photo - 1 and is_primary)
    ) then return draft_id;
    end if;
    raise exception 'Este identificador já pertence a outro cadastro.';
  end if;

  insert into public.liga_images (object_path)
  select path from unnest(photo_paths) as photo(path);

  insert into public.liga_product_images (product_id, image_id, sort_order, is_primary)
  select draft_id, image.id, (photo.ordinality - 1)::integer, photo.ordinality = main_photo
  from unnest(photo_paths) with ordinality as photo(path, ordinality)
  join public.liga_images as image on image.object_path = photo.path;

  return draft_id;
end;
$$;

revoke all on function public.liga_create_product_draft(text,text,text,text,text,text,text[],integer) from public, anon, authenticated;
grant execute on function public.liga_create_product_draft(text,text,text,text,text,text,text[],integer) to authenticated;

commit;
