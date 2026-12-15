begin;

alter table public.liga_categories
  add column reference_prefix text not null default 'LIGA' check (reference_prefix ~ '^[A-Z0-9]{1,12}$');
alter table public.liga_products add column created_at timestamptz;
alter table public.liga_products alter column created_at set default now();

create function liga_private.keep_product_reference()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.reference_code is not null and new.reference_code is distinct from old.reference_code then
    raise exception 'O código de referência não pode ser alterado.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger liga_keep_product_reference before update of reference_code on public.liga_products
for each row execute function liga_private.keep_product_reference();

-- Products keep their existing restrictive foreign keys. A segment with products cannot be deleted.
alter table public.liga_categories drop constraint liga_categories_segment_slug_fkey,
  add constraint liga_categories_segment_slug_fkey foreign key (segment_slug) references public.liga_segments(slug) on delete cascade;
alter table public.liga_banners drop constraint liga_banners_segment_slug_fkey,
  add constraint liga_banners_segment_slug_fkey foreign key (segment_slug) references public.liga_segments(slug) on delete cascade;

create table public.liga_settings (
  id boolean primary key default true check (id),
  whatsapp text not null default '5519997616604' check (whatsapp ~ '^[1-9][0-9]{9,14}$'),
  instagram text not null default 'liga.sportsuniformes' check (instagram ~ '^[A-Za-z0-9_.]{1,30}$'),
  email text not null default 'contato@ligasportsuniformes.com.br' check (email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and char_length(email) <= 254),
  address text not null default 'Hortolândia, SP' check (char_length(address) between 1 and 240),
  minimum_order integer not null default 15 check (minimum_order between 1 and 100000),
  commercial_text text not null default 'Seu próximo uniforme começa aqui.' check (char_length(commercial_text) <= 500)
);
insert into public.liga_settings default values;
alter table public.liga_settings enable row level security;
revoke all on public.liga_settings from public, anon, authenticated;
grant select on public.liga_settings to anon, authenticated;
grant update on public.liga_settings to authenticated;
create policy liga_settings_read on public.liga_settings for select to anon, authenticated using (true);
create policy liga_settings_admin on public.liga_settings for update to authenticated
  using ((select liga_private.is_admin())) with check ((select liga_private.is_admin()));

notify pgrst, 'reload schema';
commit;
