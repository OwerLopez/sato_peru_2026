import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ErrorBar, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmtFecha, fmtMillones, fmtNum, fmtPct, nombreObra, qs, titulo, type Nivel } from '../api'
import { useAmbito } from '../ambito'
import { DescargarInforme, NotaValidacion } from '../components/Impacto'
import { Cargando, EncabezadoPagina, ErrorMsg, NivelBadge, Seccion, Segmentado } from '../components/ui'
import { COLORES } from '../lib/colores'

/* Costo del atraso: obras en ejecución ordenadas por los soles en juego, con su fecha probable de término. */

interface Item {
  codigo_infobras: string
  nombre: string
  departamento: string
  provincia: string
  entidad: string
  costo: number | null
  nivel: Nivel
  score: number
  costo_atraso: number | null
  dias_atraso_esperados: number
  termino_probable: string
  termino_desde: string
  termino_hasta: string
  fin_programado: string
}
interface Metodo {
  tasa_social: number
  fuente_tasa: string
  validacion: { obras: number; cobertura: number | null; cobertura_nominal: number; anios: [number, number] }
  tabla: Record<string, { decimo: number; n: number; q10: number; q50: number; q90: number }[]>
}

type Orden = 'costo' | 'dias' | 'riesgo'

export default function ImpactoPagina() {
  const { departamento } = useAmbito()
  const [orden, setOrden] = useState<Orden>('costo')
  const p = { departamento, orden, limite: 100 }
  const q = useQuery({ queryKey: ['impacto', p], queryFn: () => api<{ items: Item[]; total: number }>(`/impacto/cartera${qs(p)}`) })
  const r = useQuery({ queryKey: ['impacto-resumen', departamento], queryFn: () => api<{ costo_atraso_total: number; obras: number; dias_atraso_esperados_mediana: number | null }>(`/impacto/resumen${qs({ departamento })}`) })
  const m = useQuery({ queryKey: ['impacto-metodo'], queryFn: () => api<Metodo>('/impacto/metodo'), staleTime: Infinity })
  const zona = departamento ? titulo(departamento) : 'todo el Perú'
  const grafico = (m.data?.tabla.seguimiento ?? []).map((x) => ({
    decimo: `${x.decimo * 10}-${x.decimo * 10 + 10} %`,
    mediana: Math.round(100 * x.q50),
    rango: [Math.round(100 * (x.q50 - x.q10)), Math.round(100 * (x.q90 - x.q50))],
  }))
  return (
    <div className="space-y-5">
      <EncabezadoPagina
        ilustracion="comparar"
        titulo="Costo del atraso"
        descripcion={`Obras en ejecución de ${zona}, ordenadas por el dinero que el país pierde si se atrasan, con su fecha probable de término.`}
        cifras={
          r.data
            ? [
                { v: fmtMillones(r.data.costo_atraso_total), l: 'costo esperado de los atrasos', tono: 'alto' as const },
                { v: fmtNum(r.data.obras), l: 'obras en ejecución' },
                { v: `${fmtNum(r.data.dias_atraso_esperados_mediana)} días`, l: 'atraso típico esperado' },
              ]
            : undefined
        }
        acciones={<DescargarInforme departamento={departamento} />}
      />

      <Seccion titulo="Obras con más dinero en juego" accion={
        <Segmentado etiqueta="Ordenar por" valor={orden} onChange={setOrden} opciones={[{ v: 'costo', l: 'Costo del atraso' }, { v: 'dias', l: 'Días de atraso' }, { v: 'riesgo', l: 'Riesgo' }]} />
      }>
        {q.isLoading ? (
          <Cargando filas={8} />
        ) : q.error ? (
          <ErrorMsg error={q.error} reintentar={() => q.refetch()} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tabla w-full">
              <thead>
                <tr>
                  <th>Obra</th>
                  <th>Riesgo</th>
                  <th className="text-right">Costo de la obra</th>
                  <th>Debía terminar</th>
                  <th>Terminaría</th>
                  <th className="text-right">Costo del atraso</th>
                </tr>
              </thead>
              <tbody>
                {q.data!.items.map((x) => (
                  <tr key={x.codigo_infobras}>
                    <td className="max-w-md">
                      <Link to={`/cartera/${x.codigo_infobras}`} viewTransition className="line-clamp-2 font-semibold text-slate-900 hover:text-white hover:underline">
                        {nombreObra(x.nombre)}
                      </Link>
                      <span className="text-xs text-slate-500">
                        {titulo(x.provincia)}, {titulo(x.departamento)} · {titulo(x.entidad)}
                      </span>
                    </td>
                    <td>
                      <NivelBadge nivel={x.nivel} />
                      <span className="num ml-1 text-xs text-slate-500">{fmtPct(x.score)}</span>
                    </td>
                    <td className="num text-right">{x.costo ? fmtMillones(x.costo) : '—'}</td>
                    <td className="num whitespace-nowrap">{fmtFecha(x.fin_programado)}</td>
                    <td className="num whitespace-nowrap">
                      <b className="text-white">{fmtFecha(x.termino_probable)}</b>
                      <span className="block text-xs text-slate-500">
                        {fmtFecha(x.termino_desde)} a {fmtFecha(x.termino_hasta)}
                      </span>
                    </td>
                    <td className="num text-right font-bold text-alto">{fmtMillones(x.costo_atraso ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Se muestran {fmtNum(q.data!.items.length)} de {fmtNum(q.data!.total)}. El Excel trae todas.
            </p>
          </div>
        )}
      </Seccion>

      {m.data && (
        <Seccion titulo="Cómo se calcula" subtitulo="Cuánto se pasaron de su plazo las obras ya terminadas, según el riesgo que SATO les estimó">
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="h-72" role="img" aria-label="Sobreplazo mediano y rango del 80 % por grupo de riesgo">
              <ResponsiveContainer>
                <BarChart data={grafico} margin={{ left: -10, right: 8, top: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLORES.rejilla} />
                  <XAxis dataKey="decimo" tick={{ fontSize: 10 }} interval={0} angle={-25} height={46} textAnchor="end" />
                  <YAxis unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => `${v} % del plazo`} labelFormatter={(l) => `Riesgo estimado ${l}`} />
                  <Bar dataKey="mediana" name="Atraso mediano" fill="#f5b700" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                    <ErrorBar dataKey="rango" width={6} stroke="#ff6b5b" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3 text-sm text-slate-700">
              <p>
                <b className="text-white">Fecha probable.</b> Se buscan las obras ya terminadas con un riesgo parecido y se mide cuánto se pasaron de su plazo. La barra es el atraso del
                medio; la línea roja, el rango donde cayó el 80 %.
              </p>
              <p>
                <b className="text-white">Costo del atraso.</b> Lo que pierde el país por tener el dinero de la obra detenido esos días, con la tasa social de descuento de{' '}
                {fmtPct(m.data.tasa_social)} anual ({m.data.fuente_tasa}). Sirve para priorizar; no es un gasto contable.
              </p>
              <NotaValidacion v={m.data.validacion} />
            </div>
          </div>
        </Seccion>
      )}
    </div>
  )
}
