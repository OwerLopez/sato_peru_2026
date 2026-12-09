-- 008: estado oficial de cada obra en ejecucion segun su ficha publica de INFOBRAS.
--
-- La copia mensual de las galerias (sato.services.galerias) lee la misma pagina que muestra las fotos; de ella se toman
-- el estado de ejecucion, el ultimo % de avance fisico reportado (y su mes), y las fechas de inicio y de fin vigente
-- (reprogramada si hubo ampliaciones). Con eso la ficha de SATO distingue una obra en plazo de una con el plazo ya
-- vencido o ya terminada, aunque el corte de la cartera sea anterior.
alter table sato.infobras_galeria add column if not exists ficha jsonb;
