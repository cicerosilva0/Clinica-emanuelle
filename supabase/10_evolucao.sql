-- 10 - Evolução: login sem 2º fator, contrato automático pela escolha do plano,
-- registro de sessão, fechamento do mês, recibos, Pix e abas sob medida.
-- Rode UMA vez, depois do 08. NÃO apaga dados.
begin;

do $$ begin
  if to_regclass('public.service_plans') is null then raise exception 'Rode antes o 08.'; end if;
  if to_regclass('public.payments') is not null then raise exception 'O 10 já foi aplicado neste banco.'; end if;
end $$;

-- ---------- 1. Sem 2º fator ----------
-- O painel passa a depender só de e-mail/senha ou Google + perfil "psicologa".
-- Para voltar atrás, acrescente: and coalesce((select auth.jwt()) ->> 'aal','') = 'aal2'
create or replace function private.is_psicologa() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'psicologa');
$$;

-- ---------- 2. Contrato automático ----------
alter table public.contracts add column requested_by uuid references public.profiles(id) on delete set null;
comment on column public.contracts.requested_by is 'Preenchido quando o contrato nasce da escolha de um plano: o rascunho fica visível a quem assina.';

drop policy ler on public.contracts;
create policy ler on public.contracts for select to authenticated using (
  private.is_psicologa()
  or ((status <> 'draft' or requested_by is not null) and private.signs_contract(patient_id)));

create function private.preparar_rascunho(p_patient uuid, p_plan uuid, p_price_cents int, p_price_note text,
  p_format text, p_start date, p_hours int, p_extra text, p_requested uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.contracts; s public.service_plans; m record; psi uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_patient::text));
  select * into s from public.service_plans where id = p_plan and is_active;
  if s.id is null then raise exception 'Escolha um plano ativo.' using errcode = 'P0001'; end if;
  select id into psi from public.profiles where role = 'psicologa' order by created_at limit 1;
  select * into c from public.contracts where patient_id = p_patient and status = 'draft';
  if c.id is null then
    insert into public.contracts (patient_id, version, frequency, duration_min, fee, cancellation, body, therapist_id)
    values (p_patient, (select coalesce(max(version),0) + 1 from public.contracts where patient_id = p_patient),
      'rascunho', 50, 'rascunho', 'rascunho', 'rascunho', psi)
    returning * into c;
  end if;
  c.plan_id := s.id; c.price_cents := p_price_cents; c.price_note := nullif(trim(p_price_note),'');
  c.format := p_format; c.start_date := p_start; c.cancellation_hours := coalesce(p_hours, 24);
  c.extra_terms := nullif(trim(p_extra),''); c.therapist_id := psi;
  select * into m from private.montar_contrato(c);
  update public.contracts set plan_id = c.plan_id, price_cents = c.price_cents, price_note = c.price_note,
    format = c.format, start_date = c.start_date, cancellation_hours = c.cancellation_hours,
    extra_terms = c.extra_terms, therapist_id = c.therapist_id, requested_by = p_requested,
    frequency = case s.billing_cycle when 'monthly' then 'Mensal' when 'evaluation' then 'Avaliação' else 'Por sessão' end,
    duration_min = s.duration_minutes, fee = private.brl(c.price_cents),
    cancellation = 'Antecedência mínima de ' || c.cancellation_hours || ' horas.',
    body = m.texto, rendered_text = m.texto, snapshot_json = m.dados, updated_at = now()
  where id = c.id;
  return jsonb_build_object('id', c.id, 'status', 'draft', 'faltas', to_jsonb(m.faltas));
end $$;

-- Coloca um rascunho completo "para assinatura" (quem chama já conferiu a permissão)
create function private.emitir(p_contract uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.contracts;
begin
  select * into c from public.contracts where id = p_contract and status = 'draft' for update;
  update public.contracts set superseded_at = now(),
      status = case when status = 'pending_signature' then 'voided' else status end,
      voided_at = case when status = 'pending_signature' then now() else voided_at end,
      void_reason = case when status = 'pending_signature' then 'Substituído por nova versão.' else void_reason end,
      updated_at = now()
    where patient_id = c.patient_id and superseded_at is null and status <> 'draft';
  update public.contracts set status = 'pending_signature', published_at = now(), updated_at = now() where id = c.id;
end $$;

-- Edição manual pela psicóloga: o rascunho volta a ser só dela
create or replace function public.save_contract_draft(p_patient uuid, p_plan uuid, p_price_cents int, p_price_note text,
  p_format text, p_start date, p_hours int, p_extra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.service_plans;
begin
  perform private.exigir_psicologa();
  select * into s from public.service_plans where id = p_plan and is_active;
  if s.id is not null and p_price_cents is distinct from s.price_cents and char_length(trim(coalesce(p_price_note,''))) < 5 then
    raise exception 'O valor difere do plano: registre a observação.' using errcode = 'P0001';
  end if;
  return private.preparar_rascunho(p_patient, p_plan, p_price_cents, p_price_note, p_format, p_start, p_hours, p_extra, null);
end $$;

create or replace function public.issue_contract(p_contract uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.contracts; m record;
begin
  perform private.exigir_psicologa();
  select * into c from public.contracts where id = p_contract and status = 'draft' for update;
  if c.id is null then raise exception 'Rascunho não encontrado.' using errcode = 'P0001'; end if;
  select * into m from private.montar_contrato(c);
  if array_length(m.faltas,1) > 0 then
    raise exception 'Antes de emitir, preencha: %.', array_to_string(m.faltas, ', ') using errcode = 'P0001';
  end if;
  if m.texto is distinct from c.rendered_text then
    raise exception 'Os dados mudaram. Salve o rascunho de novo e confira a prévia.' using errcode = 'P0001';
  end if;
  perform private.emitir(c.id);
end $$;

-- Atualiza o rascunho com os dados atuais e, se estiver completo, libera para assinatura.
create function public.refresh_contract(p_patient uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.contracts; r jsonb; psi boolean := private.is_psicologa();
begin
  if not (psi or private.signs_contract(p_patient)) then
    raise exception 'Acesso restrito.' using errcode = '42501';
  end if;
  select * into c from public.contracts where patient_id = p_patient and status = 'draft';
  if c.id is null or c.requested_by is null then return null; end if;
  r := private.preparar_rascunho(p_patient, c.plan_id, c.price_cents, c.price_note, c.format, c.start_date,
         c.cancellation_hours, c.extra_terms, c.requested_by);
  -- um contrato assinado só é substituído quando a psicóloga confirma a emissão
  if jsonb_array_length(r->'faltas') = 0 and not exists (select 1 from public.contracts
       where patient_id = p_patient and superseded_at is null and status = 'signed') then
    perform private.emitir((r->>'id')::uuid);
    r := r || jsonb_build_object('status', 'pending_signature');
  end if;
  return r;
end $$;

-- Escolha de plano (quem assina, no portal; ou a psicóloga, no painel) gera o contrato.
create function public.choose_plan(p_patient uuid, p_plan uuid, p_format text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.service_plans; fmt text; psi boolean := private.is_psicologa();
begin
  if not (psi or private.signs_contract(p_patient)) then
    raise exception 'Só quem assina o contrato pode escolher o plano.' using errcode = '42501';
  end if;
  select * into s from public.service_plans where id = p_plan and is_active;
  if s.id is null then raise exception 'Escolha um plano ativo.' using errcode = 'P0001'; end if;
  if not psi and exists (select 1 from public.contracts
       where patient_id = p_patient and superseded_at is null and status = 'signed') then
    raise exception 'Você já tem um contrato assinado. Para trocar de plano, fale com a psicóloga.' using errcode = 'P0001';
  end if;
  fmt := case s.modality when 'online' then 'online' when 'in_person' then 'presencial'
           else case when p_format in ('presencial','online','hibrido') then p_format else 'presencial' end end;
  update public.patient_identity set plan_id = s.id, updated_at = now() where patient_id = p_patient;
  update public.contracts set status = 'voided', voided_at = now(), void_reason = 'Plano alterado antes da assinatura.',
      superseded_at = now(), updated_at = now()
    where patient_id = p_patient and superseded_at is null and status = 'pending_signature';
  perform private.preparar_rascunho(p_patient, s.id, s.price_cents, null, fmt,
    (now() at time zone 'America/Fortaleza')::date, 24, null, (select auth.uid()));
  return public.refresh_contract(p_patient);
end $$;

-- Quem assina completa SOMENTE o que está vazio na ficha (nunca sobrescreve).
create function public.complete_contract_data(p_patient uuid, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare menor boolean;
  meu_cpf text := nullif(regexp_replace(coalesce(p_data->>'cpf',''), '[^0-9]', '', 'g'), '');
  resp_cpf text := nullif(regexp_replace(coalesce(p_data->>'guardian_cpf',''), '[^0-9]', '', 'g'), '');
begin
  if not private.signs_contract(p_patient) then
    raise exception 'Acesso restrito.' using errcode = '42501';
  end if;
  select age_group <> 'adulto' into menor from public.patients where id = p_patient;
  if meu_cpf is not null and not private.cpf_valido(meu_cpf) then
    raise exception 'CPF inválido.' using errcode = 'P0001'; end if;
  if resp_cpf is not null and not private.cpf_valido(resp_cpf) then
    raise exception 'CPF do responsável inválido.' using errcode = 'P0001'; end if;
  update public.patient_identity set
    cpf = coalesce(nullif(trim(cpf),''), meu_cpf),
    rg = coalesce(nullif(trim(rg),''), nullif(left(trim(p_data->>'rg'),30),'')),
    address = coalesce(nullif(trim(address),''), nullif(left(trim(p_data->>'address'),300),'')),
    phone = coalesce(nullif(trim(phone),''), nullif(left(trim(p_data->>'phone'),30),'')),
    birth_date = coalesce(birth_date, nullif(p_data->>'birth_date','')::date),
    guardian_name = case when menor then coalesce(nullif(trim(guardian_name),''), nullif(left(trim(p_data->>'guardian_name'),200),'')) else guardian_name end,
    guardian_cpf = case when menor then coalesce(nullif(trim(guardian_cpf),''), resp_cpf) else guardian_cpf end,
    updated_at = now()
  where patient_id = p_patient;
  return public.refresh_contract(p_patient);
end $$;

-- ---------- 3. Registro de sessão estruturado (parte do prontuário: não se edita) ----------
alter table public.clinical_records
  add column procedures text check (char_length(procedures) <= 4000),
  add column agreements text check (char_length(agreements) <= 4000),
  add column next_focus text check (char_length(next_focus) <= 2000);
grant insert (procedures, agreements, next_focus) on public.clinical_records to authenticated;

-- ---------- 4. Agenda: série semanal/quinzenal e falta cobrável ----------
alter table public.appointments
  add column series_id uuid,
  add column repeat_weeks smallint check (repeat_weeks in (1,2)),
  add column billable boolean not null default true;
create index on public.appointments (series_id) where series_id is not null;
grant insert (series_id, repeat_weeks, billable), update (series_id, repeat_weeks, billable)
  on public.appointments to authenticated;

-- ---------- 5. Pagamentos confirmados e apoio ao Receita Saúde ----------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  ref_month date not null check (extract(day from ref_month) = 1),
  amount_cents int not null check (amount_cents between 1 and 100000000),
  paid_on date not null,
  payer_name text not null check (char_length(payer_name) between 2 and 200),
  payer_cpf text check (char_length(payer_cpf) <= 14),
  beneficiary_name text check (char_length(beneficiary_name) <= 200),
  note text check (char_length(note) <= 500),
  receipt_issued_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.payments (ref_month, patient_id);

-- ---------- 6. Ajustes do consultório (Pix e abas) ----------
create table public.practice_settings (
  id boolean primary key default true check (id),
  pix_key text check (char_length(pix_key) <= 140),
  pix_holder text check (char_length(pix_holder) <= 100),
  modules jsonb not null default '[{"id":"espera","label":"Lista de espera","enabled":false},{"id":"grupos","label":"Grupos","enabled":false},{"id":"convenios","label":"Convênios","enabled":false},{"id":"supervisao","label":"Supervisão","enabled":false}]'::jsonb
    check (jsonb_typeof(modules) = 'array' and char_length(modules::text) <= 4000),
  updated_at timestamptz not null default now()
);
insert into public.practice_settings default values;

create table public.module_items (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module ~ '^[a-z0-9-]{2,30}$'),
  title text not null check (char_length(title) between 1 and 160),
  details text check (char_length(details) <= 2000),
  status text not null default 'aberto' check (status in ('aberto','em_andamento','concluido')),
  created_at timestamptz not null default now()
);
create index on public.module_items (module, created_at desc);

revoke all on public.payments, public.practice_settings, public.module_items from anon, authenticated;
grant select, delete on public.payments to authenticated;
grant insert (patient_id, ref_month, amount_cents, paid_on, payer_name, payer_cpf, beneficiary_name, note),
      update (receipt_issued_at) on public.payments to authenticated;
grant select on public.practice_settings to authenticated;
grant update (pix_key, pix_holder, modules, updated_at) on public.practice_settings to authenticated;
grant select, delete on public.module_items to authenticated;
grant insert (module, title, details, status), update (title, details, status) on public.module_items to authenticated;

alter table public.payments enable row level security;
alter table public.practice_settings enable row level security;
alter table public.module_items enable row level security;
create policy psi_ler on public.payments for select to authenticated using (private.is_psicologa());
create policy psi_criar on public.payments for insert to authenticated with check (private.is_psicologa());
create policy psi_marcar on public.payments for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());
-- recibo já emitido não se apaga
create policy psi_apagar on public.payments for delete to authenticated
  using (private.is_psicologa() and receipt_issued_at is null);
create policy psi on public.practice_settings for all to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());
create policy psi on public.module_items for all to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create trigger audit_payments after insert or update or delete on public.payments
  for each row execute function private.audit();

-- ---------- Permissões das funções ----------
revoke execute on function private.preparar_rascunho(uuid, uuid, int, text, text, date, int, text, uuid),
  private.emitir(uuid) from public, anon, authenticated;
revoke execute on function public.refresh_contract(uuid), public.choose_plan(uuid, uuid, text),
  public.complete_contract_data(uuid, jsonb) from public, anon;
grant execute on function public.refresh_contract(uuid), public.choose_plan(uuid, uuid, text),
  public.complete_contract_data(uuid, jsonb) to authenticated;

commit;
notify pgrst, 'reload schema';

-- ---------- DEPOIS (opcional, recomendado): remover o 2º fator já cadastrado ----------
-- Com um fator verificado, o Supabase exige o código para trocar senha ou e-mail.
-- Troque o e-mail e execute só esta linha:
-- delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'EMAIL_DA_PSICOLOGA');
