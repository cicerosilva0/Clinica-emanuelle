-- ETAPA 3 · Permissões e Row Level Security. Executar depois de 01_schema.sql.
begin;

-- 1) Começa do zero: nada para visitantes; usuários logados recebem só o necessário
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema private to authenticated;
grant execute on function private.is_psicologa(), private.relation_to(uuid),
  private.required_kinds(uuid), private.can_write(uuid),
  private.has_accepted(uuid) to authenticated;
grant execute on function public.pending_documents(uuid), public.can_write(uuid),
  public.revoke_consent(uuid) to authenticated;

grant select on public.profiles, public.patients, public.patient_identity, public.patient_access,
  public.consent_versions, public.consents, public.anamneses, public.checkins,
  public.shared_evolution, public.clinical_records, public.private_notes,
  public.data_requests, public.audit_log to authenticated;

-- Escrita limitada por coluna (datas e autoria ficam com o banco)
grant insert (patient_id, version_id) on public.consents to authenticated;
grant insert (patient_id, answers, status) on public.anamneses to authenticated;
grant update (answers, status) on public.anamneses to authenticated;
grant insert (patient_id, mood, anxiety, sleep, note) on public.checkins to authenticated;
grant insert (patient_id, kind, message) on public.data_requests to authenticated;
grant update (status, response, resolved_at) on public.data_requests to authenticated;
-- Tabelas que só a psicóloga consegue escrever (o RLS abaixo restringe)
grant insert, update on public.patients, public.patient_identity, public.patient_access,
  public.shared_evolution, public.private_notes to authenticated;
grant insert on public.consent_versions, public.clinical_records to authenticated;
grant update (active) on public.consent_versions to authenticated;
grant delete on public.shared_evolution, public.private_notes to authenticated;

-- 2) RLS em todas as tabelas
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 3) Políticas
-- profiles: ninguém altera o próprio papel (não há insert/update)
create policy ler on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_psicologa());

create policy ler on public.patients for select to authenticated
  using (private.relation_to(id) is not null or private.is_psicologa());
create policy psi_criar on public.patients for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.patients for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create policy ler on public.patient_identity for select to authenticated
  using (private.relation_to(patient_id) is not null or private.is_psicologa());
create policy psi_criar on public.patient_identity for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.patient_identity for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create policy ler on public.patient_access for select to authenticated
  using (user_id = (select auth.uid()) or private.is_psicologa());
create policy psi_criar on public.patient_access for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.patient_access for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

-- documentos: usuários vinculados leem os ativos e os que já aceitaram
create policy ler on public.consent_versions for select to authenticated
  using (active or private.is_psicologa()
         or private.has_accepted(id));
create policy psi_criar on public.consent_versions for insert to authenticated with check (private.is_psicologa());
create policy psi_editar on public.consent_versions for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create policy ler on public.consents for select to authenticated
  using (user_id = (select auth.uid()) or private.is_psicologa());
create policy aceitar on public.consents for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.consent_versions v
                where v.id = version_id and v.active
                  and v.kind = any (private.required_kinds(patient_id))));

-- anamnese: cada pessoa vê só a que ela preencheu; a psicóloga vê só as enviadas
create policy ler on public.anamneses for select to authenticated
  using ((created_by = (select auth.uid()) and private.relation_to(patient_id) is not null)
         or (status = 'enviada' and private.is_psicologa()));
create policy criar on public.anamneses for insert to authenticated
  with check (created_by = (select auth.uid()) and private.can_write(patient_id));
create policy editar_rascunho on public.anamneses for update to authenticated
  using (created_by = (select auth.uid()) and status = 'rascunho' and private.can_write(patient_id))
  with check (created_by = (select auth.uid()) and private.can_write(patient_id));

-- check-ins: privados de quem escreveu (responsável não lê os do adolescente)
create policy ler on public.checkins for select to authenticated
  using ((created_by = (select auth.uid()) and private.relation_to(patient_id) is not null)
         or private.is_psicologa());
create policy criar on public.checkins for insert to authenticated
  with check (created_by = (select auth.uid()) and private.can_write(patient_id));

create policy ler on public.shared_evolution for select to authenticated
  using (private.is_psicologa()
         or private.relation_to(patient_id) = audience
         or (audience = 'ambos' and private.relation_to(patient_id) is not null));
create policy psi_tudo on public.shared_evolution for all to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create policy psi_ler on public.clinical_records for select to authenticated using (private.is_psicologa());
create policy psi_criar on public.clinical_records for insert to authenticated
  with check (private.is_psicologa() and created_by = (select auth.uid()));

create policy psi_tudo on public.private_notes for all to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create policy ler on public.data_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.is_psicologa());
create policy criar on public.data_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and private.relation_to(patient_id) is not null);
create policy psi_responder on public.data_requests for update to authenticated
  using (private.is_psicologa()) with check (private.is_psicologa());

create policy psi_ler on public.audit_log for select to authenticated using (private.is_psicologa());

commit;
