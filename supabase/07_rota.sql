-- 07 - Entrada única: o banco diz para onde a conta vai. Rode uma vez, depois do 06.
-- Não altera nem apaga dados. As permissões continuam nas políticas de RLS:
-- esta função só informa o destino, não libera nada.
begin;

create or replace function public.my_route() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.profiles
                 where id = (select auth.uid()) and role = 'psicologa') then 'psicologa'
    when private.has_active_link() then 'portal'
    else 'sem_vinculo'
  end;
$$;

revoke all on function public.my_route() from public, anon;
grant execute on function public.my_route() to authenticated;

commit;
notify pgrst, 'reload schema';
