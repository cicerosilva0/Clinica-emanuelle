-- 09 (OPCIONAL) - APAGA TODOS OS CONTRATOS E ACEITES, para recomeçar do zero.
--
-- ATENÇÃO: PERDA DEFINITIVA DE HISTÓRICO.
--   * Apaga contratos assinados, seus textos, hashes, datas e assinaturas.
--   * Não há como desfazer. Antes, imprima/salve em PDF o que precisar guardar e faça backup.
--   * Contratos assinados de atendimento real são documentos com obrigação de guarda:
--     use este script somente para dados de teste.
--   * NÃO apaga pacientes, sessões, prontuário nem consentimentos.
--
-- Para executar, troque NAO por APAGAR-CONTRATOS na linha abaixo e rode o arquivo inteiro.
begin;
set local app.confirmar_reset = 'NAO';

do $$ begin
  if current_setting('app.confirmar_reset', true) is distinct from 'APAGAR-CONTRATOS' then
    raise exception 'Nada foi apagado. Leia o aviso no topo do arquivo e confirme.';
  end if;
end $$;

alter table public.contracts disable trigger contract_lock;
delete from public.contract_signatures;
delete from public.contracts;
alter table public.contracts enable trigger contract_lock;

commit;
