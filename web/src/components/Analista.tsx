import { useMutation } from '@tanstack/react-query'
import { ArrowRight, BarChart3, Loader2, Search } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, fmtFecha, fmtMillones, fmtNum, fmtPct, nombreObra, titulo } from '../api'
import { ErrorMsg } from './ui'

/*
  Amauta analista (sato/api/routes/analista.py): preguntas sobre las obras, respondidas con consultas fijas.
  La respuesta muestra qué entendió (filtros), la cifra, una tabla y de dónde salen los datos.
*/

interface Columna {
  clave: string
  titulo: string
  tipo: 'texto' | 'num' | 'pct' | 'soles' | 'fecha' | 'obra' | 'lugar' | 'enlace'
}
export interface RespuestaAnalista {
  entendida: boolean
  intencion: string | null
  pregunta: string
  respuesta: string
  filtros: { etiqueta: string; valor: string }[]
  tabla: { columnas: Columna[]; filas: Record<string, unknown>[] } | null
  enlaces: { texto: string; a: string }[]
  fuente: string
  sugerencias?: string[]
}

// eslint-disable-next-line react-refresh/only-export-components
export const SUGERENCIAS_DATOS = [
  '¿Cuántas obras en riesgo alto hay en Arequipa?',
  '¿Qué colegios en Cusco tienen más riesgo?',
  '¿Cuánto dinero está en riesgo en Puno?',
  '¿Qué entidades de Lima se atrasan más?',
  'Compara Piura y Lambayeque',
  '¿Qué tipo de obra se atrasa más en Junín?',
]

// eslint-disable-next-line react-refresh/only-export-components
export const preguntarDatos = (p: string) => api<RespuestaAnalista>(`/analista?pregunta=${encodeURIComponent(p)}`)

function Celda({ c, f }: { c: Columna; f: Record<string, unknown> }) {
  const v = f[c.clave]
  const enlace = typeof f.enlace === 'string' ? f.enlace : typeof f.codigo_infobras === 'string' ? `/cartera/${f.codigo_infobras}` : null
  switch (c.tipo) {
    case 'obra':
    case 'enlace':
      return enlace ? (
        <Link to={enlace} viewTransition className="line-clamp-2 font-semibold text-slate-900 hover:text-white hover:underline">
          {c.tipo === 'obra' ? nombreObra(String(v)) : titulo(String(v))}
        </Link>
      ) : (
        <span>{String(v)}</span>
      )
    case 'lugar':
      return <span>{titulo(String(v ?? ''))}</span>
    case 'num':
      return <span className="num">{fmtNum(v as number)}</span>
    case 'pct':
      return <span className="num">{fmtPct(v as number)}</span>
    case 'soles':
      return <span className="num">{v == null ? '—' : fmtMillones(Number(v))}</span>
    case 'fecha':
      return <span className="num whitespace-nowrap">{fmtFecha(v as string)}</span>
    default:
      return <span>{String(v ?? '—')}</span>
  }
}

const DERECHA = new Set(['num', 'pct', 'soles'])

export function ResultadoAnalista({ r, preguntar }: { r: RespuestaAnalista; preguntar: (p: string) => void }) {
  return (
    <article className="space-y-4 rounded-2xl border border-white/10 bg-noche/40 p-4 sm:p-5" aria-live="polite">
      {r.entendida && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Lo que entendí">
          {r.filtros.map((f) => (
            <li key={f.etiqueta} className="rounded-full border border-senal/40 bg-senal/10 px-2.5 py-0.5 text-xs text-slate-700">
              {f.etiqueta}: <b className="text-white">{f.valor}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="text-lg leading-relaxed text-white">{r.respuesta}</p>
      {r.tabla && r.tabla.filas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="tabla w-full">
            <thead>
              <tr>
                {r.tabla.columnas.map((c) => (
                  <th key={c.clave} className={DERECHA.has(c.tipo) ? 'text-right' : ''}>
                    {c.titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.tabla.filas.map((f, i) => (
                <tr key={String(f.codigo_infobras ?? f.clave ?? i)}>
                  {r.tabla!.columnas.map((c) => (
                    <td key={c.clave} className={DERECHA.has(c.tipo) ? 'text-right' : c.tipo === 'obra' ? 'max-w-md' : ''}>
                      <Celda c={c} f={f} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!r.entendida && r.sugerencias && (
        <div className="flex flex-wrap gap-2">
          {r.sugerencias.map((s) => (
            <button key={s} type="button" className="btn-fantasma btn-sm" onClick={() => preguntar(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Fuente: {r.fuente}. Cifras calculadas con una consulta fija, no escritas por un modelo de lenguaje.
        </span>
        <span className="flex flex-wrap gap-3">
          {r.enlaces.map((e) => (
            <Link key={e.a} to={e.a} viewTransition className="inline-flex items-center gap-1 text-sm font-semibold text-marca-700 hover:underline">
              {e.texto} <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          ))}
        </span>
      </footer>
    </article>
  )
}

export function Analista({ inicial }: { inicial?: string }) {
  const [pregunta, setPregunta] = useState(inicial ?? '')
  const m = useMutation({ mutationFn: preguntarDatos })
  const preguntar = (p: string) => {
    setPregunta(p)
    if (p.trim().length >= 3) m.mutate(p.trim())
  }
  const enviar = (e: FormEvent) => {
    e.preventDefault()
    preguntar(pregunta)
  }
  const enviada = useRef(false)
  useEffect(() => {
    if (!inicial || enviada.current) return
    enviada.current = true
    m.mutate(inicial)
  }, [inicial, m])
  return (
    <div className="space-y-4">
      <form onSubmit={enviar} className="flex flex-wrap gap-2" role="search" aria-label="Preguntar sobre las obras">
        <label className="relative min-w-64 flex-1">
          <span className="sr-only">Su pregunta sobre las obras</span>
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
          <input className="entrada h-11 w-full pl-9" maxLength={300} value={pregunta} onChange={(e) => setPregunta(e.target.value)} placeholder="¿Cuántas obras en riesgo alto hay en Arequipa?" />
        </label>
        <button className="btn-primario" disabled={m.isPending || pregunta.trim().length < 3}>
          {m.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <BarChart3 className="size-4" aria-hidden />}
          Consultar los datos
        </button>
      </form>
      <div className="flex flex-wrap gap-2" aria-label="Preguntas sugeridas sobre las obras">
        {SUGERENCIAS_DATOS.map((s) => (
          <button key={s} type="button" className="btn-fantasma btn-sm" disabled={m.isPending} onClick={() => preguntar(s)}>
            {s}
          </button>
        ))}
      </div>
      {m.error && <ErrorMsg error={m.error} reintentar={() => preguntar(pregunta)} />}
      {m.data && <ResultadoAnalista r={m.data} preguntar={preguntar} />}
    </div>
  )
}
