import { useQuery } from '@tanstack/react-query'
import { Activity, Building2, CalendarDays, Camera, ChartLine, Clock, Database, ExternalLink, FileText, HardHat, ListChecks, MapPin, Tag, TrendingUp, Wallet } from 'lucide-react'
import { Tabs } from 'radix-ui'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, ESTADO_OP, fmtFecha, fmtMes, fmtMillones, fmtNum, fmtPct, nombreObra, titulo, type Factor, type Nivel, urlSegura } from '../api'
import { ListaFactores, VecesPromedio } from '../components/Factores'
import { Ilustracion } from '../components/Ilustraciones'
import { Cifra, Cuadricula100, Ficha, LineaTiempo, Medidor } from '../components/Visual'
import { fotosDeObra, urlFoto } from '../lib/fotos'
import { CargandoPagina, Dato, ErrorMsg, InfoTip, Migas, Seccion, Vacio } from '../components/ui'
import { COLOR_NIVEL, COLORES, SERIE } from '../lib/colores'
import { NIVEL_TEXTO } from '../lib/nivel'

interface Riesgo {
  riesgo_id: number
  tipo: 'inicio' | 'seguimiento'
  fecha_corte: string
  score: number
  nivel: Nivel
  y_observado: number | null
  modelo_origen: string
}
interface Umbral {
  alto: number
  medio: number
  tasa_base_test: number
  periodo_test_desde: string
  tasa_por_nivel_test: Record<string, { filas: number; tasa_retraso_observada: number }>
}
interface Detalle {
  corte_observacion?: string | null
  version_temporal?: number | null
  obra: Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  riesgos: Riesgo[]
  explicaciones: Record<string, Factor[]>
  siaf_mensual: { mes: string; devengado: number }[]
  contraloria_paralizada: { fecha_corte: string; avance_fisico: number; causal: string }[]
  enlaces: { fuente: string; url: string }[]
  umbrales: Record<string, Umbral> | null
}

export default function CarteraDetalle() {
  const { codigo = '' } = useParams()
  const q = useQuery({ queryKey: ['cartera', codigo], queryFn: () => api<Detalle>(`/cartera/${codigo}`) })
  if (q.isLoading) return <CargandoPagina />
  if (q.error) return <ErrorMsg error={q.error} reintentar={() => q.refetch()} />
  const d = q.data!
  const o = d.obra
  const ini = d.riesgos.filter((r) => r.tipo === 'inicio').at(-1)
  const seg = d.riesgos.filter((r) => r.tipo === 'seguimiento')
  const actual = seg.at(-1) ?? ini
  const u = actual && d.umbrales ? d.umbrales[actual.tipo] : null
  const activa = o.estado_operativo === 'ACTIVA'
  const expl = actual ? d.explicaciones[actual.tipo] : undefined
  const suben = (expl ?? []).filter((f) => f.shap > 0)
  const serie = new Map<string, Record<string, number | string>>()
  d.siaf_mensual.forEach((s) => serie.set(s.mes.slice(0, 7), { mes: s.mes.slice(0, 7), devengado: Math.round(s.devengado) }))
  seg.forEach((s) => {
    const k = s.fecha_corte.slice(0, 7)
    serie.set(k, { ...(serie.get(k) ?? { mes: k }), riesgo: Math.round(1000 * s.score) / 10 })
  })
  const datos = [...serie.values()]
    .filter((x) => String(x.mes) >= String(o.fecha_inicio).slice(0, 7) || x.riesgo !== undefined)
    .sort((a, b) => String(a.mes).localeCompare(String(b.mes)))
  const tasaNivel = actual && u ? u.tasa_por_nivel_test[actual.nivel]?.tasa_retraso_observada : undefined
  const fotos = fotosDeObra(o.codigo_infobras)
  // con resultado aún abierto se muestra la estimación aunque INFOBRAS no tenga datos recientes de la obra
  const conMedidor = !!actual && (activa || o.retraso_significativo === null)
  const maxShap = Math.max(...suben.map((f) => f.shap), 0.0001)
  const infobras = d.enlaces.find((e) => /infobras/i.test(e.fuente) && urlSegura(e.url))
  const cifras = (
    [
      [<Wallet key="c" className="size-4" />, 'Costo de la obra', o.costo ? fmtMillones(o.costo) : null],
      [<Clock key="p" className="size-4" />, 'Plazo previsto', o.plazo_dias ? `${fmtNum(o.plazo_dias)} días` : null],
      [<CalendarDays key="i" className="size-4" />, 'Inicio', o.fecha_inicio ? fmtFecha(o.fecha_inicio) : null],
      [<HardHat key="e" className="size-4" />, 'Quién la ejecuta', o.contratista ? titulo(o.contratista) : null],
    ] as [ReactNode, string, string | null][]
  ).filter(([, , v]) => v)
  return (
    <div className="space-y-5">
      <Migas items={[{ a: '/cartera', l: 'Todas las obras del país' }, { l: 'Ficha de la obra' }]} />

      <section className="cartel rounded-3xl" aria-labelledby="titulo-obra">
        {fotos[0] && (
          <>
            <img src={urlFoto(fotos[0])} alt="" style={{ objectPosition: fotos[0].encuadre }} className="ken-burns absolute inset-0 h-full w-full object-cover opacity-40" />
            <div className="absolute inset-0 bg-gradient-to-r from-noche via-noche/80 to-noche/30" aria-hidden />
          </>
        )}
        <div className="cinta absolute inset-x-0 top-0 h-1.5" aria-hidden />
        <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.55fr_1fr]">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <Ficha icono={<MapPin className="size-4" />}>{[o.distrito, o.provincia, o.departamento].filter(Boolean).map(titulo).join(', ')}</Ficha>
              {o.tipo_obra && <Ficha icono={<Tag className="size-4" />}>{o.tipo_obra}</Ficha>}
              <Ficha icono={<Activity className="size-4" />}>{o.estado_ejecucion ?? ESTADO_OP[o.estado_operativo] ?? o.estado_operativo}</Ficha>
            </div>
            <h1 id="titulo-obra" title={o.nombre} className="mt-4 line-clamp-4 font-display text-2xl leading-tight font-semibold text-white sm:text-[2rem]">
              {nombreObra(o.nombre)}
            </h1>
            <p className="mt-3 flex items-center gap-2 text-slate-700">
              <Building2 className="size-4 shrink-0 text-slate-500" aria-hidden /> {o.entidad}
            </p>
            {cifras.length > 0 && (
              <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {cifras.map(([i, l, v]) => (
                  <Cifra key={l} icono={i} l={l} v={v} />
                ))}
              </dl>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {o.cuaderno_id && (
                <Link to={`/obras/${o.cuaderno_id}`} className="btn-primario rounded-full">
                  <FileText className="size-4" aria-hidden /> Ver su cuaderno de obra
                </Link>
              )}
              {infobras && (
                <a href={urlSegura(infobras.url)!} target="_blank" rel="noopener noreferrer" className="btn rounded-full">
                  <Camera className="size-4" aria-hidden /> Fotos oficiales en INFOBRAS <ExternalLink className="size-3.5" aria-hidden />
                </a>
              )}
            </div>
          </div>

          <div className="vidrio rounded-2xl p-5">
            {conMedidor && actual ? (
              <>
                <h2 className="flex items-center justify-center gap-1 text-center text-sm font-semibold text-slate-600">
                  {activa ? 'Riesgo de terminar con retraso' : 'Riesgo estimado al inicio'} <InfoTip termino="retraso_significativo" />
                </h2>
                <div className="mt-3">
                  <Medidor
                    posicion={actual.score}
                    color={COLOR_NIVEL[actual.nivel]}
                    valor={NIVEL_TEXTO[actual.nivel]}
                    unidad={
                      <>
                        <span className="num font-semibold text-slate-900">{fmtPct(actual.score)}</span> de probabilidad
                      </>
                    }
                    etiqueta={`Riesgo ${NIVEL_TEXTO[actual.nivel].toLowerCase()}, ${fmtPct(actual.score)} de probabilidad de terminar con retraso`}
                  />
                </div>
                <div className="mt-2 text-center">
                  <VecesPromedio score={actual.score} base={u?.tasa_base_test} />
                </div>
                {o.fecha_inicio && o.fin_programado && (
                  <div className="mt-5">
                    <LineaTiempo desde={o.fecha_inicio} hasta={o.fin_programado} etiquetaDesde="Inicio" etiquetaHasta="Debe terminar" />
                  </div>
                )}
                {!activa && <p className="mt-3 text-center text-xs text-slate-500">INFOBRAS no tiene datos recientes de esta obra.</p>}
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <Ilustracion nombre="obras" className="h-24 w-32" />
                <p className="text-slate-700">
                  {o.retraso_significativo === null
                    ? 'Resultado aún no determinable.'
                    : o.retraso_significativo
                      ? `Terminó con retraso${o.sobreplazo !== null ? `: se extendió ${fmtPct(o.sobreplazo)} de su plazo` : ''}.`
                      : 'Terminó sin retraso significativo.'}
                </p>
                {ini && <p className="text-sm text-slate-500">Al inicio, SATO estimó {fmtPct(ini.score)} (riesgo {NIVEL_TEXTO[ini.nivel].toLowerCase()}).</p>}
              </div>
            )}
          </div>
        </div>
      </section>

      {conMedidor && actual && (
        <div className="grid gap-5 lg:grid-cols-3">
          <section className="tarjeta p-5 lg:col-span-2" aria-labelledby="t-razones">
            <h2 id="t-razones" className="font-display text-xl font-semibold text-tinta">
              Por qué está en este nivel
            </h2>
            {suben.length ? (
              <ol className="mt-4 grid gap-3 md:grid-cols-3">
                {suben.slice(0, 3).map((f) => (
                  <li key={f.feature} className="rounded-xl border border-alto/25 bg-alto-suave/40 p-4">
                    <span className="grid size-9 place-items-center rounded-lg bg-alto/20 text-alto">
                      <TrendingUp className="size-5" aria-hidden />
                    </span>
                    <p className="mt-2.5 text-sm leading-snug text-slate-900">{f.descripcion}</p>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" role="img" aria-label={`Peso relativo ${Math.round((100 * f.shap) / maxShap)} de 100`}>
                      <div className="h-full rounded-full bg-alto" style={{ width: `${(100 * f.shap) / maxShap}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-slate-500">No hay señales que eleven el riesgo registradas para esta estimación.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">
              {actual.tipo === 'seguimiento' ? `Seguimiento mensual con la ejecución del gasto, corte ${fmtFecha(actual.fecha_corte)}.` : `Estimación al inicio de la obra (${fmtFecha(actual.fecha_corte)}).`}
            </p>
          </section>
          <section className="tarjeta p-5" aria-labelledby="t-acierto">
            <h2 id="t-acierto" className="font-display text-xl font-semibold text-tinta">
              ¿Qué tan seguido acierta?
            </h2>
            {u && tasaNivel !== undefined ? (
              <>
                <Cuadricula100 className="mt-4" de={Math.round(100 * tasaNivel)} color={COLOR_NIVEL[actual.nivel]} etiqueta={`${Math.round(100 * tasaNivel)} de cada 100 obras en este nivel terminaron con retraso`} />
                <p className="mt-3 text-sm text-slate-700">
                  <b className="num text-white">{Math.round(100 * tasaNivel)} de cada 100</b> obras en riesgo {NIVEL_TEXTO[actual.nivel].toLowerCase()} terminaron con retraso. En promedio:{' '}
                  <span className="num">{Math.round(100 * u.tasa_base_test)}</span>.
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Sin datos de validación para este nivel.</p>
            )}
          </section>
        </div>
      )}

      {fotos.length > 0 && (
        <section aria-labelledby="t-fotos">
          <h2 id="t-fotos" className="mb-3 font-display text-xl font-semibold text-tinta">
            Fotos
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fotos.map((f) => (
              <figure key={f.archivo} className="tarjeta overflow-hidden p-0">
                <img src={urlFoto(f)} alt={`${f.titulo}, ${f.lugar}`} loading="lazy" style={{ objectPosition: f.encuadre }} className="aspect-[16/10] w-full object-cover" />
                <figcaption className="p-3 text-xs text-slate-500">
                  <b className="block text-sm text-slate-900">{f.titulo}</b>
                  {f.muestra === 'lugar' ? 'Lugar donde se ejecuta la obra. ' : ''}
                  <a href={f.origen} target="_blank" rel="noreferrer" className="hover:underline">
                    Foto: {f.autor} · {f.licencia} · Wikimedia Commons
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {d.corte_observacion && (
        <p className="text-xs text-slate-500">
          Corte de INFOBRAS: {fmtFecha(d.corte_observacion)}.
          {!d.version_temporal && ' Las probabilidades corresponden a un modelo histórico pendiente de reevaluación temporal.'}
        </p>
      )}

      <Tabs.Root defaultValue="factores">
        <Tabs.List className="pestanas" aria-label="Secciones de la ficha">
          <Tabs.Trigger value="factores" className="pestana">
            <ListChecks className="size-4" aria-hidden /> Razones
          </Tabs.Trigger>
          <Tabs.Trigger value="gasto" className="pestana">
            <ChartLine className="size-4" aria-hidden /> Gasto mes a mes
          </Tabs.Trigger>
          <Tabs.Trigger value="datos" className="pestana">
            <Database className="size-4" aria-hidden /> Datos
          </Tabs.Trigger>
        </Tabs.List>
        <div className="pt-4">
          <Tabs.Content value="factores">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {(['seguimiento', 'inicio'] as const).map((t) =>
                d.explicaciones[t] ? (
                  <Seccion
                    key={t}
                    ayuda="factor"
                    titulo={t === 'seguimiento' ? 'Estimación de seguimiento mensual' : 'Estimación al inicio de la obra'}
                    subtitulo={
                      t === 'seguimiento'
                        ? `Incluye el avance del plazo y la ejecución del gasto (corte ${fmtFecha(seg.at(-1)?.fecha_corte)}).`
                        : `Solo información conocida al iniciar la obra (${fmtFecha(ini?.fecha_corte)}).`
                    }
                  >
                    <ListaFactores factores={d.explicaciones[t]} />
                  </Seccion>
                ) : null,
              )}
              {!d.explicaciones.seguimiento && !d.explicaciones.inicio && (
                <div className="tarjeta lg:col-span-2">
                  <Vacio titulo="Sin factores explicativos" texto="Las explicaciones se calculan para obras en ejecución e iniciadas desde 2022." />
                </div>
              )}
            </div>
          </Tabs.Content>
          <Tabs.Content value="gasto">
            <Seccion titulo="Ejecución del gasto (SIAF) y riesgo de seguimiento" ayuda="devengado" subtitulo="Arriba, la probabilidad estimada cada mes con la información disponible a esa fecha; abajo, el gasto devengado mensual de la inversión.">
              {datos.length === 0 ? (
                <Vacio titulo="Sin ejecución registrada" texto="La inversión no tiene gasto registrado en SIAF o la obra no tiene código único de inversión propio." />
              ) : (
                <>
                  <div className="h-56" role="img" aria-label="Riesgo estimado de retraso por mes">
                    <ResponsiveContainer>
                      <LineChart data={datos} syncId="evolucion-cartera" margin={{ left: -8, right: 12, top: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLORES.rejilla} />
                        <XAxis dataKey="mes" tick={{ fontSize: 12 }} tickFormatter={(m) => fmtMes(m + '-01')} minTickGap={16} />
                        <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} width={52} />
                        <Tooltip labelFormatter={(m) => fmtMes(m + '-01')} formatter={(v) => [`${v}\u00a0%`, 'Riesgo estimado']} />
                        <Line isAnimationActive={false} dataKey="riesgo" name="Riesgo estimado" stroke={SERIE[0]} strokeWidth={2.5} dot={false} connectNulls />
                        {o.fin_programado && (
                          <ReferenceLine x={String(o.fin_programado).slice(0, 7)} stroke="#9aacbe" strokeDasharray="5 4" label={{ value: 'fin programado', fontSize: 12, fill: '#9aacbe', position: 'insideTopLeft' }} />
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-2 h-48" role="img" aria-label="Gasto devengado mensual">
                    <ResponsiveContainer>
                      <BarChart data={datos} syncId="evolucion-cartera" margin={{ left: -8, right: 12, top: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLORES.rejilla} />
                        <XAxis dataKey="mes" tick={{ fontSize: 12 }} tickFormatter={(m) => fmtMes(m + '-01')} minTickGap={16} />
                        <YAxis tick={{ fontSize: 12 }} width={52} tickFormatter={(v) => `${(v / 1e6).toLocaleString('es-PE', { maximumFractionDigits: 1 })}\u00a0M`} />
                        <Tooltip labelFormatter={(m) => fmtMes(m + '-01')} formatter={(v) => [fmtMillones(Number(v)), 'Gasto devengado']} />
                        <Legend wrapperStyle={{ fontSize: 13 }} />
                        <Bar isAnimationActive={false} dataKey="devengado" name="Gasto devengado (millones de soles)" fill={COLORES.marca} radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </Seccion>
          </Tabs.Content>
          <Tabs.Content value="datos">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <Seccion titulo="Datos de la obra (INFOBRAS)" className="lg:col-span-2">
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Dato l="Entidad" v={o.entidad} />
                  <Dato l="Ejecutor" v={o.contratista} />
                  <Dato l="Costo de obra" v={fmtMillones(o.costo)} />
                  <Dato l="Código INFOBRAS" v={o.codigo_infobras} />
                  <Dato l="Código Único de Inversión" ayuda="cui" v={o.cui} />
                  <Dato l="Inicio" v={fmtFecha(o.fecha_inicio)} />
                  <Dato l="Plazo original" v={o.plazo_dias ? `${fmtNum(o.plazo_dias)} días` : null} />
                  <Dato l="Fin programado" v={fmtFecha(o.fin_programado)} />
                  <Dato l="Fin real" v={fmtFecha(o.fin_real)} />
                </dl>
                {d.contraloria_paralizada.length > 0 && (
                  <div className="mt-4 rounded-lg border border-red-200 bg-alto-suave p-3 text-sm text-red-900">
                    Figura en {d.contraloria_paralizada.length} {d.contraloria_paralizada.length === 1 ? 'reporte' : 'reportes'} de obras paralizadas de la Contraloría (último:{' '}
                    {fmtFecha(d.contraloria_paralizada.at(-1)!.fecha_corte)}).
                  </div>
                )}
              </Seccion>
              <Seccion titulo="Fuentes oficiales">
                <ul className="space-y-2">
                  {d.enlaces.filter((e) => urlSegura(e.url)).map((e) => (
                    <li key={e.url}>
                      <a href={urlSegura(e.url)!} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-lg border border-linea px-3 py-2 text-sm text-slate-700 hover:border-marca-200 hover:bg-marca-50">
                        {e.fuente}
                        <ExternalLink className="size-4 text-slate-400" />
                      </a>
                    </li>
                  ))}
                </ul>
              </Seccion>
            </div>
          </Tabs.Content>
        </div>
      </Tabs.Root>
    </div>
  )
}
