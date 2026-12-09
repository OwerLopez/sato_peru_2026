-- 007: registro de avisos inmediatos "la obra subio a riesgo alto" enviados a cada suscriptor.
--
-- Tras cada recarga, sato.services.escalamiento compara el ultimo corte de cada obra con el anterior y avisa a los
-- suscriptores de su ambito solo las obras que pasaron a nivel ALTO. Esta tabla evita repetir un aviso (misma obra,
-- mismo corte, mismo suscriptor) si la recarga o el envio se ejecutan de nuevo.
set search_path to sato, public;

create table if not exists aviso_escalamiento (
  suscripcion_id  bigint not null references suscripcion(id) on delete cascade,
  fuente          text not null check (fuente in ('cuaderno', 'cartera')),
  clave           text not null,
  fecha_corte     date not null,
  enviado_en      timestamptz not null default now(),
  primary key (suscripcion_id, fuente, clave, fecha_corte)
);
