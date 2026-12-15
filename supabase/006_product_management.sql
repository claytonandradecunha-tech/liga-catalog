begin;

alter table public.liga_products
  add column is_hidden boolean not null default false,
  add constraint liga_product_visibility check (not (is_published and is_hidden));

create function public.liga_edit_product(
  product_key text, product_title text, product_reference text, product_description text,
  product_segment text, product_category text, photo_paths text[], main_photo integer
)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
  photo_count integer := coalesce(cardinality(photo_paths), 0);
begin
  if not liga_private.is_admin() then
    raise exception 'Acesso administrativo obrigatório.' using errcode = '42501';
  end if;
  if product_reference is null or photo_count not between 1 and 12
    or main_photo is null or main_photo not between 1 and photo_count
    or (select count(distinct path) from unnest(photo_paths) as photo(path)) <> photo_count
    or exists (
      select 1 from unnest(photo_paths) as photo(path)
      where not exists (
        select 1 from storage.objects
        where bucket_id = 'liga-media' and name = photo.path
          and starts_with(name, 'products/' || product_key || '/')
      )
    ) then
    raise exception 'Confira os dados e as fotos do produto.';
  end if;

  update public.liga_products set title = product_title, reference_code = product_reference,
    description = coalesce(product_description, ''), segment_slug = product_segment, category_slug = product_category
    where id = product_key;
  if not found then raise exception 'Produto não encontrado.'; end if;

  insert into public.liga_images (object_path)
    select path from unnest(photo_paths) as photo(path) on conflict (object_path) do nothing;
  delete from public.liga_product_images where product_id = product_key;
  insert into public.liga_product_images (product_id, image_id, sort_order, is_primary)
    select product_key, image.id, (photo.ordinality - 1)::integer, photo.ordinality = main_photo
    from unnest(photo_paths) with ordinality as photo(path, ordinality)
    join public.liga_images as image on image.object_path = photo.path;
  return product_key;
end;
$$;

revoke all on function public.liga_edit_product(text,text,text,text,text,text,text[],integer) from public, anon, authenticated;
grant execute on function public.liga_edit_product(text,text,text,text,text,text,text[],integer) to authenticated;

notify pgrst, 'reload schema';
commit;
