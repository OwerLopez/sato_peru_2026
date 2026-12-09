import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Camera, ChevronLeft, ChevronRight, Database, Pause, Play, Send } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, fmtFecha, fmtMillones, fmtNum, fmtPct, nombreObra, qs, titulo, useCalibracion, type Nivel } from '../api'
import { COLOR_NIVEL } from '../lib/colores'
import { CREDITO_INFOBRAS, useFondoInfobras } from '../lib/infobras'
import { Cargando } from './ui'

/*
  Piezas del centro de control que resumen cada sección de SATO en una mirada: la obra en foco (con su foto de
  avance de INFOBRAS), la cartera de la Contraloría, quién construye, qué tipos de obra se atrasan más, si el
  sistema acierta, de cuándo son los datos y una pregunta rápida a Amauta. Todas siguen la zona elegida.
*/

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface ObraK {
  codigo_infobras: string
  nombre: string
  departamento: string
  provincia: string
  score: number
  nivel: Nivel
  entidad: string
  monto: number | null
}

/** Las obras de la Contraloría con más riesgo de la zona, una tras otra como un video, con su foto de avance. */
export function ObraEnFoco({ departamento }: { departamento: string | null }) {
  const p = { departamento, nivel: 'ALTO', limite: 6 }
  const q = useQuery({ queryKey: ['radar-k', p], queryFn: () => api<{ items: ObraK[] }>(`/radar/cartera${qs(p)}`) })
  const items = q.data?.items.slice(0, 5) ?? []
  const [i, setI] = useState(0)
  const [pausa, setPausa] = useState(sinMovimiento)
  const [encima, setEncima] = useState(false)
  const n = items.length
  const actual = n ? items[i % n] : null
  const { fondo } = useFondoInfobras(actual?.codigo_infobras, 6)
  const corriendo = n > 1 && !pausa && !encima

  useEffect(() => {
    if (!corriendo) return
    const t = window.setTimeout(() => setI((x) => (x + 1) % n), 9000)
    return () => window.clearTimeout(t)
  }, [corriendo, i, n])

  if (q.isLoading) return <Cargando filas={3} />
  if (!actual) return <p className="text-sm text-slate-500">No hay obras en riesgo alto en esta zona.</p>
  return (
    <div onMouseEnter={() => setEncima(true)} onMouseLeave={() => setEncima(false)} onFocus={() => setEncima(true)} onBlur={() => setEncima(false)}>
      <Link
        to={`/cartera/${actual.codigo_infobras}`}
        viewTransition
        className="group relative block h-52 overflow-hidden rounded-xl border border-white/10 bg-noche"
        aria-label={`Abrir la ficha: ${nombreObra(actual.nombre)}`}
      >
        {fondo ? (
          <img key={fondo.src} src={fondo.src} alt="" className="ken-burns foto-entra absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(245,183,0,0.18),transparent_60%)]" aria-hidden />
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-noche via-noche/55 to-noche/10" aria-hidden />
        <span className="absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 font-display text-sm font-bold text-noche" style={{ background: COLOR_NIVEL[actual.nivel] }}>
          {fmtPct(actual.score)}
        </span>
        <span key={actual.codigo_infobras} className="entrada-1 absolute inset-x-0 bottom-0 p-3">
          <span className="line-clamp-2 font-display text-[1.05rem] leading-tight font-semibold text-white">{nombreObra(actual.nombre)}</span>
          <span className="mt-0.5 block truncate text-xs text-slate-700">
            {titulo(actual.provincia)}, {titulo(actual.departamento)}
            {actual.monto ? ` · ${fmtMillones(actual.monto)}` : ''}
          </span>
        </span>
        {corriendo && <span key={`b${i}`} className="barra-foco absolute inset-x-0 top-0 h-0.5 origin-left bg-senal" aria-hidden />}
      </Link>
      <div className="mt-2 flex items-center gap-1">
        <button type="button" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.07] hover:text-white" onClick={() => setI((x) => (x - 1 + n) % n)} aria-label="Obra anterior">
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.07] hover:text-white" onClick={() => setPausa(!pausa)} aria-label={pausa ? 'Pasar las obras solas' : 'Detener el paso de obras'}>
          {pausa ? <Play className="size-4" /> : <Pause className="size-4" />}
        </button>
        <button type="button" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-white/[0.07] hover:text-white" onClick={() => setI((x) => (x + 1) % n)} aria-label="Obra siguiente">
          <ChevronRight className="size-4" />
        </button>
        <span className="flex flex-1 justify-center gap-1" aria-hidden>
          {items.map((x, k) => (
            <span key={x.codigo_infobras} className={`h-1.5 rounded-full transition-all ${k === i % n ? 'w-5 bg-senal' : 'w-1.5 bg-white/20'}`} />
          ))}
        </span>
        <span className="text-[0.65rem] text-slate-500" title={fondo ? `${CREDITO_INFOBRAS}, ${fondo.foto.mes}` : undefined}>
          {fondo ? (
            <span className="inline-flex items-center gap-1">
              <Camera className="size-3" aria-hidden /> INFOBRAS
            </span>
          ) : null}
        </span>
      </div>
    </div>
  )
}

/** La cartera de la Contraloría en tres barras. */
export function CarteraZona({ cartera }: { cartera: { activas: number; alto: number; medio: number; monto_activo: number; monto_alto: number; con_cuaderno: number } }) {
  const filas = [
    { l: 'En ejecución', v: cartera.activas, c: '#5fa6dc' },
    { l: 'Podrían terminar con retraso', v: cartera.alto, c: COLOR_NIVEL.ALTO },
    { l: 'Con cuaderno digital', v: cartera.con_cuaderno, c: '#f5b700' },
  ]
  const max = Math.max(...filas.map((f) => f.v), 1)
  return (
    <div className="space-y-2.5">
      {filas.map((f) => (
        <div key={f.l}>
          <div className="flex justify-between text-xs text-slate-600">
            <span>{f.l}</span>
            <b className="num text-white">{fmtNum(f.v)}</b>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="barra-crece h-full rounded-full" style={{ width: `${(100 * f.v) / max}%`, background: f.c }} />
          </div>
        </div>
      ))}
      <p className="text-xs text-slate-500">
        <b className="num text-alto">{fmtMillones(cartera.monto_alto)}</b> en obras que podrían terminar con retraso, de {fmtMillones(cartera.monto_activo)}.
      </p>
      <Link to="/cartera" viewTransition className="inline-flex items-center gap-1 text-sm font-semibold text-marca-700 hover:underline">
        Ver todas las obras <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  )
}

interface Actor {
  tipo: string
  clave: string
  nombre: string
  obras: number
  tasa: number
  tasa_nacional: number
  activas_riesgo_alto: number
}

/** Entidades que suelen terminar sus obras con retraso, en la zona. */
export function QuienConstruye({ departamento }: { departamento: string | null }) {
  const p = { tipo: 'entidad', departamento, clasificacion: 'PEOR', orden: 'activas_alto', tamanio: 4 }
  const q = useQuery({ queryKey: ['actores-centro', p], queryFn: () => api<{ total: number; items: Actor[] }>(`/actores${qs(p)}`) })
  if (q.isLoading) return <Cargando filas={3} />
  const items = q.data?.items ?? []
  if (!items.length) return <p className="text-sm text-slate-500">Ninguna entidad de esta zona está claramente por encima del promedio.</p>
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">
        <b className="num text-white">{fmtNum(q.data!.total)}</b> entidades terminan sus obras con retraso más seguido que el promedio del país.
      </p>
      <ul className="space-y-1.5">
        {items.map((a) => (
          <li key={a.clave}>
            <Link to={`/actores/${a.tipo}/${encodeURIComponent(a.clave)}`} viewTransition className="group block rounded-lg px-2 py-1.5 hover:bg-white/[0.05]">
              <span className="block truncate text-sm font-semibold text-slate-900 group-hover:text-white">{titulo(a.nombre)}</span>
              <span className="mt-1 flex items-center gap-2">
                <span className="relative h-1.5 flex-1 rounded-full bg-white/[0.08]">
                  <span className="barra-crece absolute inset-y-0 left-0 rounded-full bg-alto" style={{ width: `${Math.min(100, 100 * a.tasa)}%` }} />
                  <span className="absolute -top-0.5 h-2.5 w-0.5 bg-white/70" style={{ left: `${100 * a.tasa_nacional}%` }} title="Promedio del país" />
                </span>
                <span className="num w-10 text-right text-xs font-bold text-alto">{fmtPct(a.tasa, 0)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-[0.7rem] text-slate-500">Barra: obras que terminaron con retraso. Raya blanca: promedio del país.</p>
    </div>
  )
}

interface FilaSector {
  clave: string
  obras_con_resultado: number
  tasa_retraso_historica: number
  activas: number
}

/** Qué tipos de obra se atrasan más (historia de todo el país). */
export function TiposQueSeAtrasan() {
  const q = useQuery({ queryKey: ['comparador', 'sector'], queryFn: () => api<{ cartera: FilaSector[] }>('/comparador?por=sector') })
  if (q.isLoading) return <Cargando filas={3} />
  const filas = (q.data?.cartera ?? [])
    .filter((f) => f.obras_con_resultado >= 30 && f.tasa_retraso_historica != null)
    .sort((a, b) => b.tasa_retraso_historica - a.tasa_retraso_historica)
    .slice(0, 5)
  return (
    <div className="space-y-2">
      {filas.map((f) => (
        <div key={f.clave}>
          <div className="flex justify-between gap-2 text-xs">
            <span className="truncate text-slate-700">{titulo(f.clave)}</span>
            <b className="num text-white">{fmtPct(f.tasa_retraso_historica, 0)}</b>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="barra-crece h-full rounded-full bg-gradient-to-r from-senal to-alto" style={{ width: `${100 * f.tasa_retraso_historica}%` }} />
          </div>
        </div>
      ))}
      <Link to="/comparador" viewTransition className="inline-flex items-center gap-1 text-sm font-semibold text-marca-700 hover:underline">
        Comparar zonas y sectores <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  )
}

/** ¿Acierta? De cada 100 obras en riesgo alto, cuántas se atrasaron, frente al azar. */
export function Acierto() {
  const c = useCalibracion()
  if (c.isLoading) return <Cargando filas={2} />
  const a = c.data?.alerta_60d
  const alto = a?.niveles.find((x) => x.nivel === 'ALTO')
  if (!a || !alto) return null
  const sato = Math.round(100 * alto.tasa_observada)
  const azar = Math.max(1, Math.round(100 * a.tasa_base))
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {[
          { t: 'Al azar', v: azar, c: 'bg-slate-400' },
          { t: 'Riesgo alto de SATO', v: sato, c: 'bg-alto' },
        ].map((x) => (
          <div key={x.t} className="rounded-lg bg-white/[0.04] p-2">
            <div className="grid grid-cols-10 gap-[2px]" aria-hidden>
              {Array.from({ length: 100 }, (_, k) => (
                <span key={k} className={`aspect-square rounded-[1px] ${k < x.v ? x.c : 'bg-white/[0.07]'}`} />
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              <b className="num text-base text-white">{x.v}</b> de 100 · {x.t.toLowerCase()}
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">Obras que se atrasaron en los 60 días siguientes, en meses que el sistema no conocía.</p>
      <Link to="/laboratorio" viewTransition className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-marca-700 hover:underline">
        Cómo se comprobó <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  )
}

/** De cuándo son los datos. */
export function DatosAlDia({ cuaderno, cartera }: { cuaderno: string; cartera: string | null }) {
  const filas = [
    { l: 'Cuaderno de obra digital', o: 'OECE', f: cuaderno },
    { l: 'Obras del país', o: 'Contraloría · INFOBRAS', f: cartera },
  ]
  return (
    <div className="space-y-2">
      {filas.map((x) => (
        <div key={x.l} className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-2">
          <Database className="size-4 shrink-0 text-senal" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900">{x.l}</span>
            <span className="block text-xs text-slate-500">{x.o}</span>
          </span>
          <span className="num text-right text-sm font-semibold text-white">{x.f ? fmtFecha(x.f) : '—'}</span>
        </div>
      ))}
      <div className="flex gap-3 text-sm font-semibold">
        <Link to="/fuentes" viewTransition className="text-marca-700 hover:underline">
          Fuentes
        </Link>
        <Link to="/sistema" viewTransition className="text-marca-700 hover:underline">
          Estado del sistema
        </Link>
      </div>
    </div>
  )
}

const SUGERIDAS = ['¿Cuántas obras en riesgo alto hay en Cusco?', '¿Qué entidades de Lima se atrasan más?', '¿Qué penalidad hay por atraso?']

/** Pregunta rápida a Amauta: abre el asistente con la pregunta ya enviada (a los datos o a la ley, según la pregunta). */
export function PreguntaRapida() {
  const [t, setT] = useState('')
  const nav = useNavigate()
  const ir = (p: string) => p.trim().length >= 5 && nav(`/asistente?pregunta=${encodeURIComponent(p.trim())}`, { viewTransition: true })
  const enviar = (e: FormEvent) => {
    e.preventDefault()
    ir(t)
  }
  return (
    <div className="space-y-2">
      <form onSubmit={enviar} className="flex gap-2">
        <label className="sr-only" htmlFor="pregunta-rapida">
          Pregunta sobre las obras o la ley de contrataciones
        </label>
        <input id="pregunta-rapida" value={t} onChange={(e) => setT(e.target.value)} maxLength={300} placeholder="Escriba su pregunta" className="entrada h-10 min-w-0 flex-1" />
        <button type="submit" className="btn-primario size-10 shrink-0 p-0" aria-label="Preguntar a Amauta" disabled={t.trim().length < 5}>
          <Send className="size-4" />
        </button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {SUGERIDAS.map((s) => (
          <button key={s} type="button" onClick={() => ir(s)} className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-senal/50 hover:text-white">
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}
