-- ============================================================================
-- 0022_anular_adjudicacion_doc_general.sql · Observaciones de MEL (dic-2026)
-- ============================================================================
-- 1. Anular una adjudicación. Hasta ahora una adjudicación emitida no tenía
--    vuelta atrás: si el comprador no pagaba no había cómo adjudicar a otro.
--    Se agrega el estado «anulada» con quién, cuándo y por qué. El certificado
--    anulado se conserva (no se borra): la publicación vuelve a quedar activa
--    y se adjudica de nuevo con un certificado nuevo.
--
-- 2. Documentos sin movimiento asociado. El repositorio documental exigía
--    vincular cada documento a un hito (una guía, un EP, una adjudicación…).
--    Se agrega el hito «general» y un tipo «Documento general» por proceso,
--    para custodiar documentos que no respaldan un movimiento en particular.
--
-- Aditiva: no altera datos existentes. Aplicar en el SQL Editor de Supabase.
-- ============================================================================

-- ---------- 1. adjudicaciones anulables ----------
alter table adjudicaciones drop constraint if exists adjudicaciones_estado_check;
alter table adjudicaciones add constraint adjudicaciones_estado_check
  check (estado in ('adjudicada', 'pagada', 'entregada', 'anulada'));

alter table adjudicaciones add column if not exists anulada_el     timestamptz;
alter table adjudicaciones add column if not exists anulada_por    text;
alter table adjudicaciones add column if not exists anulada_motivo text;

-- ---------- 2. documentos sin movimiento asociado ----------
alter table doc_tipos drop constraint if exists doc_tipos_hito_check;
alter table doc_tipos add constraint doc_tipos_hito_check
  check (hito in ('contrato', 'despacho', 'traslado', 'estado_pago',
                  'memo', 'componente', 'comprador', 'publicacion',
                  'adjudicacion', 'general'));

-- Quién carga y quién consulta es una propuesta: el coordinador lo ajusta en
-- la pestaña «Tipos documentales». on conflict do nothing: re-ejecutar no pisa
-- lo que ya se haya ajustado.
insert into doc_tipos (codigo, proceso, nombre, descripcion, hito, vence, vigencia_meses, aviso_dias,
                       roles_carga, roles_ver, exigible_en, responsable, orden) values
  ('ch_general', 'chatarra', 'Documento general',
   'Documento del proceso de chatarra que no respalda un movimiento en particular (actas, procedimientos, correos, informes).',
   'general', false, null, 30, '{coordinador,ito,vendor,lampa,limpieza}', '{}', '{}',
   null, 95),
  ('ob_general', 'obsoletos', 'Documento general',
   'Documento de la venta de obsoletos que no respalda un movimiento en particular (actas, procedimientos, correos, informes).',
   'general', false, null, 30, '{coordinador,admin_venta}', '{}', '{}',
   null, 250)
on conflict (codigo) do nothing;
