-- MIGRAÇÃO 05 · Agenda de sessões e contratos por paciente.
-- Só ACRESCENTA: não apaga dados nem altera as políticas existentes. Executar uma vez, depois de 01, 02 e 04.
begin;

do $$ begin
  if to_regclass('public.appointments') is not null then
    raise exception 'A migração 05 já foi aplicada. Nada foi alterado.';
  end if;
end $$;

-- ---------- Agenda ----------
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  duration_min smallint not null default 50 check (duration_min between 10 and 240),
  mode text not null check (mode in ('online','presencial')),
  patient_id uuid references public.patients(id) on delete restrict,
  status text not null default 'livre' check (status in ('livre','agendada','realizada','faltou','cancelada')),
  meeting_link text check (meeting_link ~ '^https://[^[:space:]]+$' and char_length(meeting_link) <= 500),
  location text check (char_length(location) <= 200),
  created_at timestamptz not null default now(),
  constraint livre_sem_paciente check ((status = 'livre') = (patient_id is null)),
  constraint link_so_online check (meeting_link is null or (mode = 'online' and patient_id is not null))
);
create index on public.appointments (starts_at);
create index on public.appointments (patient_id, starts_at desc);

create function private.check_overlap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.appointments'));
  if new.status <> 'cancelada' and exists (
    select 1 from public.appointments a
    where a.id <> new.id and a.status <> 'cancelada'
      and a.starts_at < new.starts_at + make_interval(mins => new.duration_min::int)
      and new.starts_at < a.starts_at + make_interval(mins => a.duration_min::int)) then
    raise exception 'Este horário se sobrepõe a outro.' using errcode = '23P01';
  end if;
  return new;
end $$;
create trigger overlap_check before insert or update on public.appointments
  for each row execute function private.check_overlap();

-- ---------- Contratos ----------
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  version int not null,
  frequency text not null check (char_length(frequency) between 1 and 200),
  duration_min smallint not null check (duration_min between 10 and 240),
  fee text not null check (char_length(fee) between 1 and 300),
  cancellation text not null check (char_length(cancellation) between 1 and 2000),
  body text not null check (char_length(body) between 1 and 20000),
  published_at timestamptz not null default now(),
  superseded_at timestamptz,
  unique (patient_id, version)
);
create unique index contrato_vigente on public.contracts (patient_id) where superseded_at is null;

create table public.contract_signatures (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts(id) on delete restrict,
  patient_id uuid not null references public.patients(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  signed_at timestamptz not null default now(),
  content_hash text not null,
  unique (contract_id, user_id)
);

-- ---------- Regras ----------
-- Quem assina o contrato: o próprio adulto; para criança e adolescente, um responsável.
create function private.signs_contract(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.relation_to(p) =
    (select case when age_group = 'adulto' then 'titular' else 'responsavel' end
     from public.patients where id = p), false);
$$;

create function private.has_active_link() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.patient_access
    where user_id = (select auth.uid()) and revoked_at is null
      and (valid_until is null or valid_until >= current_date));
$$;

create function public.publish_contract(p_patient uuid, p_frequency text, p_duration int,
  p_fee text, p_cancellation text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.exigir_psicologa();
  perform pg_advisory_xact_lock(hashtext(p_patient::text));
  update public.contracts set superseded_at = now() where patient_id = p_patient and superseded_at is null;
  select coalesce(max(version), 0) + 1 into n from public.contracts where patient_id = p_patient;
  insert into public.contracts (patient_id, version, frequency, duration_min, fee, cancellation, body)
  values (p_patient, n, trim(p_frequency), p_duration, trim(p_fee), trim(p_cancellation), trim(p_body));
end $$;

-- Aceite eletrônico: data e autoria vêm do servidor; o hash identifica o texto aceito.
create function public.sign_contract(p_contract uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.contracts;
begin
  select * into c from public.contracts where id = p_contract and superseded_at is null for update;
  if c.id is null or not private.signs_contract(c.patient_id) then
    raise exception 'Contrato indisponível para assinatura.' using errcode = '42501';
  end if;
  insert into public.contract_signatures (contract_id, patient_id, user_id, content_hash)
  values (c.id, c.patient_id, (select auth.uid()), encode(sha256(convert_to(
    concat_ws(E'\n', c.frequency, c.duration_min, c.fee, c.cancellation, c.body), 'UTF8')), 'hex'))
  on conflict (contract_id, user_id) do nothing;
end $$;

-- Situação dos documentos de cada paciente (só a psicóloga, com 2º fator)
create function public.document_status()
returns table (patient_id uuid, status text, missing text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir_psicologa();
  return query
  with exigidos as (
    select p.id as pid, r.rel, k.kind
    from public.patients p
    cross join lateral (values
      ('titular', p.age_group in ('adulto','adolescente')),
      ('responsavel', p.age_group in ('crianca','adolescente'))) r(rel, vale)
    cross join lateral unnest(case when p.age_group = 'adolescente' and r.rel = 'titular'
      then array['politica','assentimento','uso_portal']
      else array['politica','tcle','uso_portal'] end) k(kind)
    where r.vale
  ), faltas as (
    select e.pid, e.rel, e.kind from exigidos e
    where not exists (
      select 1 from public.consents c
      join public.consent_versions v on v.id = c.version_id and v.active and v.kind::text = e.kind
      join public.patient_access a on a.patient_id = c.patient_id and a.user_id = c.user_id
        and a.relation = e.rel and a.revoked_at is null
        and (a.valid_until is null or a.valid_until >= current_date)
      where c.patient_id = e.pid and c.revoked_at is null)
    union all
    select p.id, case when p.age_group = 'adulto' then 'titular' else 'responsavel' end, 'contrato'
    from public.patients p
    where not exists (
      select 1 from public.contracts ct join public.contract_signatures s on s.contract_id = ct.id
      where ct.patient_id = p.id and ct.superseded_at is null)
  )
  select p.id,
    case
      when not exists (select 1 from public.contracts ct where ct.patient_id = p.id and ct.superseded_at is null)
        then 'sem_contrato'
      when p.age_group <> 'adulto' and exists (select 1 from faltas f where f.pid = p.id and f.rel = 'responsavel')
        then 'aguardando_responsavel'
      when exists (select 1 from faltas f where f.pid = p.id) then 'pendente'
      else 'assinado'
    end,
    coalesce((select array_agg(f.rel || ':' || f.kind order by f.rel, f.kind) from faltas f where f.pid = p.id), '{}')
  from public.patients p;
end $$;

-- ---------- Permissões ----------
revoke all on public.appointments, public.contracts, public.contract_signatures from anon, authenticated;
grant select on public.appointments, public.contracts, public.contract_signatures to authenticated;
grant insert (starts_at, duration_min, mode, patient_id, status, meeting_link, location),
      update (starts_at, duration_min, mode, patient_id, status, meeting_link, location),
      delete on public.appointments to authenticated;

revoke execute on function private.check_overlap(), private.signs_contract(uuid), private.has_active_link()
  from public, anon, authenticated;
grant execute on function private.signs_contract(uuid), private.has_active_link() to authenticated;
revoke execute on function public.publish_contract(uuid, text, int, text, text, text),
  public.sign_contract(uuid), public.document_status() from public, anon;
grant execute on function public.publish_contract(uuid, text, int, text, text, text),
  public.sign_contract(uuid), public.document_status() to authenticated;

alter table public.appointments enable row level security;
alter table public.contracts enable row level security;
alter table public.contract_signatures enable row level security;

create policy ler on public.appointments for select to authenticated using (
  private.is_psicologa()
  or (patient_id is not null and private.relation_to(patient_id) is not null)
  or (status = 'livre' and starts_at > now() and private.has_active_link()));
create policy psi_criar on public.appointments for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.appointments for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());
-- só horários livres podem ser apagados; sessões marcadas ficam no histórico (cancelar)
create policy psi_apagar on public.appointments for delete to authenticated
  using (private.is_psicologa() and patient_id is null);

create policy ler on public.contracts for select to authenticated
  using (private.is_psicologa() or private.signs_contract(patient_id));
create policy ler on public.contract_signatures for select to authenticated
  using (private.is_psicologa() or private.signs_contract(patient_id));

create trigger audit_appointments after insert or update or delete on public.appointments
  for each row execute function private.audit();
create trigger audit_contracts after insert or update on public.contracts
  for each row execute function private.audit();
create trigger audit_contract_signatures after insert on public.contract_signatures
  for each row execute function private.audit();

commit;
