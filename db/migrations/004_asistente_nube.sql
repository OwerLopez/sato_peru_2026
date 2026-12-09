-- 004: asistente en la nube (proveedor Gemini con cuota gratuita)
--   * cache de respuestas: la misma pregunta sobre los mismos datos no vuelve a consumir cuota del proveedor;
--   * uso diario por IP: limite de consultas por dia que protege la cuota compartida del despliegue.
set search_path to sato, public;

create table if not exists asistente_cache (
  clave      text primary key,                -- SHA-256 de (pregunta normalizada, modo, regimen, obra, ultimo asiento, modelo)
  respuesta  jsonb not null,
  creado     timestamptz not null default now()
);
create index if not exists asistente_cache_creado_idx on asistente_cache (creado);

create table if not exists asistente_uso (
  ip     inet not null,
  dia    date not null,
  n      integer not null default 0,
  primary key (ip, dia)
);
