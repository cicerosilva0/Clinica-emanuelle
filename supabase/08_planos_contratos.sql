-- 08 - Planos, perfil profissional, ficha e contrato com rascunho, emissão e aceite.
-- Rode UMA vez, depois do 07. Não apaga dados: contratos e assinaturas existentes são mantidos.
begin;

do $$ begin
  if to_regclass('public.service_plans') is not null then
    raise exception 'O 08 já foi aplicado neste banco.';
  end if;
end $$;

-- ---------- Planos (valores só para quem está logado e vinculado) ----------
create table public.service_plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(name) between 2 and 120),
  modality text not null check (modality in ('in_person','online','package','recurring')),
  price_cents int not null check (price_cents between 100 and 10000000),
  billing_cycle text not null default 'per_session' check (billing_cycle in ('per_session','monthly','evaluation')),
  sessions_per_cycle smallint check (sessions_per_cycle between 1 and 31),
  duration_minutes smallint not null default 50 check (duration_minutes between 10 and 240),
  is_active boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.service_plans (slug, name, modality, price_cents, billing_cycle, sessions_per_cycle, duration_minutes, sort_order) values
  ('individual-presencial', 'Sessão Individual (Presencial)', 'in_person', 15000, 'per_session', null, 50, 10),
  ('individual-online', 'Sessão Individual Online', 'online', 12000, 'per_session', null, 50, 20),
  ('acompanhamento-semanal', 'Acompanhamento Semanal (Pacote/Ciclo)', 'package', 48000, 'monthly', 4, 50, 30),
  ('acompanhamento-mensal', 'Acompanhamento Mensal', 'recurring', 38000, 'monthly', 4, 50, 40),
  ('triagem-presencial', 'Sessão de Triagem (Presencial)', 'in_person', 10000, 'evaluation', null, 60, 50),
  ('triagem-online', 'Sessão de Triagem (Online)', 'online', 8000, 'evaluation', null, 60, 60);

-- ---------- Dados da profissional (uma única linha) ----------
create table public.professional_profile (
  id boolean primary key default true check (id),
  full_name text not null check (char_length(full_name) between 2 and 200),
  crp text check (char_length(crp) <= 20),
  city text check (char_length(city) <= 120),
  address text check (char_length(address) <= 300),
  updated_at timestamptz not null default now()
);
insert into public.professional_profile (full_name, city) values ('Emanuelle Modesto', 'Juazeiro do Norte – CE');

-- ---------- Ficha do paciente ----------
alter table public.patient_identity
  add column rg text check (char_length(rg) <= 30),
  add column address text check (char_length(address) <= 300),
  add column guardian_name text check (char_length(guardian_name) <= 200),
  add column guardian_cpf text check (char_length(guardian_cpf) <= 14),
  add column plan_id uuid references public.service_plans(id) on delete set null;

-- ---------- Contratos: novas colunas ----------
alter table public.contracts
  add column therapist_id uuid references public.profiles(id) on delete restrict,
  add column plan_id uuid references public.service_plans(id) on delete restrict,
  add column status text not null default 'draft' check (status in ('draft','pending_signature','signed','voided')),
  add column format text check (format in ('presencial','online','hibrido')),
  add column price_cents int check (price_cents between 100 and 10000000),
  add column price_note text check (char_length(price_note) <= 500),
  add column extra_terms text check (char_length(extra_terms) <= 8000),
  add column start_date date,
  add column cancellation_hours smallint not null default 24 check (cancellation_hours between 0 and 168),
  add column snapshot_json jsonb,
  add column rendered_text text,
  add column signed_at timestamptz,
  add column signer_name text,
  add column signer_cpf_last4 text check (signer_cpf_last4 ~ '^[0-9]{4}$'),
  add column signature_metadata_json jsonb,
  add column voided_at timestamptz,
  add column void_reason text check (char_length(void_reason) <= 500),
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();

-- contratos anteriores: o texto é o mesmo usado no hash já registrado
update public.contracts c set
  rendered_text = concat_ws(E'\n', c.frequency, c.duration_min, c.fee, c.cancellation, c.body),
  created_at = c.published_at,
  status = case
    when exists (select 1 from public.contract_signatures s where s.contract_id = c.id) then 'signed'
    when c.superseded_at is not null then 'voided'
    else 'pending_signature' end;
update public.contracts set voided_at = superseded_at, void_reason = 'Substituído por nova versão.' where status = 'voided';
update public.contracts c set signed_at = (select min(s.signed_at) from public.contract_signatures s where s.contract_id = c.id)
  where status = 'signed';

create unique index contrato_rascunho on public.contracts (patient_id) where status = 'draft';
drop index public.contrato_vigente;
create unique index contrato_vigente on public.contracts (patient_id) where superseded_at is null and status <> 'draft';

-- ---------- Imutabilidade ----------
create function private.contract_lock() returns trigger
language plpgsql set search_path = '' as $$
declare livres text[];
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Contrato emitido não pode ser apagado.' using errcode = '42501'; end if;
    return old;
  end if;
  if old.status = 'draft' then return new; end if;
  livres := array['updated_at'];
  if old.superseded_at is null then livres := livres || 'superseded_at'::text; end if;
  if new.status <> old.status then
    if old.status = 'pending_signature' and new.status = 'signed' then
      livres := livres || array['status','signed_at','signer_name','signer_cpf_last4','signature_metadata_json'];
    elsif old.status in ('pending_signature','signed') and new.status = 'voided'
          and char_length(trim(coalesce(new.void_reason,''))) >= 5 then
      livres := livres || array['status','voided_at','void_reason'];
    else
      raise exception 'Mudança de situação não permitida.' using errcode = '42501';
    end if;
  end if;
  if (to_jsonb(new) - livres) <> (to_jsonb(old) - livres) then
    raise exception 'Contrato emitido não pode ser alterado.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger contract_lock before update or delete on public.contracts
  for each row execute function private.contract_lock();

-- ---------- Formatação e validação ----------
create function private.cpf_valido(t text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(t,''), '[^0-9]', '', 'g'); s int; r int; n int; i int;
begin
  if d !~ '^[0-9]{11}$' or d = repeat(substr(d,1,1), 11) then return false; end if;
  for n in 9..10 loop
    s := 0;
    for i in 1..n loop s := s + substr(d,i,1)::int * (n + 2 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    if r <> substr(d, n+1, 1)::int then return false; end if;
  end loop;
  return true;
end $$;

create function private.cpf_fmt(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(coalesce(t,''), '[^0-9]', '', 'g'), '^(\d{3})(\d{3})(\d{3})(\d{2})$', '\1.\2.\3-\4');
$$;
create function private.brl(c int) returns text language sql immutable set search_path = '' as $$
  select 'R$ ' || translate(to_char(c / 100.0, 'FM999,999,990.00'), ',.', '.,');
$$;

-- ---------- Texto do contrato (gerado só no banco) ----------
-- Devolve o texto, a cópia dos dados e a lista do que falta para emitir.
create function private.montar_contrato(c public.contracts, out texto text, out dados jsonb, out faltas text[])
language plpgsql stable security definer set search_path = '' as $$
declare i public.patient_identity; p public.patients; q public.professional_profile; s public.service_plans;
  menor boolean; fmt text; ciclo text; n int := 0; nl constant text := E'\n'; secoes text[] := '{}';
  contratante text; cidade text;
begin
  select * into p from public.patients where id = c.patient_id;
  select * into i from public.patient_identity where patient_id = c.patient_id;
  select * into q from public.professional_profile;
  select * into s from public.service_plans where id = c.plan_id;
  menor := p.age_group <> 'adulto';
  faltas := '{}';
  if coalesce(trim(q.crp),'') in ('', '00/00000') then faltas := faltas || 'CRP da profissional'::text; end if;
  if coalesce(trim(q.address),'') = '' then faltas := faltas || 'endereço de atendimento da profissional'::text; end if;
  if coalesce(trim(q.city),'') = '' then faltas := faltas || 'cidade da profissional'::text; end if;
  if coalesce(trim(i.full_name),'') = '' then faltas := faltas || 'nome do paciente'::text; end if;
  if i.birth_date is null then faltas := faltas || 'data de nascimento'::text; end if;
  if coalesce(trim(i.address),'') = '' then faltas := faltas || 'endereço do paciente'::text; end if;
  if menor then
    if coalesce(trim(i.guardian_name),'') = '' then faltas := faltas || 'nome do responsável legal'::text; end if;
    if not private.cpf_valido(i.guardian_cpf) then faltas := faltas || 'CPF válido do responsável legal'::text; end if;
  elsif not private.cpf_valido(i.cpf) then faltas := faltas || 'CPF válido do paciente'::text;
  end if;
  if s.id is null then faltas := faltas || 'plano'::text; end if;
  if c.start_date is null then faltas := faltas || 'data de início'::text; end if;

  cidade := coalesce(nullif(trim(q.city),''), '________');
  fmt := case c.format when 'online' then 'online' when 'hibrido' then 'híbrida (presencial e online)' else 'presencial' end;
  ciclo := case s.billing_cycle when 'monthly' then 'por mês' || coalesce(', correspondente a ' || s.sessions_per_cycle || ' sessões', '')
    when 'evaluation' then 'pela sessão de avaliação' else 'por sessão' end;

  contratante := concat('CONTRATADA: ', q.full_name, ', psicóloga inscrita no CRP sob o nº ', coalesce(nullif(trim(q.crp),''),'________'),
    ', com atendimento em ', coalesce(nullif(trim(q.address),''),'________'), ', ', cidade, '.', nl);
  if menor or coalesce(trim(i.guardian_name),'') <> '' then
    contratante := contratante || concat('PESSOA ATENDIDA: ', i.full_name, ', nascida em ', coalesce(to_char(i.birth_date,'DD/MM/YYYY'),'________'), '.', nl,
      'CONTRATANTE, na qualidade de responsável legal: ', coalesce(nullif(trim(i.guardian_name),''),'________'),
      ', CPF ', coalesce(nullif(private.cpf_fmt(i.guardian_cpf),''),'________'),
      ', residente em ', coalesce(nullif(trim(i.address),''),'________'), '.');
  else
    contratante := contratante || concat('CONTRATANTE: ', i.full_name, ', CPF ', coalesce(nullif(private.cpf_fmt(i.cpf),''),'________'),
      case when coalesce(trim(i.rg),'') <> '' then ', RG ' || trim(i.rg) else '' end,
      ', nascido(a) em ', coalesce(to_char(i.birth_date,'DD/MM/YYYY'),'________'),
      ', residente em ', coalesce(nullif(trim(i.address),''),'________'),
      case when coalesce(trim(i.phone),'') <> '' then ', telefone ' || trim(i.phone) else '' end,
      case when coalesce(trim(i.email),'') <> '' then ', e-mail ' || trim(i.email) else '' end, '.');
  end if;

  secoes := secoes || array[
    'DAS PARTES' || nl || contratante,
    'DO OBJETO' || nl || concat('Prestação de serviços de acompanhamento psicológico na modalidade ', fmt,
      ', em sessões com duração média de ', coalesce(s.duration_minutes, 50), ' minutos, com início em ',
      coalesce(to_char(c.start_date,'DD/MM/YYYY'),'________'), '. O trabalho não envolve promessa de resultado.'),
    'DOS HONORÁRIOS' || nl || concat('Plano: ', coalesce(s.name,'________'), '. Valor: ', coalesce(private.brl(c.price_cents),'________'), ' ', ciclo, '.',
      case when c.price_cents is distinct from s.price_cents and coalesce(trim(c.price_note),'') <> '' then nl || 'Condição combinada: ' || trim(c.price_note) else '' end,
      nl, 'A data e a forma de pagamento são combinadas entre as partes.'),
    'DA REMARCAÇÃO E DAS FALTAS' || nl || concat('Cancelamentos e remarcações devem ser avisados com antecedência mínima de ', c.cancellation_hours,
      ' horas. A falta sem aviso nesse prazo é cobrada como sessão realizada. Se a ausência for da psicóloga, a sessão não é cobrada ou é reposta.'),
    'DO SIGILO PROFISSIONAL' || nl || concat('A psicóloga mantém sigilo conforme o Código de Ética Profissional do Psicólogo (Resolução CFP nº 010/2005). ',
      'A quebra só ocorre nas situações previstas no Código, limitada ao estritamente necessário.',
      case when menor then nl || 'No atendimento de criança ou adolescente, é comunicado aos responsáveis o estritamente essencial para as medidas em seu benefício.' else '' end),
    'DA PROTEÇÃO DE DADOS' || nl || concat('Os dados pessoais e de saúde são tratados conforme a Lei nº 13.709/2018 (LGPD), para a prestação do serviço e o cumprimento de obrigações legais e profissionais. ',
      'O registro documental é guardado por no mínimo cinco anos, conforme as normas do CFP. A pessoa titular pode pedir acesso, correção e outras providências pelo portal.')];
  if c.format in ('online','hibrido') then
    secoes := secoes || ('DO ATENDIMENTO ONLINE' || nl || 'O atendimento mediado por tecnologia segue a Resolução CFP nº 09/2024. Cada parte cuida para que a sessão ocorra em local reservado e com conexão adequada. Não há gravação sem consentimento expresso das duas partes.');
  end if;
  secoes := secoes || array[
    'DAS URGÊNCIAS' || nl || 'O portal e as mensagens não são acompanhados em tempo real. Em risco imediato, procurar o SAMU (192), um pronto atendimento ou o CVV (188).',
    'DO ENCERRAMENTO' || nl || 'Qualquer das partes pode encerrar o contrato mediante comunicação à outra, permanecendo devidos os serviços já prestados. A psicóloga orienta sobre a continuidade do cuidado quando necessário.'];
  if coalesce(trim(c.extra_terms),'') <> '' then secoes := secoes || ('DAS CONDIÇÕES ADICIONAIS' || nl || trim(c.extra_terms)); end if;
  secoes := secoes || ('DO FORO' || nl || 'Fica eleito o foro da comarca de ' || cidade || ' para questões deste contrato, ressalvado o foro garantido por lei ao consumidor.');

  texto := 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS PSICOLÓGICOS' || nl || 'Versão ' || c.version;
  for n in 1..array_length(secoes,1) loop texto := texto || nl || nl || n || '. ' || secoes[n]; end loop;

  dados := jsonb_build_object(
    'paciente', jsonb_build_object('full_name', i.full_name, 'cpf', i.cpf, 'rg', i.rg, 'birth_date', i.birth_date,
      'phone', i.phone, 'email', i.email, 'address', i.address, 'guardian_name', i.guardian_name,
      'guardian_cpf', i.guardian_cpf, 'age_group', p.age_group),
    'profissional', jsonb_build_object('full_name', q.full_name, 'crp', q.crp, 'city', q.city, 'address', q.address),
    'plano', to_jsonb(s), 'valor_cents', c.price_cents, 'observacao_valor', c.price_note,
    'formato', c.format, 'inicio', c.start_date, 'antecedencia_horas', c.cancellation_hours);
end $$;

-- ---------- Ações ----------
drop function public.publish_contract(uuid, text, int, text, text, text);
drop function public.sign_contract(uuid);

create function public.save_contract_draft(p_patient uuid, p_plan uuid, p_price_cents int, p_price_note text,
  p_format text, p_start date, p_hours int, p_extra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.contracts; s public.service_plans; m record;
begin
  perform private.exigir_psicologa();
  perform pg_advisory_xact_lock(hashtext(p_patient::text));
  select * into s from public.service_plans where id = p_plan and is_active;
  if s.id is null then raise exception 'Escolha um plano ativo.' using errcode = 'P0001'; end if;
  if p_price_cents is distinct from s.price_cents and char_length(trim(coalesce(p_price_note,''))) < 5 then
    raise exception 'O valor difere do plano: registre a observação.' using errcode = 'P0001';
  end if;
  select * into c from public.contracts where patient_id = p_patient and status = 'draft';
  if c.id is null then
    insert into public.contracts (patient_id, version, frequency, duration_min, fee, cancellation, body, therapist_id)
    values (p_patient, (select coalesce(max(version),0) + 1 from public.contracts where patient_id = p_patient),
      'rascunho', 50, 'rascunho', 'rascunho', 'rascunho', (select auth.uid()))
    returning * into c;
  end if;
  c.plan_id := s.id; c.price_cents := p_price_cents; c.price_note := nullif(trim(p_price_note),'');
  c.format := p_format; c.start_date := p_start; c.cancellation_hours := coalesce(p_hours, 24);
  c.extra_terms := nullif(trim(p_extra),''); c.therapist_id := (select auth.uid());
  select * into m from private.montar_contrato(c);
  update public.contracts set plan_id = c.plan_id, price_cents = c.price_cents, price_note = c.price_note,
    format = c.format, start_date = c.start_date, cancellation_hours = c.cancellation_hours,
    extra_terms = c.extra_terms, therapist_id = c.therapist_id,
    frequency = case s.billing_cycle when 'monthly' then 'Mensal' when 'evaluation' then 'Avaliação' else 'Por sessão' end,
    duration_min = s.duration_minutes, fee = private.brl(c.price_cents),
    cancellation = 'Antecedência mínima de ' || c.cancellation_hours || ' horas.',
    body = m.texto, rendered_text = m.texto, snapshot_json = m.dados, updated_at = now()
  where id = c.id;
  return jsonb_build_object('id', c.id, 'faltas', to_jsonb(m.faltas));
end $$;

create function public.issue_contract(p_contract uuid)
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
  update public.contracts set superseded_at = now(),
      status = case when status = 'pending_signature' then 'voided' else status end,
      voided_at = case when status = 'pending_signature' then now() else voided_at end,
      void_reason = case when status = 'pending_signature' then 'Substituído por nova versão.' else void_reason end,
      updated_at = now()
    where patient_id = c.patient_id and superseded_at is null and status <> 'draft';
  update public.contracts set status = 'pending_signature', published_at = now(), updated_at = now() where id = c.id;
end $$;

-- Aceite eletrônico. O banco confere o texto visto (hash), o CPF e quem pode assinar.
create function public.sign_contract(p_contract uuid, p_hash text, p_name text, p_cpf text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.contracts; h text; d text := regexp_replace(coalesce(p_cpf,''), '[^0-9]', '', 'g');
  esperado text; cab jsonb; rel text;
begin
  select * into c from public.contracts where id = p_contract and superseded_at is null for update;
  rel := private.relation_to(c.patient_id);
  if c.id is null or c.status <> 'pending_signature' or not private.signs_contract(c.patient_id) then
    raise exception 'Contrato indisponível para assinatura.' using errcode = '42501';
  end if;
  h := encode(sha256(convert_to(c.rendered_text, 'UTF8')), 'hex');
  if p_hash is distinct from h then
    raise exception 'O texto mudou. Recarregue a página e leia novamente.' using errcode = 'P0001';
  end if;
  if char_length(trim(coalesce(p_name,''))) < 5 then
    raise exception 'Informe o nome completo.' using errcode = 'P0001';
  end if;
  if not private.cpf_valido(d) then raise exception 'CPF inválido.' using errcode = 'P0001'; end if;
  select regexp_replace(coalesce(case when rel = 'responsavel' then guardian_cpf else cpf end, ''), '[^0-9]', '', 'g')
    into esperado from public.patient_identity where patient_id = c.patient_id;
  if esperado <> '' and esperado <> d then
    raise exception 'O CPF não confere com o cadastro. Fale com a psicóloga.' using errcode = 'P0001';
  end if;
  cab := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  insert into public.contract_signatures (contract_id, patient_id, user_id, content_hash)
  values (c.id, c.patient_id, (select auth.uid()), h);
  update public.contracts set status = 'signed', signed_at = now(), signer_name = trim(p_name),
    signer_cpf_last4 = right(d, 4), updated_at = now(),
    signature_metadata_json = jsonb_build_object('hash_sha256', h, 'relacao', rel,
      'user_agent', left(cab->>'user-agent', 300), 'origem', left(cab->>'origin', 200),
      'metodo', 'aceite eletrônico em conta autenticada')
  where id = c.id;
end $$;

create function public.void_contract(p_contract uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_psicologa();
  if char_length(trim(coalesce(p_reason,''))) < 5 then
    raise exception 'Escreva a justificativa.' using errcode = 'P0001';
  end if;
  update public.contracts set status = 'voided', voided_at = now(), void_reason = trim(p_reason),
    superseded_at = coalesce(superseded_at, now()), updated_at = now()
  where id = p_contract and status in ('pending_signature','signed');
  if not found then raise exception 'Contrato não encontrado.' using errcode = 'P0001'; end if;
end $$;

-- rascunho não conta na situação dos documentos
do $$
declare d text := pg_get_functiondef('public.document_status()'::regprocedure);
begin
  d := replace(d, 'ct.superseded_at is null', 'ct.superseded_at is null and ct.status <> ''draft''');
  execute d;
end $$;

-- ---------- Permissões ----------
revoke all on public.service_plans, public.professional_profile from anon, authenticated;
grant select on public.service_plans, public.professional_profile to authenticated;
grant insert (slug, name, modality, price_cents, billing_cycle, sessions_per_cycle, duration_minutes, is_active, sort_order),
      update (name, modality, price_cents, billing_cycle, sessions_per_cycle, duration_minutes, is_active, sort_order, updated_at)
  on public.service_plans to authenticated;
grant update (full_name, crp, city, address, updated_at) on public.professional_profile to authenticated;
grant update (rg, address, guardian_name, guardian_cpf, plan_id) on public.patient_identity to authenticated;

alter table public.service_plans enable row level security;
alter table public.professional_profile enable row level security;
create policy ler on public.service_plans for select to authenticated
  using (private.is_psicologa() or (is_active and private.has_active_link()));
create policy psi_criar on public.service_plans for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.service_plans for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());
create policy ler on public.professional_profile for select to authenticated
  using (private.is_psicologa() or private.has_active_link());
create policy psi_editar on public.professional_profile for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

drop policy ler on public.contracts;
create policy ler on public.contracts for select to authenticated
  using (private.is_psicologa() or (status <> 'draft' and private.signs_contract(patient_id)));

revoke execute on function private.contract_lock(), private.cpf_valido(text), private.cpf_fmt(text), private.brl(int),
  private.montar_contrato(public.contracts) from public, anon, authenticated;
revoke execute on function public.save_contract_draft(uuid, uuid, int, text, text, date, int, text),
  public.issue_contract(uuid), public.sign_contract(uuid, text, text, text), public.void_contract(uuid, text) from public, anon;
grant execute on function public.save_contract_draft(uuid, uuid, int, text, text, date, int, text),
  public.issue_contract(uuid), public.sign_contract(uuid, text, text, text), public.void_contract(uuid, text) to authenticated;

commit;
notify pgrst, 'reload schema';
