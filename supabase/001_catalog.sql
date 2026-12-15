begin;

create schema if not exists liga_private;
revoke all on schema liga_private from public, anon, authenticated;
grant usage on schema liga_private to anon, authenticated;

create table liga_private.administrators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table liga_private.administrators enable row level security;
revoke all on liga_private.administrators from public, anon, authenticated;

create function liga_private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from liga_private.administrators
    where user_id = (select auth.uid())
  );
$$;
revoke all on function liga_private.is_admin() from public, anon, authenticated;
grant execute on function liga_private.is_admin() to anon, authenticated;

create table public.liga_images (
  id uuid primary key default gen_random_uuid(),
  object_path text not null unique
    check (object_path ~ '^[a-z0-9_-]+(/[a-z0-9_-]+)*\.(jpg|jpeg|png|webp|avif)$'),
  alt_text text not null default ''
);

create table public.liga_segments (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (btrim(name) <> ''),
  description text not null default '',
  cover_id uuid references public.liga_images(id),
  cover_x smallint not null default 50 check (cover_x between 0 and 100),
  cover_y smallint not null default 50 check (cover_y between 0 and 100),
  banner_x smallint not null default 50 check (banner_x between 0 and 100),
  banner_y smallint not null default 50 check (banner_y between 0 and 100),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_published boolean not null default false
);
create index liga_segments_cover_idx on public.liga_segments(cover_id);

create table public.liga_categories (
  segment_slug text not null references public.liga_segments(slug),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (btrim(name) <> ''),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_published boolean not null default false,
  primary key (segment_slug, slug)
);

create table public.liga_products (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  segment_slug text not null references public.liga_segments(slug),
  title text not null check (btrim(title) <> ''),
  category_slug text not null,
  sort_order integer not null default 0 check (sort_order >= 0),
  is_published boolean not null default false,
  foreign key (segment_slug, category_slug) references public.liga_categories(segment_slug, slug)
);
create index liga_products_category_idx on public.liga_products(segment_slug, category_slug);

create table public.liga_product_images (
  product_id text not null references public.liga_products(id) on delete cascade,
  image_id uuid not null references public.liga_images(id),
  thumbnail_id uuid references public.liga_images(id),
  is_primary boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  primary key (product_id, sort_order)
);
create unique index liga_product_images_primary_idx on public.liga_product_images(product_id)
  where is_primary;
create index liga_product_images_image_idx on public.liga_product_images(image_id);
create index liga_product_images_thumb_idx on public.liga_product_images(thumbnail_id);

create table public.liga_banners (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  segment_slug text references public.liga_segments(slug),
  placement text not null check (
    (placement = 'home-hero' and segment_slug is null) or
    (placement = 'segment-banner' and segment_slug is not null)
  ),
  image_id uuid not null references public.liga_images(id),
  image_x smallint not null default 50 check (image_x between 0 and 100),
  image_y smallint not null default 50 check (image_y between 0 and 100),
  sort_order integer not null default 0 check (sort_order >= 0),
  is_published boolean not null default false
);
create index liga_banners_image_idx on public.liga_banners(image_id);
create index liga_banners_segment_idx on public.liga_banners(segment_slug);

-- Reads the publication graph as a single check shared by metadata and Storage.
-- An unlinked upload is private. A shared asset stays visible while any published
-- item still uses it. Keep this schema outside the Data API's exposed schemas.
create function liga_private.image_is_published(asset_path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.liga_images as image where image.object_path = asset_path
      and (
        exists (
          select 1 from public.liga_segments as segment
          where segment.cover_id = image.id and segment.is_published
        ) or exists (
          select 1 from public.liga_banners as banner
          left join public.liga_segments as segment on segment.slug = banner.segment_slug
          where banner.image_id = image.id and banner.is_published
            and (banner.segment_slug is null or segment.is_published)
        ) or exists (
          select 1 from public.liga_product_images as item
          join public.liga_products as product on product.id = item.product_id
          join public.liga_segments as segment on segment.slug = product.segment_slug
          join public.liga_categories as category
            on (category.segment_slug, category.slug) = (product.segment_slug, product.category_slug)
          where (item.image_id = image.id or item.thumbnail_id = image.id)
            and product.is_published and segment.is_published and category.is_published
        )
      )
  );
$$;
revoke all on function liga_private.image_is_published(text) from public, anon, authenticated;
grant execute on function liga_private.image_is_published(text) to anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'liga_segments', 'liga_categories', 'liga_products', 'liga_images', 'liga_product_images', 'liga_banners'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to anon, authenticated', table_name);
    execute format('grant insert, update, delete on public.%I to authenticated', table_name);
    execute format(
      'create policy liga_admin_manage on public.%I for all to authenticated
        using ((select liga_private.is_admin())) with check ((select liga_private.is_admin()))',
      table_name
    );
  end loop;
end
$$;

create policy liga_read_published on public.liga_segments
  for select to anon, authenticated using (is_published);
create policy liga_read_published on public.liga_banners
  for select to anon, authenticated using (
    is_published and (segment_slug is null or exists (
      select 1 from public.liga_segments as segment
      where segment.slug = liga_banners.segment_slug and segment.is_published
    ))
  );
create policy liga_read_published on public.liga_categories
  for select to anon, authenticated using (
    is_published and exists (
      select 1 from public.liga_segments as segment
      where segment.slug = liga_categories.segment_slug and segment.is_published
    )
  );
create policy liga_read_published on public.liga_products
  for select to anon, authenticated using (
    is_published and exists (
      select 1 from public.liga_categories as category
      join public.liga_segments as segment on segment.slug = category.segment_slug
      where (category.segment_slug, category.slug) = (liga_products.segment_slug, liga_products.category_slug)
        and category.is_published and segment.is_published
    )
  );
create policy liga_read_published on public.liga_product_images
  for select to anon, authenticated using (
    exists (
      select 1 from public.liga_products as product
      join public.liga_segments as segment on segment.slug = product.segment_slug
      join public.liga_categories as category
        on (category.segment_slug, category.slug) = (product.segment_slug, product.category_slug)
      where product.id = liga_product_images.product_id and product.is_published
        and segment.is_published and category.is_published
    )
  );
create policy liga_read_published on public.liga_images
  for select to anon, authenticated using (liga_private.image_is_published(object_path));

-- Create the private liga-media bucket through the Storage dashboard or API.
-- Restrictive policies scope this bucket even if an unrelated permissive policy
-- already permits access to storage.objects. Other buckets are unaffected.
create policy liga_media_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'liga-media' and
    ((select liga_private.is_admin()) or liga_private.image_is_published(name)));
create policy liga_media_read_guard on storage.objects as restrictive
  for select to anon, authenticated
  using (bucket_id <> 'liga-media' or
    ((select liga_private.is_admin()) or liga_private.image_is_published(name)));

create policy liga_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'liga-media' and (select liga_private.is_admin()));
create policy liga_media_insert_guard on storage.objects as restrictive
  for insert to anon, authenticated
  with check (bucket_id <> 'liga-media' or (select liga_private.is_admin()));

create policy liga_media_update on storage.objects for update to authenticated
  using (bucket_id = 'liga-media' and (select liga_private.is_admin()))
  with check (bucket_id = 'liga-media' and (select liga_private.is_admin()));
create policy liga_media_update_guard on storage.objects as restrictive
  for update to anon, authenticated
  using (bucket_id <> 'liga-media' or (select liga_private.is_admin()))
  with check (bucket_id <> 'liga-media' or (select liga_private.is_admin()));

create policy liga_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'liga-media' and (select liga_private.is_admin()));
create policy liga_media_delete_guard on storage.objects as restrictive
  for delete to anon, authenticated
  using (bucket_id <> 'liga-media' or (select liga_private.is_admin()));

commit;
