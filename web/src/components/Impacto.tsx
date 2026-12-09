import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarClock, Coins, FileDown, Sheet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { API, api, fmtFecha, fmtMes, fmtMillones, fmtNum, fmtPct, nombreObra, qs, titulo, type Nivel } from '../api'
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
  metodo?: 'avance' | 'riesgo'
  condicionado?: boolean
  avance_fisico?: number
  avance_al?: string
  faltan_dias?: number
  validacion_avance?: ValidacionAvance
}
interface MetricaAvance {
  observaciones: number
  error_mediano_dias: number
  cobertura: number
  ancho_mediano_dias: number
}
interface ValidacionAvance {
  ajuste_hasta: number
  prueba_desde: number
  tabla: MetricaAvance
  ritmo_lineal: MetricaAvance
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

function NotaAvance({ v }: { v: ValidacionAvance }) {
  return (
    <p className="text-xs text-slate-500">
      Comprobado con {fmtNum(v.tabla.observaciones)} informes de avance de {v.prueba_desde} en adelante, que el cálculo no usó: se equivoca en{' '}
      <b className="text-slate-800">{fmtNum(v.tabla.error_mediano_dias)} días</b> (mediana) y {fmtPct(v.tabla.cobertura)} terminó dentro del rango, para un objetivo de 80 %.
      Proyectar el ritmo promedio de avance se equivoca en {fmtNum(v.ritmo_lineal.error_mediano_dias)} días: el último tramo de una obra suele tardar más.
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
  const hoy = new Date().toISOString().slice(0, 10)
  const ini = Math.min(t(d.fin_programado), t(d.termino_desde), t(hoy))
  const fin = t(d.termino_hasta)
  const pos = (iso: string) => `${(100 * (t(iso) - ini)) / Math.max(1, fin - ini)}%`
  // la marca de hoy solo se dibuja si no se superpone con otra etiqueta (12 % del ancho)
  const lejos = (iso: string, otras: string[]) => otras.every((o) => Math.abs(t(iso) - t(o)) > 0.12 * Math.max(1, fin - ini))
  const porAvance = d.metodo === 'avance' && d.avance_fisico != null && !!d.avance_al
  const meses = (dias: number) => Math.max(1, Math.round(dias / 30.44))
  const vencidaAlReporte = porAvance && d.avance_al! > d.fin_programado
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
            Lo más probable: <b className="text-white">{fmtFecha(d.termino_probable)}</b>. Su plazo original vencía el {fmtFecha(d.fin_programado)}.
          </p>
          {porAvance && (
            <p className="mt-1 text-sm text-slate-600">
              Con <b className="text-slate-900">{fmtNum(d.avance_fisico, 1)} %</b> de avance reportado ({fmtMes(d.avance_al)}): de las obras ya terminadas que reportaron un avance parecido
              {vencidaAlReporte ? ' con el plazo ya vencido' : ''}, la mitad tardó más de {meses((t(d.termino_probable) - t(d.avance_al!)) / 864e5)} meses en terminar desde ese reporte.
            </p>
          )}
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
          ...(lejos(hoy, [d.fin_programado, d.termino_probable, d.termino_desde, d.termino_hasta]) ? [{ f: hoy, l: 'Hoy', c: 'bg-slate-400', arriba: false }] : []),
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
        {porAvance && d.faltan_dias != null ? (
          <div className="rounded-lg bg-white/[0.04] p-3">
            <dt className="text-xs text-slate-500">Le faltaría, desde hoy (lo más probable)</dt>
            <dd className="num font-display text-xl font-bold text-white">{fmtNum(Math.max(0, d.faltan_dias))} días</dd>
          </div>
        ) : (
          <div className="rounded-lg bg-white/[0.04] p-3">
            <dt className="text-xs text-slate-500">Atraso más probable</dt>
            <dd className="num font-display text-xl font-bold text-white">{fmtNum(d.dias_atraso_mediana)} días</dd>
          </div>
        )}
        <div className="rounded-lg bg-white/[0.04] p-3">
          <dt className="text-xs text-slate-500">Atraso promedio esperado</dt>
          <dd className="num font-display text-xl font-bold text-white">{fmtNum(d.dias_atraso_esperados)} días</dd>
        </div>
        <div className="rounded-lg bg-white/[0.04] p-3">
          <dt className="text-xs text-slate-500">{porAvance ? 'Reportes de obras parecidas ya terminadas' : 'Obras parecidas que ya terminaron'}</dt>
          <dd className="num font-display text-xl font-bold text-white">{fmtNum(d.obras_base)}</dd>
        </div>
      </dl>
      <details className="mt-3 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold text-marca-700">Cómo se calcula</summary>
        <div className="mt-2 space-y-2">
          {porAvance ? (
            <p>
              Se toman los informes mensuales de avance físico que las entidades registran en el seguimiento de inversiones del MEF y se cruzan con la fecha real de término que
              publica INFOBRAS. Así se sabe, para miles de obras ya terminadas, cuántos días les faltaban cuando reportaron un avance parecido a este, en proporción a su plazo. El
              rango va del 10 % que terminó más rápido al 10 % que más demoró; la fecha probable es la del medio. Como esta obra siguió abierta después de su último reporte, solo
              se comparan las que también siguieron abiertas ese tiempo.
            </p>
          ) : (
            <p>
              Se buscan las obras ya terminadas que tenían un riesgo parecido al de esta y se mide cuánto se pasaron de su plazo. El rango va del 10 % que menos se atrasó al 10 %
              que más se atrasó; la fecha probable es la del medio.{d.condicionado ? ' Como el plazo ya venció, solo se comparan las que siguieron abiertas con el mismo atraso.' : ''}
            </p>
          )}
          <p>
            El costo del atraso es lo que pierde el país por tener el dinero de la obra detenido esos días, con la tasa social de descuento de {fmtPct(d.tasa_social)} anual
            ({d.fuente_tasa}). Sirve para comparar y priorizar; no es un gasto contable.
          </p>
          {porAvance && d.validacion_avance ? <NotaAvance v={d.validacion_avance} /> : <NotaValidacion v={d.validacion} />}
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
