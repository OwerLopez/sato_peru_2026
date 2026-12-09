import { CircleCheck, Hourglass, OctagonPause } from 'lucide-react'
import { fmtFecha, fmtMes, fmtNum, fmtPct, type Nivel } from '../api'
import { NIVEL_TEXTO } from '../lib/nivel'

/*
  Situación de hoy de una obra de la cartera (sato/api/situacion.py). La pregunta útil cambia con ella: mientras la obra
  está dentro de su plazo se muestra el riesgo de que termine con retraso; con el plazo vencido el retraso ya es un hecho
  y se muestra cuánto lleva, cuánto avance le falta y que SATO lo había anticipado; si INFOBRAS la reporta terminada, eso.
*/

export interface Situacion {
  fase: 'EN_EJECUCION' | 'VENCIDA' | 'PARALIZADA' | 'TERMINADA' | 'SIN_DATO'
  estado: string | null
  estado_al: string | null
  fuente: 'ficha' | 'datos_abiertos' | 'cartera'
  fin_original: string | null
  fin_vigente: string | null
  reprogramado: boolean
  ampliaciones: number | null
  dias_ampliados: number | null
  dias_vencida: number
  avance_fisico: number | null
  mes_avance: string | null
  avance_al: string | null
  al_ritmo_actual: { avance_mensual: number; meses_restantes: number; termino: string } | null
}

interface RiesgoPrevio {
  fecha_corte: string
  score: number
  nivel: Nivel
}

const FUENTE: Record<Situacion['fuente'], string> = {
  ficha: 'ficha de INFOBRAS',
  datos_abiertos: 'datos abiertos de INFOBRAS',
  cartera: 'cartera de INFOBRAS',
}

/** Primer aviso de riesgo alto antes de que venciera el plazo: muestra que la alerta llegó a tiempo. */
function anticipo(riesgos: RiesgoPrevio[], fin: string | null) {
  const r = riesgos.filter((x) => x.nivel === 'ALTO' && (!fin || x.fecha_corte < fin)).sort((a, b) => a.fecha_corte.localeCompare(b.fecha_corte))[0]
  if (!r || !fin) return null
  const meses = Math.round((new Date(fin).getTime() - new Date(r.fecha_corte).getTime()) / (30.44 * 864e5))
  return meses >= 1 ? { ...r, meses } : null
}

export function AvanceFisico({ s }: { s: Situacion }) {
  if (s.avance_fisico == null) return null
  const v = Math.max(0, Math.min(100, s.avance_fisico))
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-slate-600">Avance físico reportado</span>
        <span>
          <b className="num font-display text-lg text-white">{fmtNum(s.avance_fisico, 1)} %</b>
          {s.mes_avance && <span className="ml-1 text-xs text-slate-500">({fmtMes(`${s.mes_avance}-01`)})</span>}
        </span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/[0.07]" role="img" aria-label={`Avance físico ${fmtNum(s.avance_fisico, 1)} %`}>
        <div className="h-full rounded-full bg-gradient-to-r from-senal/70 to-senal" style={{ width: `${v}%` }} />
      </div>
    </div>
  )
}

export function PanelSituacion({ s, riesgos }: { s: Situacion; riesgos: RiesgoPrevio[] }) {
  const fuente = s.estado_al ? `Estado según la ${FUENTE[s.fuente]} al ${fmtFecha(s.estado_al)}.` : null
  if (s.fase === 'TERMINADA') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <CircleCheck className="size-12 text-bajo" aria-hidden />
        <h2 className="font-display text-2xl font-semibold text-white">INFOBRAS la reporta {s.estado?.toLowerCase() ?? 'terminada'}</h2>
        {s.avance_fisico != null && <p className="text-slate-700">Con {fmtNum(s.avance_fisico, 1)} % de avance físico.</p>}
        {fuente && <p className="text-xs text-slate-500">{fuente}</p>}
      </div>
    )
  }
  const paralizada = s.fase === 'PARALIZADA'
  const previo = anticipo(riesgos, s.fin_vigente)
  return (
    <div className="flex h-full flex-col">
      <h2 className="flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-slate-600">
        {paralizada ? <OctagonPause className="size-4 text-alto" aria-hidden /> : <Hourglass className="size-4 text-alto" aria-hidden />}
        {paralizada ? 'Obra paralizada' : 'Plazo vencido: el retraso ya ocurrió'}
      </h2>
      {s.dias_vencida > 0 ? (
        <p className="mt-3 text-center">
          <span className="num block font-display text-5xl leading-none font-bold text-alto">{fmtNum(s.dias_vencida)}</span>
          <span className="text-slate-700">días de atraso hasta hoy</span>
        </p>
      ) : (
        <p className="mt-3 text-center text-slate-700">{s.estado}</p>
      )}
      <p className="mt-3 text-center text-sm text-slate-600">
        Debía terminar el <b className="text-slate-900">{fmtFecha(s.fin_vigente)}</b>
        {s.reprogramado && s.fin_original && (
          <>
            {' '}
            (plazo ya ampliado
            {s.ampliaciones ? ` ${s.ampliaciones} ${s.ampliaciones === 1 ? 'vez' : 'veces'}` : ''}; el original era el {fmtFecha(s.fin_original)})
          </>
        )}
        .
      </p>
      <div className="mt-4">
        <AvanceFisico s={s} />
      </div>
      {previo && (
        <p className="mt-4 rounded-lg border border-senal/30 bg-senal/10 p-3 text-sm text-slate-800">
          SATO la marcó en <b>riesgo {NIVEL_TEXTO[previo.nivel].toLowerCase()}</b> ({fmtPct(previo.score)}) el {fmtFecha(previo.fecha_corte)},{' '}
          <b>
            {fmtNum(previo.meses)} {previo.meses === 1 ? 'mes' : 'meses'} antes
          </b>{' '}
          de que venciera su plazo.
        </p>
      )}
      {fuente && <p className="mt-auto pt-3 text-center text-xs text-slate-500">{fuente}</p>}
    </div>
  )
}
