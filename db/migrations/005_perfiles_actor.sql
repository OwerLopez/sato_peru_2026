-- 005: perfiles de entidades contratantes y de contratistas a partir del historial oficial de INFOBRAS.
--
-- Para cada actor se cuenta su historial de obras con resultado conocido y se compara su tasa de retraso significativo con la
-- tasa nacional. No hay pesos inventados: la clasificación sale del intervalo de Wilson al 95 % de la tasa del actor.
--   * MEJOR / PEOR: el intervalo queda entero por debajo / por encima de la tasa nacional;
--   * SIMILAR: el intervalo contiene la tasa nacional;
--   * INSUFICIENTE: menos de 5 obras con resultado (no se clasifica).
-- La tasa ajustada (contracción hacia la media nacional con 10 obras de peso) sirve para ordenar sin premiar historiales cortos.
-- Las contratistas se identifican por el RUC de ejecución (los consorcios repiten nombres como "CONSORCIO SAN JUAN").
set search_path to sato, public;

drop materialized view if exists perfil_actor;
create materialized view perfil_actor as
with base as (
  select c.*, lr.nivel nivel_vigente
  from cartera_obra c left join cartera_riesgo_vigente lr on lr.codigo_infobras = c.codigo_infobras
),
nacional as (
  select avg(retraso_significativo)::float8 p0 from cartera_obra where retraso_significativo is not null
),
paralizadas as (
  select distinct codigo_infobras from contraloria_paralizada where codigo_infobras is not null
),
obras_actor as (
  select 'entidad'::text tipo, b.codigo_entidad clave, b.entidad nombre_actor, b.codigo_infobras, b.departamento, b.estado_operativo, b.nivel_vigente, b.retraso_significativo, b.sobreplazo, b.fin_real, b.costo, b.fecha_inicio from base b where b.codigo_entidad is not null
  union all
  select 'contratista', b.ruc_ejecucion, b.contratista, b.codigo_infobras, b.departamento, b.estado_operativo, b.nivel_vigente, b.retraso_significativo, b.sobreplazo, b.fin_real, b.costo, b.fecha_inicio from base b
  where b.ruc_ejecucion is not null and coalesce(b.modalidad, '') <> 'Administración directa'
),
agregado as (
  select o.tipo, o.clave,
         mode() within group (order by o.nombre_actor) nombre,
         count(distinct o.nombre_actor) nombres_distintos,
         mode() within group (order by o.departamento) departamento,
         count(distinct o.departamento) departamentos,
         count(*) obras,
         count(*) filter (where o.estado_operativo = 'ACTIVA') activas,
         count(*) filter (where o.estado_operativo = 'ACTIVA' and o.nivel_vigente = 'ALTO') activas_riesgo_alto,
         count(o.retraso_significativo) con_resultado,
         coalesce(sum(o.retraso_significativo), 0) retrasos,
         percentile_cont(0.5) within group (order by o.sobreplazo) filter (where o.fin_real is not null) sobreplazo_mediano,
         count(p.codigo_infobras) paralizadas,
         sum(o.costo) monto_total,
         min(o.fecha_inicio) primer_inicio,
         max(o.fecha_inicio) ultimo_inicio
  from obras_actor o left join paralizadas p on p.codigo_infobras = o.codigo_infobras
  group by o.tipo, o.clave
),
tasas as (
  select a.*, n.p0,
         case when a.con_resultado > 0 then a.retrasos::float8 / a.con_resultado end tasa,
         (a.retrasos + 10 * n.p0) / (a.con_resultado + 10) tasa_ajustada
  from agregado a cross join nacional n
),
wilson as (
  select t.*,
         case when con_resultado > 0 then
           ((tasa + 1.96^2 / (2 * con_resultado)) - 1.96 * sqrt(tasa * (1 - tasa) / con_resultado + 1.96^2 / (4 * con_resultado^2)))
           / (1 + 1.96^2 / con_resultado) end ic_inf,
         case when con_resultado > 0 then
           ((tasa + 1.96^2 / (2 * con_resultado)) + 1.96 * sqrt(tasa * (1 - tasa) / con_resultado + 1.96^2 / (4 * con_resultado^2)))
           / (1 + 1.96^2 / con_resultado) end ic_sup
  from tasas t
)
select w.*,
       case when con_resultado < 5 then 'INSUFICIENTE'
            when ic_sup < p0 then 'MEJOR'
            when ic_inf > p0 then 'PEOR'
            else 'SIMILAR' end clasificacion
from wilson w;

create unique index perfil_actor_pk on perfil_actor (tipo, clave);
create index perfil_actor_orden_idx on perfil_actor (tipo, obras desc);
create index perfil_actor_nombre_trgm on perfil_actor using gin (nombre gin_trgm_ops);
