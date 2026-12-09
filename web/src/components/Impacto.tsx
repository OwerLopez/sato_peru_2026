import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarClock, Coins, FileDown, Sheet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { API, api, fmtFecha, fmtMillones, fmtNum, fmtPct, nombreObra, qs, titulo, type Nivel } from '../api'
import { ESTATICO } from '../estatico'
import { COLOR_NIVEL } from '../lib/colores'
import { Cargando } from './ui'

/*
  Costo del atraso y fecha probable de término (cálculo en sato/api/routes/impacto.py).
  Se muestran con su método y su validación: cuántas obras de años que el cálculo no vio terminaron dentro del rango.
*/

interface Validacion {
  obras: number
  cobertura: number | null
  cobertura_nominal: number
  anios: [number, number]
}
export interface Termino {
  disponible: boolean
  motivo?: string
  termino_probable: string
  termino_desde: string
  termino_hasta: string
  dias_atraso_mediana: number
  dias_atraso_esperados: number
  costo_atraso: number | null
  obras_base: number
  fin_programado: string
  plazo_dias: number
  tasa_social: number
  fuente_tasa: string
  validacion: Validacion
}
interface ItemImpacto {
  codigo_infobras: string
  nombre: string
  departamento: string
  provincia: string
  costo: number | null
  nivel: Nivel
  score: number
  costo_atraso: number | null
  dias_atraso_esperados: number
  termino_probable: string
}

const t = (iso: string) => new Date(`${iso}T00:00:00`).getTime()

// eslint-disable-next-line react-refresh/only-export-components
export function useTermino(codigo: string | null | undefined) {
  return useQuery({
    queryKey: ['termino', codigo],
    queryFn: () => api<Termino>(`/cartera/${codigo}/termino`),
    enabled: !!codigo && /^\d+$/.test(codigo),
    staleTime: 3600_000,
  })
}

export function NotaValidacion({ v }: { v: Validacion }) {
  if (v.cobertura == null) return null
  return (
    <p className="text-xs text-slate-500">
      Comprobado con {fmtNum(v.obras)} obras que empezaron en {v.anios[0]} y {v.anios[1]} (el cálculo no las usó):{' '}
      <b className="text-slate-800">{fmtPct(v.cobertura)}</b> terminó dentro del rango, para un objetivo de {fmtPct(v.cobertura_nominal)}.
    </p>
  )
}

/** Línea de tiempo: fin programado frente al rango probable de término. */
export function TerminoObra({ codigo }: { codigo: string | null | undefined }) {
  const q = useTermino(codigo)
  if (!codigo) return null
  if (q.isLoading) return <Cargando filas={3} />
  const d = q.data
  if (!d?.disponible) return null
  const ini = Math.min(t(d.fin_programado), t(d.termino_desde))
  const fin = t(d.termino_hasta)
  const pos = (iso: string) => `${(100 * (t(iso) - ini)) / Math.max(1, fin - ini)}%`
  return (
    <section className="tarjeta p-5" aria-labelledby="t-termino">
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-11 place-items-center rounded-xl bg-senal/15 text-senal">
          <CalendarClock className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="t-termino" className="font-display text-xl font-semibold text-tinta">
            ¿Cuándo terminaría?
          </h2>
          <p className="text-sm text-slate-600">
            Lo más probable: <b className="text-white">{fmtFecha(d.termino_probable)}</b>. Debía terminar el {fmtFecha(d.fin_programado)}.
          </p>
        </div>
        {d.costo_atraso != null && d.costo_atraso > 0 && (
          <div className="rounded-xl border border-alto/40 bg-alto/10 px-4 py-2.5 text-right">
            <span className="flex items-center justify-end gap-1.5 text-xs text-slate-600">
              <Coins className="size-3.5" aria-hidden /> Costo del atraso
            </span>
            <span className="num block font-display text-2xl font-bold text-alto">{fmtMillones(d.costo_atraso)}</span>
          </div>
        )}
      </div>

      <div className="mx-10 sm:mx-14"><div className="relative mt-12 mb-14 h-3 rounded-full bg-white/[0.06]" role="img" aria-label={`Rango probable de término: del ${fmtFecha(d.termino_desde)} al ${fmtFecha(d.termino_hasta)}`}>
        <div className="barra-crece absolute inset-y-0 rounded-full bg-gradient-to-r from-senal/60 via-alto/70 to-alto/30" style={{ left: pos(d.termino_desde), right: `calc(100% - ${pos(d.termino_hasta)})` }} />
        {[
          { f: d.fin_programado, l: 'Programado', c: 'bg-marca-500', arriba: true },
          { f: d.termino_probable, l: 'Probable', c: 'bg-white', arriba: true },
          { f: d.termino_desde, l: 'Desde', c: 'bg-senal', arriba: false },
          { f: d.termino_hasta, l: 'Hasta', c: 'bg-alto', arriba: false },
        ].map((m) => (
          <span key={m.l} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: pos(m.f) }}>
            <span className={`block size-4 rounded-full border-2 border-noche ${m.c}`} />
            <span className={`absolute left-1/2 -translate-x-1/2 text-center text-[0.7rem] whitespace-nowrap text-slate-600 ${m.arriba ? 'bottom-5' : 'top-5'}`}>
              <b className="block text-slate-900">{m.l}</b>
              {fmtFecha(m.f)}
            </span>
          </span>
        ))}
      </div></div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-white/[0.04] p-3">
          <dt className="text-xs text-slate-500">Atraso más probable</dt>
          <dd className="num font-display text-xl font-bold text-white">{fmtNum(d.dias_atraso_mediana)} días</dd>
        </div>
        <div className="rounded-lg bg-white/[0.04] p-3">
          <dt className="text-xs text-slate-500">Atraso promedio esperado</dt>
          <dd className="num font-display text-xl font-bold text-white">{fmtNum(d.dias_atraso_esperados)} días</dd>
        </div>
        <div className="rounded-lg bg-white/[0.04] p-3">
          <dt className="text-xs text-slate-500">Obras parecidas que ya terminaron</dt>
          <dd className="num font-display text-xl font-bold text-white">{fmtNum(d.obras_base)}</dd>
        </div>
      </dl>
      <details className="mt-3 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold text-marca-700">Cómo se calcula</summary>
        <div className="mt-2 space-y-2">
          <p>
            Se buscan las obras ya terminadas que tenían un riesgo parecido al de esta y se mide cuánto se pasaron de su plazo. El rango va del 10 % que menos se atrasó al 10 % que
            más se atrasó; la fecha probable es la del medio.
          </p>
          <p>
            El costo del atraso es lo que pierde el país por tener el dinero de la obra detenido esos días, con la tasa social de descuento de {fmtPct(d.tasa_social)} anual
            ({d.fuente_tasa}). Sirve para comparar y priorizar; no es un gasto contable.
          </p>
          <NotaValidacion v={d.validacion} />
        </div>
      </details>
    </section>
  )
}

/** Centro de control: obras de la zona ordenadas por los soles en juego. */
export function CostoAtrasoZona({ departamento }: { departamento: string | null }) {
  const r = useQuery({ queryKey: ['impacto-resumen', departamento], queryFn: () => api<{ costo_atraso_total: number; obras: number }>(`/impacto/resumen${qs({ departamento })}`) })
  const p = { departamento, orden: 'costo', limite: 5 }
  const q = useQuery({ queryKey: ['impacto', p], queryFn: () => api<{ items: ItemImpacto[] }>(`/impacto/cartera${qs(p)}`) })
  if (q.isLoading || r.isLoading) return <Cargando filas={3} />
  const items = q.data?.items ?? []
  const max = Math.max(...items.map((x) => x.costo_atraso ?? 0), 1)
  return (
    <div className="space-y-2.5">
      {r.data && (
        <p className="text-sm text-slate-600">
          <b className="num font-display text-2xl text-alto">{fmtMillones(r.data.costo_atraso_total)}</b>
          <span className="block text-xs text-slate-500">costo esperado de los atrasos de {fmtNum(r.data.obras)} obras en ejecución</span>
        </p>
      )}
      <ul className="space-y-1.5">
        {items.map((x) => (
          <li key={x.codigo_infobras}>
            <Link to={`/cartera/${x.codigo_infobras}`} viewTransition className="group block rounded-lg px-2 py-1.5 hover:bg-white/[0.05]">
              <span className="flex items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ background: COLOR_NIVEL[x.nivel] }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 group-hover:text-white">{nombreObra(x.nombre)}</span>
                <span className="num text-xs font-bold text-alto">{fmtMillones(x.costo_atraso ?? 0)}</span>
              </span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <span className="barra-crece block h-full rounded-full bg-alto/80" style={{ width: `${(100 * (x.costo_atraso ?? 0)) / max}%` }} />
              </span>
              <span className="mt-0.5 block truncate text-[0.7rem] text-slate-500">
                {titulo(x.provincia)} · unos {fmtNum(x.dias_atraso_esperados)} días de atraso · terminaría {fmtFecha(x.termino_probable)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/impacto" viewTransition className="inline-flex items-center gap-1 text-sm font-semibold text-marca-700 hover:underline">
        Ver todas y cómo se calcula <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  )
}

/** Descarga del informe ejecutivo de la zona (PDF para leer, Excel para trabajar los datos). */
export function DescargarInforme({ departamento, compacto = false }: { departamento: string | null; compacto?: boolean }) {
  if (ESTATICO) return null
  const q = qs({ departamento })
  const clase = compacto ? 'btn-fantasma rounded-lg px-3 py-2 text-sm' : 'btn-fantasma rounded-full'
  return (
    <div className="flex flex-wrap gap-2">
      <a href={`${API}/informe/zona.pdf${q}`} download className={compacto ? 'btn-primario rounded-lg px-3 py-2 text-sm' : 'btn-primario rounded-full'}>
        <FileDown className="size-4" aria-hidden /> Informe PDF
      </a>
      <a href={`${API}/informe/zona.xlsx${q}`} download className={clase}>
        <Sheet className="size-4" aria-hidden /> Excel
      </a>
    </div>
  )
}
