import { useQuery } from '@tanstack/react-query'
import { Handshake } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, ESTADO_OP, fmtFecha, fmtMillones, fmtNum, fmtPct, nombreObra, titulo, type Nivel } from '../api'
import { CargandoPagina, Dato, ErrorMsg, Migas, NivelBadge, Seccion, Vacio } from '../components/ui'
import { ClasificacionBadge, ReglaTasa } from '../components/Actor'
import { CLASIFICACION, TIPO_TEXTO, type Clasificacion, type PerfilActor, type TipoActor } from '../lib/actores'
import { COLORES } from '../lib/colores'

interface Grupo {
  obras: number
  con_resultado: number
  retrasos: number
}
interface Detalle {
  perfil: PerfilActor
  por_anio: (Grupo & { anio: number })[]
  por_tipo_obra: (Grupo & { tipo_obra: string })[]
  activas: { codigo_infobras: string; nombre: string; departamento: string; provincia: string; costo: number | null; fecha_inicio: string; fin_programado: string; nivel: Nivel | null; score: number | null }[]
  recientes: { codigo_infobras: string; nombre: string; departamento: string; estado_operativo: string; fecha_inicio: string; fin_real: string | null; sobreplazo: number | null; retraso_significativo: number | null; costo: number | null }[]
  contrapartes_frecuentes: { clave: string; nombre: string; clasificacion: Clasificacion; obras_juntos: number }[]
}

/** Lectura en lenguaje llano, armada solo con las cifras del perfil. */
function Lectura({ p }: { p: PerfilActor }) {
  const quien = p.tipo === 'entidad' ? 'Esta entidad' : 'Esta contratista'
  if (p.clasificacion === 'INSUFICIENTE' || p.tasa === null)
    return (
      <p>
        {quien} tiene {fmtNum(p.con_resultado)} obras con resultado conocido: no alcanza para compararla con el promedio nacional. Revise cada obra por separado.
      </p>
    )
  const rel = p.clasificacion === 'PEOR' ? 'más alta que' : p.clasificacion === 'MEJOR' ? 'más baja que' : 'parecida a'
  return (
    <p>
      De sus {fmtNum(p.con_resultado)} obras con resultado conocido, <b>{fmtNum(p.retrasos)}</b> terminaron con retraso significativo (<b>{fmtPct(p.tasa)}</b>). Es una proporción {rel} la
      del Perú ({fmtPct(p.tasa_nacional)}), y la diferencia {p.clasificacion === 'SIMILAR' ? 'no es concluyente con este número de obras' : 'se sostiene aun con el margen de error'}.
      {p.activas_riesgo_alto > 0 && (
        <>
          {' '}
          Hoy tiene <b className="text-alto">{fmtNum(p.activas_riesgo_alto)}</b> {p.activas_riesgo_alto === 1 ? 'obra' : 'obras'} en ejecución con riesgo alto de terminar con retraso.
        </>
      )}
    </p>
  )
}

function PorAnio({ datos }: { datos: Detalle['por_anio'] }) {
  const d = datos.filter((x) => x.con_resultado >= 3).map((x) => ({ ...x, tasa: Math.round((100 * x.retrasos) / x.con_resultado) }))
  if (d.length < 2) return <p className="text-sm text-slate-600">Hay muy pocos años con al menos 3 obras terminadas para mostrar una evolución.</p>
  return (
    <div className="h-56" role="img" aria-label={`Porcentaje de obras con retraso significativo por año de inicio: ${d.map((x) => `${x.anio}: ${x.tasa} %`).join(', ')}`}>
      <ResponsiveContainer>
        <BarChart data={d} margin={{ left: -18, right: 8, top: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLORES.rejilla} />
          <XAxis dataKey="anio" tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} domain={[0, 100]} unit=" %" />
          <Tooltip formatter={(v, _n, it) => [`${v} % (${it.payload.retrasos} de ${it.payload.con_resultado})`, 'Con retraso significativo']} labelFormatter={(l) => `Obras iniciadas en ${l}`} />
          <Bar isAnimationActive={false} dataKey="tasa" fill={COLORES.marca} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function ActorDetalle() {
  const { tipo: t, clave } = useParams()
  const tipo = (t === 'contratista' ? 'contratista' : 'entidad') as TipoActor
  const r = useQuery({ queryKey: ['actor', tipo, clave], queryFn: () => api<Detalle>(`/actores/${tipo}/${encodeURIComponent(clave ?? '')}`) })
  if (r.isLoading) return <CargandoPagina />
  if (r.error) return <ErrorMsg error={r.error} reintentar={() => r.refetch()} />
  const d = r.data!
  const p = d.perfil
  const otro: TipoActor = tipo === 'entidad' ? 'contratista' : 'entidad'
  return (
    <div className="space-y-6">
      <div>
        <Migas items={[{ a: `/actores${tipo === 'contratista' ? '?tipo=contratista' : ''}`, l: TIPO_TEXTO[tipo].plural }, { l: 'Perfil' }]} />
        <h1 className="titulo-pagina">{p.nombre}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
          <ClasificacionBadge c={p.clasificacion} largo />
          <span>
            {TIPO_TEXTO[tipo].clave} {p.clave}
          </span>
          {p.departamento && (
            <span>
              {titulo(p.departamento)}
              {p.departamentos > 1 ? ` y ${p.departamentos - 1} departamentos más` : ''}
            </span>
          )}
          {p.nombres_distintos > 1 && <span>Registrado con {p.nombres_distintos} nombres distintos en INFOBRAS</span>}
        </div>
      </div>

      <section className="tarjeta grid grid-cols-1 gap-6 p-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-4 text-base leading-relaxed text-slate-800">
          <Lectura p={p} />
          <ReglaTasa p={p} grande />
          <p className="text-sm text-slate-600">
            {CLASIFICACION[p.clasificacion].texto}. Punto: proporción del actor; barra: margen de error del 95 %; marca amarilla: promedio del Perú.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-slate-100 pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <Dato l="Obras registradas" v={<span className="num">{fmtNum(p.obras)}</span>} />
          <Dato l="En ejecución" v={<span className="num">{fmtNum(p.activas)}</span>} />
          <Dato l="Con resultado conocido" v={<span className="num">{fmtNum(p.con_resultado)}</span>} />
          <Dato l="Sobreplazo mediano" ayuda="retraso_significativo" v={p.sobreplazo_mediano === null ? '—' : <span className="num">{p.sobreplazo_mediano > 0 ? '+' : ''}{fmtPct(p.sobreplazo_mediano)} del plazo</span>} />
          <Dato l="En reportes de obras paralizadas" v={<span className="num">{fmtNum(p.paralizadas)} obras</span>} />
          <Dato l="Monto total" v={fmtMillones(p.monto_total)} />
          <Dato l="Obras iniciadas entre" v={`${fmtFecha(p.primer_inicio)} y ${fmtFecha(p.ultimo_inicio)}`} />
        </dl>
      </section>

      {d.activas.length > 0 && (
        <Seccion titulo="Obras en ejecución" subtitulo="Ordenadas por el riesgo estimado de terminar con retraso significativo (cartera INFOBRAS)." sinRelleno>
          <ul className="divide-y divide-slate-100">
            {d.activas.map((o) => (
              <li key={o.codigo_infobras}>
                <Link to={`/cartera/${o.codigo_infobras}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-marca-50/50 sm:px-5">
                  <span className="min-w-0">
                    <span className="line-clamp-2 font-semibold text-slate-900">{nombreObra(o.nombre)}</span>
                    <span className="mt-0.5 block text-sm text-slate-600">
                      {titulo(o.provincia)}, {titulo(o.departamento)} · {fmtMillones(o.costo)} · fin programado {fmtFecha(o.fin_programado)}
                    </span>
                  </span>
                  <NivelBadge nivel={o.nivel} score={o.score} compacto />
                </Link>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Seccion titulo="Evolución por año de inicio" subtitulo="Porcentaje de obras con retraso significativo entre las ya terminadas, por año en que empezaron.">
          <PorAnio datos={d.por_anio} />
        </Seccion>
        <Seccion titulo="Por tipo de obra" sinRelleno>
          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Tipo de obra</th>
                  <th className="text-right">Obras</th>
                  <th className="text-right">Con retraso</th>
                </tr>
              </thead>
              <tbody>
                {d.por_tipo_obra.map((x) => (
                  <tr key={x.tipo_obra}>
                    <td>{x.tipo_obra}</td>
                    <td className="num text-right">{fmtNum(x.obras)}</td>
                    <td className="num text-right">{x.con_resultado ? `${fmtPct(x.retrasos / x.con_resultado)} de ${fmtNum(x.con_resultado)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Seccion>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Seccion
          titulo={tipo === 'entidad' ? 'Contratistas con las que más trabaja' : 'Entidades con las que más trabaja'}
          subtitulo="Abra una pareja para ver el historial que comparten."
          sinRelleno
        >
          {d.contrapartes_frecuentes.length === 0 ? (
            <Vacio titulo="Sin contrapartes registradas" texto={tipo === 'entidad' ? 'Sus obras figuran por administración directa o sin RUC de ejecución.' : 'No hay entidades asociadas.'} />
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.contrapartes_frecuentes.map((c) => (
                <li key={c.clave} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <Link to={`/actores/${otro}/${c.clave}`} className="line-clamp-1 font-semibold text-slate-900 hover:text-marca-800 hover:underline">
                      {c.nombre}
                    </Link>
                    <span className="mt-0.5 flex items-center gap-2 text-sm text-slate-600">
                      <span className="num">{fmtNum(c.obras_juntos)} obras juntos</span>
                      <ClasificacionBadge c={c.clasificacion} />
                    </span>
                  </span>
                  <Link
                    to={`/evaluar?entidad=${tipo === 'entidad' ? p.clave : c.clave}&contratista=${tipo === 'entidad' ? c.clave : p.clave}`}
                    className="btn btn-sm"
                  >
                    <Handshake className="size-4" aria-hidden />
                    Ver la pareja
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Seccion>
        <Seccion titulo="Obras terminadas recientes" sinRelleno>
          <ul className="divide-y divide-slate-100">
            {d.recientes.map((o) => (
              <li key={o.codigo_infobras}>
                <Link to={`/cartera/${o.codigo_infobras}`} className="block px-4 py-3 hover:bg-marca-50/50 sm:px-5">
                  <span className="line-clamp-1 font-semibold text-slate-900">{nombreObra(o.nombre)}</span>
                  <span className="mt-0.5 block text-sm text-slate-600">
                    {ESTADO_OP[o.estado_operativo] ?? o.estado_operativo} · inicio {fmtFecha(o.fecha_inicio)} ·{' '}
                    {o.retraso_significativo === null ? (
                      'resultado no determinable'
                    ) : o.retraso_significativo ? (
                      <span className="font-medium text-alto">con retraso significativo{o.sobreplazo !== null ? ` (+${fmtPct(o.sobreplazo)})` : ''}</span>
                    ) : (
                      <span className="text-bajo">sin retraso significativo</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Seccion>
      </div>
      <p className="text-sm text-slate-600">
        Fuente: INFOBRAS (Contraloría General de la República) y reportes de obras paralizadas de la Contraloría. El historial sirve para priorizar la supervisión; los retrasos pueden
        tener causas ajenas al actor y no implican responsabilidad.
      </p>
    </div>
  )
}
