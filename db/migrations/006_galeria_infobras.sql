-- 006: copia persistente de la galeria de avance de INFOBRAS (lista de fotos por obra).
--
-- La API lee la galeria del portal de la Contraloria la primera vez que alguien abre la ficha de una obra. Guardarla aqui
-- evita repetir la consulta tras cada reinicio o en cada replica, y permite mostrar la ultima copia conocida (marcada como tal)
-- si el portal no responde. Solo se guardan el mes y la direccion publica de cada foto; las imagenes siguen en INFOBRAS.
set search_path to sato, public;

create table if not exists infobras_galeria (
  codigo_infobras  text primary key,
  fotos            jsonb not null,
  total            integer not null check (total >= 0),
  consultado_en    timestamptz not null default now()
);
create index if not exists infobras_galeria_consultado_idx on infobras_galeria (consultado_en);
