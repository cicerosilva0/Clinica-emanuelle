-- ETAPA 4 · Ajustes para o painel da psicóloga. Executar UMA vez, depois de 01 e 02.
begin;

-- ---------- Documentos emitidos para o portal (texto) ----------
create table public.shared_documents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete restrict,
  audience text not null check (audience in ('titular','responsavel','ambos')),
  kind text not null check (kind in ('declaracao','atestado','relatorio','laudo','parecer','orientacao')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 20000),
  guardian_disclosure_confirmed boolean not null default false,
  published_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict
);
create index on public.shared_documents (patient_id, published_at desc);
alter table public.shared_evolution
  add column guardian_disclosure_confirmed boolean not null default false,
  add column revoked_at timestamptz;

-- Um único titular ativo por paciente (evita vincular a conta errada em duplicidade)
create unique index patient_access_um_titular on public.patient_access (patient_id)
  where relation = 'titular' and revoked_at is null;

-- ---------- Regras de destinatário ----------
create function private.check_audience() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g public.age_group;
begin
  select age_group into g from public.patients where id = new.patient_id;
  if g = 'crianca' and new.audience <> 'responsavel' then
    raise exception 'Criança não tem portal próprio: destine ao responsável.';
  end if;
  if g = 'adulto' and new.audience <> 'titular' then
    -- adulto: só há responsável em caso de curatela, e precisa de confirmação
    if not new.guardian_disclosure_confirmed then
      raise exception 'Confirme o compartilhamento com o responsável.';
    end if;
  end if;
  if g = 'adolescente' and new.audience <> 'titular' and not new.guardian_disclosure_confirmed then
    raise exception 'Confirme que o responsável deve receber só o essencial.';
  end if;
  return new;
end $$;
create trigger audience_check before insert on public.shared_evolution
  for each row execute function private.check_audience();
create trigger audience_check before insert on public.shared_documents
  for each row execute function private.check_audience();

create function private.check_addendum() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.addendum_of is not null and not exists (
     select 1 from public.clinical_records where id = new.addendum_of and patient_id = new.patient_id) then
    raise exception 'O adendo deve ser do mesmo paciente.';
  end if;
  return new;
end $$;
create trigger addendum_check before insert on public.clinical_records
  for each row execute function private.check_addendum();

create function private.touch_note() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger note_touch before update on public.private_notes
  for each row execute function private.touch_note();

create trigger audit_shared_documents after insert or update or delete on public.shared_documents
  for each row execute function private.audit();
create trigger audit_consent_versions after insert or update on public.consent_versions
  for each row execute function private.audit();

-- ---------- Operações do painel (cada uma confere papel + 2º fator) ----------
create function private.exigir_psicologa() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_psicologa() then
    raise exception 'Acesso restrito.' using errcode = '42501';
  end if;
end $$;

create function public.create_patient(p_name text, p_age public.age_group, p_birth date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform private.exigir_psicologa();
  if coalesce(trim(p_name), '') = '' then raise exception 'Nome obrigatório.'; end if;
  insert into public.patients (age_group) values (p_age) returning id into v;
  insert into public.patient_identity (patient_id, full_name, birth_date) values (v, trim(p_name), p_birth);
  return v;
end $$;

-- Vincula uma conta já convidada (o convite é feito no painel do Supabase)
create function public.link_access(p_patient uuid, p_email text, p_relation text)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid; papel public.app_role;
begin
  perform private.exigir_psicologa();
  select u.id, p.role into v, papel from auth.users u join public.profiles p on p.id = u.id
   where lower(u.email) = lower(trim(p_email));
  if v is null then raise exception 'Conta não encontrada. Envie o convite primeiro.'; end if;
  if papel = 'psicologa' then raise exception 'Conta da psicóloga não pode ser vinculada.'; end if;
  insert into public.patient_access (patient_id, user_id, relation) values (p_patient, v, p_relation)
  on conflict (patient_id, user_id) do update
    set relation = excluded.relation, revoked_at = null, valid_until = null;
  if p_relation = 'responsavel' then
    update public.profiles set role = 'responsavel' where id = v;
  end if;
end $$;

create function public.list_access(p_patient uuid)
returns table (id uuid, user_id uuid, email text, relation text, revoked_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_psicologa();
  return query select a.id, a.user_id, u.email::text, a.relation, a.revoked_at
    from public.patient_access a join auth.users u on u.id = a.user_id
   where a.patient_id = p_patient order by a.created_at;
end $$;

create function public.publish_document(p_kind public.doc_kind, p_version text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir_psicologa();
  if coalesce(trim(p_version),'') = '' or coalesce(trim(p_title),'') = '' or coalesce(trim(p_body),'') = '' then
    raise exception 'Preencha versão, título e texto.';
  end if;
  update public.consent_versions set active = false where kind = p_kind and active;
  insert into public.consent_versions (kind, version, title, body, active)
  values (p_kind, trim(p_version), trim(p_title), p_body, true);
end $$;

-- ---------- Permissões mais estreitas ----------
revoke all on public.patients, public.patient_identity, public.patient_access, public.consent_versions,
  public.clinical_records, public.private_notes, public.shared_evolution, public.shared_documents
  from anon, authenticated;
revoke update (active) on public.consent_versions from authenticated;
grant select on public.patients, public.patient_identity, public.patient_access, public.consent_versions,
  public.clinical_records, public.private_notes, public.shared_evolution, public.shared_documents
  to authenticated;
-- datas e autoria nunca vêm do navegador; nada de apagar o que foi publicado ou registrado
grant update (status, age_group) on public.patients to authenticated;
grant update (full_name, birth_date, phone, email, cpf, support_contact, local_health_service, updated_at)
  on public.patient_identity to authenticated;
grant update (revoked_at, valid_until) on public.patient_access to authenticated;
grant insert (patient_id, session_date, content, addendum_of) on public.clinical_records to authenticated;
grant insert (patient_id, content), update (content) on public.private_notes to authenticated;
grant insert (patient_id, audience, title, body, session_date, guardian_disclosure_confirmed),
  update (revoked_at) on public.shared_evolution to authenticated;
grant insert (patient_id, audience, kind, title, body, guardian_disclosure_confirmed),
  update (revoked_at) on public.shared_documents to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.exigir_psicologa() to authenticated;
revoke execute on function public.create_patient(text, public.age_group, date), public.link_access(uuid, text, text),
  public.list_access(uuid), public.publish_document(public.doc_kind, text, text, text) from public, anon;
grant execute on function public.create_patient(text, public.age_group, date), public.link_access(uuid, text, text),
  public.list_access(uuid), public.publish_document(public.doc_kind, text, text, text) to authenticated;

-- ---------- RLS ----------
alter table public.shared_documents enable row level security;
create policy ler on public.shared_documents for select to authenticated
  using (private.is_psicologa() or (revoked_at is null and (
         private.relation_to(patient_id) = audience
         or (audience = 'ambos' and private.relation_to(patient_id) is not null))));
create policy psi_criar on public.shared_documents for insert to authenticated
  with check (private.is_psicologa() and created_by = (select auth.uid()));
create policy psi_revogar on public.shared_documents for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

drop policy ler on public.shared_evolution;
create policy ler on public.shared_evolution for select to authenticated
  using (private.is_psicologa() or (revoked_at is null and (
         private.relation_to(patient_id) = audience
         or (audience = 'ambos' and private.relation_to(patient_id) is not null))));

commit;
