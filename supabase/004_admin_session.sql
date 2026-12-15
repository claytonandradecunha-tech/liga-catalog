begin;

-- The browser can check only the identity of the current authenticated caller.
-- The table and the function that reads it remain in the private schema.
create function public.liga_admin_session()
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select liga_private.is_admin();
$$;
revoke all on function public.liga_admin_session() from public, anon, authenticated;
grant execute on function public.liga_admin_session() to authenticated;

commit;
