import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUp, Building2, Loader2, RotateCcw, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { api, ApiError, nombreObra } from '../api'
import { ESTATICO } from '../estatico'
import { textoPrivacidad, useEstadoAsistente } from '../lib/asistente'
import { ConCitas, Fuente, type RespuestaAsistente } from './Asistente'

/*
  Quipu, la mascota de SATO: una supervisora de obra con casco y su cuaderno de obra. El nombre viene del quipu, el sistema de
  registro con cuerdas anudadas de los Andes, como el cuaderno de obra digital que SATO lee asiento por asiento.
  Flota abajo a la derecha en todas las pantallas y abre el asistente normativo. En la ficha de una obra, la consulta incluye
  esa obra: el asistente responde con sus asientos, su estimación de riesgo y la normativa de su régimen.
*/

const UUID = /^\/obras\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i

const SUGERENCIAS_GENERALES = [
  '¿Qué pasa si la valorización acumulada es menor al 80 % de la programada?',
  '¿Cuándo procede una ampliación de plazo?',
  '¿Qué penalidad se aplica por retraso injustificado?',
]
const SUGERENCIAS_OBRA = ['¿Por qué esta obra tiene este nivel de riesgo?', '¿Qué reportan los asientos recientes del cuaderno?', '¿Qué debe hacer la entidad si la obra se atrasa?']

export function QuipuSvg({ className = '', parpadeo = true }: { className?: string; parpadeo?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      {/* cuerpo y chaleco reflectivo */}
      <path d="M14 60c0-11 8-17 18-17s18 6 18 17z" fill="#f59e0b" />
      <path d="M26 44h12v16H26z" fill="#0f2a44" />
      <path d="M17 52h30" stroke="#fef3c7" strokeWidth="2.5" />
      {/* cara */}
      <circle cx="32" cy="30" r="14" fill="#c98a5e" />
      <g className={parpadeo ? 'quipu-ojos' : undefined}>
        <ellipse cx="26.5" cy="30" rx="2" ry="2.4" fill="#0a1c30" />
        <ellipse cx="37.5" cy="30" rx="2" ry="2.4" fill="#0a1c30" />
      </g>
      <circle cx="23" cy="35" r="2" fill="#e8a283" opacity=".8" />
      <circle cx="41" cy="35" r="2" fill="#e8a283" opacity=".8" />
      <path d="M28 36.5q4 3.2 8 0" stroke="#0a1c30" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {/* casco */}
      <path d="M16 25c0-10 7-16 16-16s16 6 16 16z" fill="#f5b700" />
      <path d="M32 9v16" stroke="#f59e0b" strokeWidth="3" />
      <path d="M12 25.5h40" stroke="#d97706" strokeWidth="3.4" strokeLinecap="round" />
      {/* cuaderno de obra con cuerdas de quipu */}
      <g transform="rotate(-8 50 50)">
        <rect x="42" y="42" width="15" height="18" rx="2" fill="#fff" stroke="#0f2a44" strokeWidth="2" />
        <path d="M45 47h9M45 51h9M45 55h6" stroke="#135c98" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="54" cy="55" r="1.4" fill="#b42318" />
      </g>
    </svg>
  )
}

interface Turno {
  id: number
  pregunta: string
  obra?: { id: string; nombre: string }
  respuesta?: RespuestaAsistente
  error?: string
}

function RespuestaCompacta({ r, prefijo }: { r: RespuestaAsistente; prefijo: string }) {
  const citadas = new Set(r.verificacion.citas_validas)
  const [verFuentes, setVerFuentes] = useState(false)
  return (
    <div className="space-y-2">
      <p className={`leading-relaxed ${r.abstencion ? 'text-amber-900' : 'text-slate-900'}`}>{r.abstencion ? r.respuesta : <ConCitas texto={r.respuesta} prefijo={prefijo} />}</p>
      {r.fuentes.length > 0 && (
        <div>
          <button type="button" className="text-xs font-semibold text-marca-700 hover:underline" onClick={() => setVerFuentes((v) => !v)} aria-expanded={verFuentes}>
            {verFuentes ? 'Ocultar' : 'Ver'} {citadas.size || r.fuentes.length} fuente{(citadas.size || r.fuentes.length) === 1 ? '' : 's'} verificada{(citadas.size || r.fuentes.length) === 1 ? '' : 's'}
          </button>
          {verFuentes && (
            <ol className="mt-2 space-y-1.5 text-sm">
              {r.fuentes.map((f, i) => (
                <Fuente key={f.id} f={f} n={i + 1} prefijo={prefijo} citada={citadas.has(i + 1)} />
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}

export function Mascota() {
  const { pathname } = useLocation()
  const obraId = pathname.match(UUID)?.[1]
  const obra = useQuery({
    queryKey: ['obra', obraId],
    queryFn: () => api<{ obra: { denominacion: string } }>(`/obras/${obraId}`),
    enabled: !!obraId,
    staleTime: 5 * 60_000,
  })
  const estado = useEstadoAsistente()
  const [abierto, setAbierto] = useState(false)
  const [saludo, setSaludo] = useState(false)
  const [pregunta, setPregunta] = useState('')
  const [turnos, setTurnos] = useState<Turno[]>([])
  const lista = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLTextAreaElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const idPanel = useId()
  const secuencia = useRef(0)

  const contexto = obraId && obra.data ? { id: obraId, nombre: nombreObra(obra.data.obra.denominacion) } : undefined

  // al bajar por la página el botón se reduce para no tapar tablas ni textos; vuelve a su tamaño al subir
  const [compacto, setCompacto] = useState(false)
  useEffect(() => {
    let previo = window.scrollY
    const alDesplazar = () => {
      const y = window.scrollY
      if (Math.abs(y - previo) > 24) {
        setCompacto(y > previo && y > 160)
        previo = y
      }
    }
    window.addEventListener('scroll', alDesplazar, { passive: true })
    return () => window.removeEventListener('scroll', alDesplazar)
  }, [])

  // saludo una vez por sesión, unos segundos después de entrar (no interrumpe la lectura inicial)
  useEffect(() => {
    if (sessionStorage.getItem('quipu:saludo')) return
    const t = setTimeout(() => {
      setSaludo(true)
      sessionStorage.setItem('quipu:saludo', '1')
    }, 4000)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!saludo) return
    const t = setTimeout(() => setSaludo(false), 9000)
    return () => clearTimeout(t)
  }, [saludo])
  useEffect(() => {
    if (abierto) entrada.current?.focus()
  }, [abierto])
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' })
  }, [turnos])

  const m = useMutation({
    mutationFn: (t: Turno) =>
      api<RespuestaAsistente>('/asistente/consultar', {
        method: 'POST',
        body: JSON.stringify({ pregunta: t.pregunta, modo: 'crag', regimen: null, cuaderno_id: t.obra?.id ?? null }),
      }),
    onSuccess: (r, t) => setTurnos((ts) => ts.map((x) => (x.id === t.id ? { ...x, respuesta: r } : x))),
    onError: (e, t) =>
      setTurnos((ts) => ts.map((x) => (x.id === t.id ? { ...x, error: e instanceof ApiError ? e.message : 'No se pudo consultar al asistente.' } : x))),
  })

  const preguntar = (e?: FormEvent, texto = pregunta) => {
    e?.preventDefault()
    const p = texto.trim()
    if (p.length < 5 || m.isPending) return
    const t: Turno = { id: ++secuencia.current, pregunta: p, obra: contexto }
    setTurnos((ts) => [...ts, t])
    setPregunta('')
    m.mutate(t)
  }

  const cerrar = () => {
    setAbierto(false)
    boton.current?.focus()
  }

  if (ESTATICO || pathname === '/asistente') return null
  const disponible = estado.data?.disponible
  const sugerencias = contexto ? SUGERENCIAS_OBRA : SUGERENCIAS_GENERALES

  return (
    <div className="no-imprimir fixed right-3 bottom-3 sm:right-6 sm:bottom-6" style={{ zIndex: 'var(--z-capa)' }}>
      {abierto && (
        <section
          id={idPanel}
          role="dialog"
          aria-modal="false"
          aria-label="Quipu, asistente normativo de SATO"
          onKeyDown={(e) => e.key === 'Escape' && cerrar()}
          className="quipu-panel fixed inset-x-0 bottom-0 flex h-[85dvh] flex-col overflow-hidden rounded-t-2xl border border-linea bg-white shadow-2xl sm:absolute sm:inset-auto sm:right-0 sm:bottom-20 sm:h-[min(640px,calc(100dvh-8rem))] sm:w-[410px] sm:rounded-2xl"
        >
          <header className="flex items-center gap-3 border-b-4 border-senal bg-tinta px-4 py-3 text-white">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-tinta-claro ring-2 ring-senal/70">
              <QuipuSvg className="size-10" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg leading-tight font-semibold">Quipu</div>
              <div className="truncate text-xs text-marca-100">Responde con la ley y cita el artículo</div>
            </div>
            {turnos.length > 0 && (
              <button type="button" className="grid size-9 place-items-center rounded-lg text-marca-100 hover:bg-white/10" onClick={() => setTurnos([])} aria-label="Nueva conversación" title="Nueva conversación">
                <RotateCcw className="size-4" />
              </button>
            )}
            <button type="button" className="grid size-9 place-items-center rounded-lg text-marca-100 hover:bg-white/10" onClick={cerrar} aria-label="Cerrar asistente">
              <X className="size-5" />
            </button>
          </header>
          {contexto && (
            <div className="flex items-center gap-2 border-b border-senal/40 bg-senal-suave px-4 py-2 text-sm text-tinta">
              <Building2 className="size-4 shrink-0" aria-hidden />
              <span className="truncate">
                Consultando sobre: <strong className="font-semibold">{contexto.nombre}</strong>
              </span>
            </div>
          )}
          <div ref={lista} className="flex-1 space-y-4 overflow-y-auto bg-[#f6f7f6] px-4 py-4" aria-live="polite">
            {turnos.length === 0 && (
              <div className="space-y-3">
                <div className="rounded-2xl rounded-tl-sm bg-white p-3.5 text-[0.95rem] leading-relaxed text-slate-800 shadow-sm ring-1 ring-slate-200">
                  ¡Hola! Soy <strong>Quipu</strong>. Respondo dudas sobre la ejecución y el control de obras públicas con la Ley 32069, su reglamento y el de la Ley 30225
                  {contexto ? ', y con los asientos y la estimación de riesgo de esta obra' : ''}. Si no encuentro evidencia, te lo digo.
                </div>
                {disponible === false ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{estado.data?.detalle}</p>
                ) : (
                  <div className="flex flex-col items-start gap-2" aria-label="Preguntas sugeridas">
                    {sugerencias.map((s) => (
                      <button key={s} type="button" className="rounded-full border border-marca-200 bg-white px-3 py-1.5 text-left text-sm font-medium text-marca-800 hover:bg-marca-50" onClick={() => preguntar(undefined, s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {turnos.map((t) => (
              <div key={t.id} className="space-y-2">
                <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-marca-700 px-3.5 py-2.5 text-[0.95rem] text-white">{t.pregunta}</div>
                <div className="flex items-start gap-2">
                  <QuipuSvg className="mt-1 size-7 shrink-0" parpadeo={false} />
                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-white p-3.5 text-[0.95rem] shadow-sm ring-1 ring-slate-200">
                    {t.respuesta ? (
                      <RespuestaCompacta r={t.respuesta} prefijo={`q${t.id}`} />
                    ) : t.error ? (
                      <p className="text-alto">{t.error}</p>
                    ) : (
                      <p className="flex items-center gap-2 text-slate-600">
                        <Loader2 className="size-4 animate-spin" aria-hidden /> Reviso la normativa{t.obra ? ' y el cuaderno de la obra' : ''}…
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <form onSubmit={preguntar} className="border-t border-linea bg-white p-3">
            <div className="flex items-end gap-2">
              <label htmlFor={`${idPanel}-q`} className="sr-only">
                Tu pregunta
              </label>
              <textarea
                id={`${idPanel}-q`}
                ref={entrada}
                rows={1}
                maxLength={500}
                value={pregunta}
                disabled={disponible === false}
                onChange={(e) => setPregunta(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    preguntar()
                  }
                }}
                placeholder={contexto ? 'Pregunta sobre esta obra…' : 'Escribe tu pregunta…'}
                className="entrada max-h-32 min-h-11 flex-1 resize-none py-2.5"
              />
              <button className="btn-primario size-11 shrink-0 rounded-full p-0" disabled={m.isPending || pregunta.trim().length < 5 || disponible === false} aria-label="Enviar pregunta">
                {m.isPending ? <Loader2 className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
              </button>
            </div>
            <p className="mt-2 text-xs leading-snug text-slate-500">{textoPrivacidad(estado.data)} Orientación técnica, no opinión legal.</p>
          </form>
        </section>
      )}
      {saludo && !abierto && !compacto && (
        <div className="quipu-burbuja absolute right-1 bottom-16 w-60 sm:right-2 sm:bottom-20 sm:w-64 rounded-2xl rounded-br-sm bg-white p-3 text-sm text-slate-800 shadow-xl ring-1 ring-slate-200">
          <button type="button" className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded text-slate-500 hover:bg-slate-100" onClick={() => setSaludo(false)} aria-label="Cerrar saludo">
            <X className="size-3.5" />
          </button>
          {contexto ? (
            <>
              Puedo explicarte <strong>por qué esta obra tiene su nivel de riesgo</strong> y qué exige la norma.
            </>
          ) : (
            <>
              Soy <strong>Quipu</strong>. ¿Dudas sobre plazos, valorizaciones o penalidades? Pregúntame: respondo citando la ley.
            </>
          )}
        </div>
      )}
      <button
        ref={boton}
        type="button"
        onClick={() => {
          setSaludo(false)
          setAbierto((v) => !v)
        }}
        aria-expanded={abierto}
        aria-controls={abierto ? idPanel : undefined}
        aria-label={abierto ? 'Cerrar a Quipu, el asistente normativo' : 'Abrir a Quipu, el asistente normativo'}
        className={`quipu-boton group relative grid place-items-center rounded-full bg-tinta shadow-[0_10px_30px_-8px_rgba(11,31,51,0.6)] ring-[3px] ring-white transition-[width,height,transform] duration-200 hover:scale-105 focus-visible:scale-105 ${
          compacto ? 'size-11 sm:size-12' : 'size-13 sm:size-16'
        }`}
      >
        <QuipuSvg className={`translate-y-0.5 transition-[width,height] duration-200 ${compacto ? 'size-9 sm:size-10' : 'size-11 sm:size-14'}`} />
        {!abierto && turnos.length === 0 && <span className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full bg-senal ring-2 ring-white" aria-hidden />}
      </button>
    </div>
  )
}
