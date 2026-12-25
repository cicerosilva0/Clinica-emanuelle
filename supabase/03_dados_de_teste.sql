-- SOMENTE EM PROJETO DE TESTE, com pessoas fictícias. Não executar em produção.
-- Antes: crie em Authentication > Users os e-mails abaixo (ou troque pelos seus de teste).
begin;

update public.profiles set role = 'psicologa'
 where id = (select id from auth.users where email = 'psi.teste@example.com');
update public.profiles set role = 'responsavel'
 where id = (select id from auth.users where email = 'responsavel.teste@example.com');

insert into public.consent_versions (kind, version, title, body, active) values
 ('politica','teste-1','Política de Privacidade (TESTE)','Texto fictício. Substituir pela versão revisada.',true),
 ('tcle','teste-1','TCLE (TESTE)','Texto fictício. Substituir pela versão revisada.',true),
 ('uso_portal','teste-1','Uso do portal (TESTE)','O portal não é monitorado em tempo real. Texto fictício.',true),
 ('assentimento','teste-1','Assentimento (TESTE)','Texto fictício em linguagem simples.',true);

with p as (insert into public.patients (age_group) values ('adulto') returning id),
i as (insert into public.patient_identity (patient_id, full_name) select id,'Pessoa Fictícia Adulta' from p)
insert into public.patient_access (patient_id, user_id, relation)
select p.id, u.id, 'titular' from p, auth.users u where u.email = 'adulto.teste@example.com';

with p as (insert into public.patients (age_group) values ('crianca') returning id),
i as (insert into public.patient_identity (patient_id, full_name) select id,'Criança Fictícia' from p)
insert into public.patient_access (patient_id, user_id, relation)
select p.id, u.id, 'responsavel' from p, auth.users u where u.email = 'responsavel.teste@example.com';

commit;
