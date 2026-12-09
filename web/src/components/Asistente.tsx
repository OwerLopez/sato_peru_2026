import { useMutation } from '@tanstack/react-query'
import { AlertTriangle, BookOpenCheck, ChevronDown, ExternalLink, FileText, Loader2, MessageSquareText, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent, useEffect, useRef } from 'react'
import { api, ApiError, fmtFecha } from '../api'
import { textoPrivacidad, useEstadoAsistente } from '../lib/asistente'
import { ErrorMsg } from './ui'

export type Regimen = 'LEY_30225' | 'LEY_32069'

export interface FuenteAsistente {
  n?: number
  tipo: 'NORMA' | 'ASIENTO' | 'EXPLICACION'
  id: string
  norma?: string | null
  norma_corta?: string
  articulo?: string | null
  epigrafe?: string
  numeral?: string | null
  url?: string
  version?: string
  fecha?: string
  nro_asiento?: number | null
  rol?: string | null
  texto?: string
  relevancia?: number
  refinado?: boolean
}

export interface RespuestaAsistente {
  pregunta: string
  modo: 'crag' | 'rag'
  respuesta: string
  abstencion: boolean
  citas: FuenteAsistente[]
  fuentes: FuenteAsistente[]
  candidatos_evaluados: number
  accion_crag: string | null
  consulta_reescrita: string | null
  regimen: Regimen | null
  verificacion: { citas_validas: number[]; citas_invalidas: number; soporte_lexico: number }
  latencia_s: number
  proveedor?: 'gemini' | 'local'
  cache?: boolean
}


const ACCION: Record<string, string> = {
  CORRECTA: 'Evidencia relevante encontrada en la primera búsqueda',
  AMBIGUA: 'Evidencia parcial: se reformuló la consulta y se combinaron resultados',
  INCORRECTA: 'Sin evidencia en la primera búsqueda: se reformuló la consulta',
  FUERA_DE_ALCANCE: 'La pregunta está fuera del alcance del asistente',
}

const REGIMEN_TXT: Record<Regimen, string> = { LEY_32069: 'Ley 32069 (contratos desde el 22-04-2025)', LEY_30225: 'Ley 30225 (contratos anteriores)' }

function cabecera(f: FuenteAsistente) {
  if (f.tipo === 'NORMA') return `${f.norma_corta}, art. ${f.articulo}${f.numeral ? ` (num. ${f.numeral})` : ''} — ${f.epigrafe}`
  if (f.tipo === 'EXPLICACION') return 'Estimación de riesgo calculada por SATO para esta obra'
  return `Asiento${f.nro_asiento ? ` n.° ${f.nro_asiento}` : ''} del ${fmtFecha(f.fecha ?? null)}${f.rol ? ` · ${f.rol}` : ''}`
}

/** Convierte "texto [1][3]" en texto con marcas de cita enlazadas a la lista de fuentes. */
export function ConCitas({ texto, prefijo }: { texto: string; prefijo: string }) {
  const partes = texto.split(/(\[\d{1,2}\])/g)
  return (
    <>
      {partes.map((p, i) => {
        const m = p.match(/^\[(\d{1,2})\]$/)
        return m ? (
          <a key={i} href={`#${prefijo}-f${m[1]}`} className="mx-0.5 rounded bg-marca-50 px-1 align-super text-xs font-semibold text-marca-800 no-underline hover:bg-marca-100">
            {m[1]}
          </a>
        ) : (
          <span key={i}>{p}</span>
        )
      })}
    </>
  )
}

export function Fuente({ f, n, prefijo, citada }: { f: FuenteAsistente; n: number; prefijo: string; citada: boolean }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <li id={`${prefijo}-f${n}`} className={`rounded-lg border p-3 ${citada ? 'border-marca-200 bg-marca-50/40' : 'border-linea'}`}>
      <button type="button" className="flex w-full items-start gap-2 text-left" onClick={() => setAbierta((v) => !v)} aria-expanded={abierta}>
        <span className="num mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded bg-panel text-sm font-semibold text-slate-800 ring-1 ring-slate-200">{n}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-slate-900">{cabecera(f)}</span>
          <span className="mt-0.5 block text-sm text-slate-600">
            {f.tipo === 'NORMA' ? `Texto consolidado al ${fmtFecha(f.version ?? null)}` : f.tipo === 'ASIENTO' ? 'Cuaderno de obra digital (OECE)' : 'Modelo de alerta a 60 días'}
            {f.relevancia != null && f.tipo !== 'EXPLICACION' && <> · relevancia evaluada {Math.round(f.relevancia * 100)} %</>}
            {f.refinado && <> · extracto filtrado</>}
            {!citada && <> · no citada</>}
          </span>
        </span>
        <ChevronDown className={`mt-1 size-4 shrink-0 text-slate-500 transition-transform ${abierta ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {abierta && (
        <div className="mt-2 space-y-2 pl-8">
          <p className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{f.texto}</p>
          {f.url && /^https?:\/\//.test(f.url) && (
            <a className="enlace inline-flex items-center gap-1 text-sm" href={f.url} target="_blank" rel="noopener noreferrer">
              Ver el documento oficial en gob.pe <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
        </div>
      )}
    </li>
  )
}

export function Resultado({ r, prefijo }: { r: RespuestaAsistente; prefijo: string }) {
  const citadas = new Set(r.verificacion.citas_validas)
  const accion = r.accion_crag?.split('+')[0]
  return (
    <div className="space-y-4" aria-live="polite">
      <div className={`rounded-xl border p-4 ${r.abstencion ? 'border-amber-200 bg-amber-50' : 'border-linea bg-panel'}`}>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
          {r.abstencion ? <AlertTriangle className="size-4 text-amber-600" aria-hidden /> : <BookOpenCheck className="size-4 text-marca-700" aria-hidden />}
          {r.abstencion ? 'Sin respuesta fundamentada' : 'Respuesta con fuentes verificadas'}
        </div>
        <p className="leading-relaxed text-slate-900">{r.abstencion ? r.respuesta : <ConCitas texto={r.respuesta} prefijo={prefijo} />}</p>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
        {accion && (
          <div>
            <dt className="inline font-medium text-slate-700">Control de evidencia: </dt>
            <dd className="inline">{ACCION[accion] ?? accion}</dd>
          </div>
        )}
        {r.regimen && (
          <div>
            <dt className="inline font-medium text-slate-700">Normativa aplicada: </dt>
            <dd className="inline">{REGIMEN_TXT[r.regimen]}</dd>
          </div>
        )}
        {r.consulta_reescrita && (
          <div className="sm:col-span-2">
            <dt className="inline font-medium text-slate-700">Consulta reformulada: </dt>
            <dd className="inline">{r.consulta_reescrita}</dd>
          </div>
        )}
        <div>
          <dt className="inline font-medium text-slate-700">Fuentes evaluadas: </dt>
          <dd className="inline num">
            {r.candidatos_evaluados || r.fuentes.length} · usadas {r.fuentes.length} · citadas {citadas.size}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium text-slate-700">Tiempo: </dt>
          <dd className="inline num">{r.cache ? 'respuesta guardada' : `${r.latencia_s.toLocaleString('es-PE')} s`} ({r.proveedor === 'gemini' ? 'Gemini' : 'modelo local'})</dd>
        </div>
      </dl>
      {r.fuentes.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold text-slate-900">Fuentes</h3>
          <ol className="space-y-2">
            {r.fuentes.map((f, i) => (
              <Fuente key={f.id} f={f} n={i + 1} prefijo={prefijo} citada={citadas.has(i + 1)} />
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}


export function Asistente({ cuadernoId, sugerencias, prefijo = 'asis', inicial }: { cuadernoId?: string; sugerencias: string[]; prefijo?: string; inicial?: string }) {
  const [pregunta, setPregunta] = useState(inicial ?? '')
  const [regimen, setRegimen] = useState<Regimen | ''>('')
  const estado = useEstadoAsistente()
  const m = useMutation({
    mutationFn: (p: string) =>
      api<RespuestaAsistente>('/asistente/consultar', {
        method: 'POST',
        body: JSON.stringify({ pregunta: p, modo: 'crag', regimen: cuadernoId ? null : regimen || null, cuaderno_id: cuadernoId ?? null }),
      }),
  })
  const enviar = (e?: FormEvent, p = pregunta) => {
    e?.preventDefault()
    if (p.trim().length >= 5) m.mutate(p.trim())
  }
  // pregunta que llega desde el centro de control: se envía una vez, cuando el asistente está disponible
  const enviada = useRef(false)
  useEffect(() => {
    if (!inicial || enviada.current || !estado.data?.disponible) return
    enviada.current = true
    if (inicial.trim().length >= 5) m.mutate(inicial.trim())
  }, [inicial, estado.data, m])
  const noDisponible = (estado.data && !estado.data.disponible) || estado.isError
  const motivo = estado.data?.detalle ?? 'El asistente no está disponible en este momento.'

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-marca-700" aria-hidden />
        <p>
          Responde solo con la normativa oficial{cuadernoId ? ', los asientos de esta obra y la estimación de SATO' : ''}, cita cada afirmación y se abstiene cuando no
          encuentra evidencia. {textoPrivacidad(estado.data)} Es orientación técnica, no una opinión legal.
        </p>
      </div>
      {noDisponible ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{motivo}</div>
      ) : (
        <form onSubmit={enviar} className="space-y-3">
          <label className="block">
            <span className="font-semibold text-slate-800">Su pregunta</span>
            <textarea
              className="entrada mt-1.5 min-h-24 w-full"
              maxLength={500}
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
              placeholder={cuadernoId ? '¿Por qué esta obra tiene ese nivel de riesgo y qué exige la norma?' : '¿Qué debe hacer el supervisor si la obra se retrasa?'}
            />
          </label>
          {!cuadernoId && (
            <label className="block max-w-md">
              <span className="font-semibold text-slate-800">Normativa</span>
              <select className="entrada mt-1.5 w-full" value={regimen} onChange={(e) => setRegimen(e.target.value as Regimen | '')}>
                <option value="">Ambos regímenes</option>
                <option value="LEY_32069">{REGIMEN_TXT.LEY_32069}</option>
                <option value="LEY_30225">{REGIMEN_TXT.LEY_30225}</option>
              </select>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn-primario" disabled={m.isPending || pregunta.trim().length < 5}>
              {m.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <MessageSquareText className="size-4" aria-hidden />}
              {m.isPending ? 'Buscando evidencia…' : 'Preguntar'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Preguntas sugeridas">
            {sugerencias.map((s) => (
              <button
                key={s}
                type="button"
                className="btn-fantasma btn-sm text-left"
                disabled={m.isPending}
                onClick={() => {
                  setPregunta(s)
                  enviar(undefined, s)
                }}
              >
                <FileText className="size-3.5" aria-hidden /> {s}
              </button>
            ))}
          </div>
        </form>
      )}
      {m.isPending && (
        <p className="text-sm text-slate-600">
          El modelo evalúa cada fuente antes de responder; puede tardar {estado.data?.proveedor === 'gemini' ? 'unos segundos' : 'entre 20 y 60 segundos'}.
        </p>
      )}
      {m.error && <ErrorMsg error={m.error instanceof ApiError ? m.error : new Error('No se pudo consultar al asistente.')} reintentar={() => enviar()} />}
      {m.data && <Resultado r={m.data} prefijo={prefijo} />}
    </div>
  )
}
