-- MIGRAÇÃO 06 · Planos de acompanhamento e lista de contas sem vínculo.
-- Só ACRESCENTA: não apaga dados nem altera políticas existentes. Executar uma vez, depois da 05.
begin;

do $$ begin
  if to_regclass('public.follow_up_plans') is not null then
    raise exception 'A migração 06 já foi aplicada. Nada foi alterado.';
  end if;
end $$;

-- ---------- Plano (o que pode aparecer no portal) ----------
create table public.follow_up_plans (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  audience text not null check (audience in ('titular','responsavel','ambos')),
  goal text not null check (char_length(goal) between 1 and 600),
  frequency text not null check (frequency in ('semanal','quinzenal','mensal','a_combinar')),
  mode text not null check (mode in ('online','presencial','hibrido')),
  status text not null default 'ativo' check (status in ('ativo','pausado','concluido')),
  milestones text check (char_length(milestones) <= 2000),
  next_review date,
  guidance text check (char_length(guidance) <= 2000),
  guardian_disclosure_confirmed boolean not null default false,
  published boolean not null default false,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index plano_aberto on public.follow_up_plans (patient_id, audience) where status <> 'concluido';

-- Observações da psicóloga ficam em outra tabela: o portal não tem como lê-las
create table public.plan_private_notes (
  plan_id uuid primary key references public.follow_up_plans(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete restrict,
  content text not null check (char_length(content) <= 4000),
  updated_at timestamptz not null default now()
);

-- Ciência: guarda a versão e uma cópia do que foi visto
create table public.plan_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.follow_up_plans(id) on delete restrict,
  patient_id uuid not null references public.patients(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  version int not null,
  snapshot jsonb not null,
  acked_at timestamptz not null default now(),
  unique (plan_id, user_id, version)
);

-- Mesma regra de destinatário dos conteúdos compartilhados (criança, adolescente, adulto)
create trigger audience_check before insert or update on public.follow_up_plans
  for each row execute function private.check_audience();

create function private.bump_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.audience, new.goal, new.frequency, new.mode, new.milestones, new.next_review, new.guidance)
     is distinct from
     (old.audience, old.goal, old.frequency, old.mode, old.milestones, old.next_review, old.guidance) then
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger plan_version before update on public.follow_up_plans
  for each row execute function private.bump_plan();

create function private.sees_audience(p uuid, a text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.relation_to(p) = a or (a = 'ambos' and private.relation_to(p) is not null), false);
$$;

create function public.ack_plan(p_plan uuid, p_version int)
returns void language plpgsql security definer set search_path = '' as $$
declare x public.follow_up_plans;
begin
  select * into x from public.follow_up_plans where id = p_plan for share;
  if x.id is null or not x.published or x.version <> p_version
     or not private.sees_audience(x.patient_id, x.audience) then
    raise exception 'Plano indisponível.' using errcode = '42501';
  end if;
  insert into public.plan_acknowledgements (plan_id, patient_id, user_id, version, snapshot)
  values (x.id, x.patient_id, (select auth.uid()), x.version, to_jsonb(x))
  on conflict (plan_id, user_id, version) do nothing;
end $$;

-- Contas que já existem e ainda não têm paciente (só a psicóloga, com 2º fator)
create function public.list_unlinked_accounts()
returns table (email text, google boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir_psicologa();
  return query
    select u.email::text, coalesce(u.raw_app_meta_data -> 'providers' ? 'google', false), u.created_at
    from auth.users u join public.profiles p on p.id = u.id
    where p.role <> 'psicologa' and u.email is not null and not exists (
      select 1 from public.patient_access a where a.user_id = u.id and a.revoked_at is null)
    order by u.created_at desc limit 50;
end $$;

-- ---------- Permissões ----------
revoke all on public.follow_up_plans, public.plan_private_notes, public.plan_acknowledgements from anon, authenticated;
grant select on public.follow_up_plans, public.plan_private_notes, public.plan_acknowledgements to authenticated;
grant insert (patient_id, audience, goal, frequency, mode, status, milestones, next_review, guidance, guardian_disclosure_confirmed, published),
      update (audience, goal, frequency, mode, status, milestones, next_review, guidance, guardian_disclosure_confirmed, published),
      delete on public.follow_up_plans to authenticated;
grant insert (plan_id, patient_id, content), update (content, updated_at, plan_id, patient_id) on public.plan_private_notes to authenticated;

revoke execute on function private.bump_plan(), private.sees_audience(uuid, text) from public, anon, authenticated;
grant execute on function private.sees_audience(uuid, text) to authenticated;
revoke execute on function public.ack_plan(uuid, int), public.list_unlinked_accounts() from public, anon;
grant execute on function public.ack_plan(uuid, int), public.list_unlinked_accounts() to authenticated;

alter table public.follow_up_plans enable row level security;
alter table public.plan_private_notes enable row level security;
alter table public.plan_acknowledgements enable row level security;

create policy ler on public.follow_up_plans for select to authenticated
  using (private.is_psicologa() or (published and private.sees_audience(patient_id, audience)));
create policy psi_criar on public.follow_up_plans for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.follow_up_plans for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());
create policy psi_apagar on public.follow_up_plans for delete to authenticated
  using (private.is_psicologa() and not published);

create policy psi on public.plan_private_notes for all to authenticated
  using (private.is_psicologa())
  with check (private.is_psicologa() and exists (
    select 1 from public.follow_up_plans f where f.id = plan_id and f.patient_id = plan_private_notes.patient_id));

create policy ler on public.plan_acknowledgements for select to authenticated
  using (private.is_psicologa() or (user_id = (select auth.uid()) and private.relation_to(patient_id) is not null));

create trigger audit_follow_up_plans after insert or update or delete on public.follow_up_plans
  for each row execute function private.audit();
create trigger audit_plan_acknowledgements after insert on public.plan_acknowledgements
  for each row execute function private.audit();

commit;
