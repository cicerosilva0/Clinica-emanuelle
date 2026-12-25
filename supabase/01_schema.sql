-- ETAPA 3 · Schema, índices, funções e gatilhos
-- Executar UMA vez, em projeto novo, no SQL Editor do Supabase. Depois executar 02_rls.sql.
begin;

create schema if not exists private;   -- não é exposto pela API

create type public.app_role as enum ('paciente','responsavel','psicologa');
create type public.age_group as enum ('crianca','adolescente','adulto');
create type public.doc_kind as enum ('politica','contrato','tcle','assentimento','uso_portal');

-- ---------- Pessoas e vínculos ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'paciente',
  created_at timestamptz not null default now()
);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('P-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
  age_group public.age_group not null,
  status text not null default 'ativo' check (status in ('ativo','pausado','encerrado')),
  created_at timestamptz not null default now()
);

-- Identificação separada do conteúdo clínico
create table public.patient_identity (
  patient_id uuid primary key references public.patients(id) on delete restrict,
  full_name text not null,
  birth_date date,
  phone text,
  email text,
  cpf text,
  support_contact text,
  local_health_service text,
  updated_at timestamptz not null default now()
);

-- Quem acessa qual paciente (o próprio titular ou um responsável)
create table public.patient_access (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  relation text not null check (relation in ('titular','responsavel')),
  valid_until date,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (patient_id, user_id)
);

-- ---------- Documentos e aceites ----------
create table public.consent_versions (
  id uuid primary key default gen_random_uuid(),
  kind public.doc_kind not null,
  version text not null,
  title text not null,
  body text not null,
  active boolean not null default false,
  published_at timestamptz not null default now(),
  unique (kind, version)
);
create unique index consent_one_active on public.consent_versions(kind) where active;

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  version_id uuid not null references public.consent_versions(id) on delete restrict,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  accepted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index consents_vigente on public.consents(patient_id, user_id, version_id) where revoked_at is null;

-- ---------- Visível ao paciente/responsável ----------
create table public.anamneses (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  answers jsonb not null default '{}'::jsonb
    check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) < 32000),
  status text not null default 'rascunho' check (status in ('rascunho','enviada')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (patient_id, created_by)
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  mood smallint not null check (mood between 1 and 5),
  anxiety smallint not null check (anxiety between 0 and 10),
  sleep smallint not null check (sleep between 1 and 5),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

create table public.shared_evolution (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  audience text not null check (audience in ('titular','responsavel','ambos')),
  title text not null check (char_length(title) <= 120),
  body text not null check (char_length(body) <= 4000),
  session_date date not null,
  published_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict
);

-- ---------- Exclusivo da psicóloga ----------
create table public.clinical_records (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  session_date date not null,
  content text not null,
  addendum_of uuid references public.clinical_records(id) on delete restrict,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.private_notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  content text not null,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- LGPD e auditoria ----------
create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  kind text not null check (kind in ('acesso','copia','correcao','eliminacao','revogacao','outro')),
  message text check (char_length(message) <= 1000),
  status text not null default 'aberta' check (status in ('aberta','em_analise','concluida')),
  response text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  table_name text not null,
  row_id uuid,
  patient_id uuid,
  at timestamptz not null default now()
);

-- ---------- Índices ----------
create index on public.patient_access (user_id) where revoked_at is null;
create index on public.consents (user_id);
create index on public.consents (version_id);
create index on public.anamneses (created_by);
create index on public.checkins (patient_id, created_at desc);
create index on public.checkins (created_by, created_at desc);
create index on public.shared_evolution (patient_id, session_date desc);
create index on public.clinical_records (patient_id, session_date desc);
create index on public.private_notes (patient_id);
create index on public.data_requests (patient_id);
create index on public.data_requests (user_id);
create index on public.audit_log (patient_id, at desc);

-- ---------- Funções auxiliares (usadas pelo RLS) ----------
-- Psicóloga só é reconhecida com o 2º fator validado (aal2)
create function private.is_psicologa() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
                 where id = (select auth.uid()) and role = 'psicologa')
     and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

create function private.relation_to(p uuid) returns text
language sql stable security definer set search_path = '' as $$
  select relation from public.patient_access
  where patient_id = p and user_id = (select auth.uid())
    and revoked_at is null and (valid_until is null or valid_until >= current_date);
$$;

-- Documentos que o usuário atual ainda precisa aceitar para este paciente
create function private.required_kinds(p uuid) returns public.doc_kind[]
language sql stable security definer set search_path = '' as $$
  select case
    when private.relation_to(p) is null then null
    when private.relation_to(p) = 'titular' and pt.age_group = 'adolescente'
      then array['politica','assentimento','uso_portal']::public.doc_kind[]
    else array['politica','tcle','uso_portal']::public.doc_kind[]
  end
  from public.patients pt where pt.id = p;
$$;

create function private.can_write(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    private.relation_to(p) is not null
    and exists (select 1 from public.patients where id = p and status = 'ativo')
    -- cada documento exigido tem versão ativa E aceita por este usuário
    and not exists (
      select 1 from unnest(private.required_kinds(p)) k
      where not exists (
        select 1 from public.consents c
        join public.consent_versions v on v.id = c.version_id
        where v.kind = k and v.active and c.patient_id = p
          and c.user_id = (select auth.uid()) and c.revoked_at is null))
    -- adolescente depende também do TCLE de um responsável com vínculo vigente
    and (
      not exists (select 1 from public.patients where id = p and age_group = 'adolescente')
      or private.relation_to(p) <> 'titular'
      or exists (
        select 1 from public.consents c
        join public.consent_versions v on v.id = c.version_id and v.kind = 'tcle' and v.active
        join public.patient_access a on a.patient_id = c.patient_id and a.user_id = c.user_id
          and a.relation = 'responsavel' and a.revoked_at is null
          and (a.valid_until is null or a.valid_until >= current_date)
        where c.patient_id = p and c.revoked_at is null))
  , false);
$$;

-- Evita recursão entre as políticas de consents e consent_versions
create function private.has_accepted(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.consents
                 where version_id = v and user_id = (select auth.uid()));
$$;

-- ---------- Chamadas do portal ----------
create function public.pending_documents(p_patient uuid)
returns setof public.consent_versions
language sql stable security definer set search_path = '' as $$
  select v.* from public.consent_versions v
  where v.active and v.kind = any (private.required_kinds(p_patient))
    and not exists (select 1 from public.consents c
                    where c.version_id = v.id and c.patient_id = p_patient
                      and c.user_id = (select auth.uid()) and c.revoked_at is null)
  order by v.kind;
$$;

create function public.can_write(p_patient uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_write(p_patient);
$$;

create function public.revoke_consent(p_consent uuid) returns void
language sql volatile security definer set search_path = '' as $$
  update public.consents set revoked_at = now()
  where id = p_consent and user_id = (select auth.uid()) and revoked_at is null;
$$;

-- ---------- Gatilhos ----------
-- Todo usuário novo nasce 'paciente'. O papel nunca vem de dados enviados pelo navegador.
create function private.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.new_user();

create function private.check_access_row() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.relation = 'titular' and exists
     (select 1 from public.patients where id = new.patient_id and age_group = 'crianca') then
    raise exception 'Criança não tem login próprio; vincule um responsável.';
  end if;
  return new;
end $$;
create trigger patient_access_check before insert or update on public.patient_access
  for each row execute function private.check_access_row();

create function private.touch_anamnese() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.submitted_at := case when new.status = 'enviada' then now() end;
  return new;
end $$;
create trigger anamnese_touch before insert or update on public.anamneses
  for each row execute function private.touch_anamnese();

-- Texto publicado não muda: publique uma nova versão
create function private.freeze_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.kind, new.version, new.title, new.body) is distinct from
     (old.kind, old.version, old.title, old.body) then
    raise exception 'Versão publicada é imutável. Crie uma nova versão.';
  end if;
  return new;
end $$;
create trigger consent_version_freeze before update on public.consent_versions
  for each row execute function private.freeze_version();

-- Auditoria de alterações (sem conteúdo clínico). Leituras não são registradas.
create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into public.audit_log (actor, action, table_name, row_id, patient_id)
  values ((select auth.uid()), tg_op, tg_table_name,
          coalesce(r ->> 'id', r ->> 'patient_id')::uuid,
          case when tg_table_name = 'patients' then (r ->> 'id')::uuid
               else (r ->> 'patient_id')::uuid end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['patients','patient_identity','patient_access','consents','anamneses',
    'checkins','shared_evolution','clinical_records','private_notes','data_requests'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I
                    for each row execute function private.audit()', t);
  end loop;
end $$;

commit;
