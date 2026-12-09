import { useQuery } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, ChevronRight, CircleDot, ExternalLink, Info, XCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api, fmtFecha, fmtNum, fmtPct } from '../api'
import { Ilustracion, type NombreIlustracion } from '../components/Ilustraciones'
import { Cargando, CargandoPagina, EncabezadoPagina, ErrorMsg, InfoTip, Panel, Seccion } from '../components/ui'

interface Fuentes {
  corte: { fecha_corte: string; generado_en: string; descripcion: string } | null
  archivos: { fuente: string; url: string; ruta: string; bytes: number; sha256: string; last_modified: string; descargado_en: string }[]
  cobertura: Record<string, number>
}
interface Calidad {
  generado_en: string
  chequeos: { seccion: string; clave: string; descripcion: string; valor: number; total: number | null; proporcion: number | null; estado: 'OK' | 'AVISO' | 'INFO' | 'CRITICO' }[]
  frescura: { fuente: string; ultimo_dato: string }[]
  archivos: { total: number; bytes: number; sin_huella: number }
  resumen: Partial<Record<'OK' | 'AVISO' | 'INFO' | 'CRITICO', number>>
}
interface Sync {
  ultima_sincronizacion: { inicio: string; fin: string | null; estado: string } | null
  proxima_sincronizacion: string
  fuentes: { fuente: string; estado: string; ms: number }[] | null
  verificado_hace_s: number
}

const LIMITES = [
  'Los asientos del cuaderno de obra digital solo están publicados desde junio de 2024; se analizan las obras cuyo asiento N° 1 está dentro de esa ventana (historia completa).',
  'Los cuadernos no incluyen el código único de inversión (CUI): se enlazaron por el código citado en el nombre de la obra y por similitud de texto calibrada (precisión de 99,1 % en 10 075 pares con CUI explícito).',
  'INFOBRAS publica la situación actual de cada obra; sus campos cambiantes (avance, paralización, fin real) no se usan para predecir, solo los fijados al inicio (plazo y monto originales).',
  'El presupuesto modificado (PIM) del año en curso en SIAF no está fechado; solo se usan el gasto devengado mensual (con un mes de rezago) y el presupuesto inicial (PIA).',
  'El modelo de alerta a 60 días cubre contratos con cuaderno de obra digital; las demás modalidades se cubren con los modelos de la cartera INFOBRAS (riesgo al término).',
  'El conjunto de datos abiertos de INFOBRAS tiene registros hasta marzo de 2026; las obras en ejecución sin registros en los 12 meses previos no se evalúan.',
  'Las fuentes se regeneran periódicamente y pueden cambiar sin aviso; por eso cada archivo descargado se registra con su huella SHA-256.',
]

function IconoEstado({ e }: { e: 'OK' | 'AVISO' | 'INFO' | 'CRITICO' }) {
  if (e === 'CRITICO') return <XCircle className="size-4 text-alto" aria-label="Falla de integridad" />
  if (e === 'OK') return <CheckCircle2 className="size-4 text-bajo" aria-label="Sin hallazgos" />
  if (e === 'AVISO') return <AlertCircle className="size-4 text-medio" aria-label="Hallazgo documentado" />
  return <Info className="size-4 text-slate-400" aria-label="Dato descriptivo" />
}

function CalidadDatos() {
  const q = useQuery({ queryKey: ['calidad'], queryFn: () => api<Calidad | null>('/sistema/calidad') })
  if (q.isLoading) return <Cargando />
  if (q.error) return <ErrorMsg error={q.error} />
  if (!q.data) return null
  const c = q.data
  const secciones = [...new Set(c.chequeos.map((x) => x.seccion))]
  return (
    <Seccion
      titulo="Auditoría de calidad de los datos"
      subtitulo={`${c.chequeos.length} verificaciones automáticas sobre la base cargada (${fmtFecha(c.generado_en)}). Los hallazgos se informan tal como están en las fuentes oficiales; ninguno se corrige ni se oculta.`}
      accion={
        <div className="flex gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="size-3.5 text-bajo" /> {c.resumen.OK} sin hallazgos
          </span>
          <span className="inline-flex items-center gap-1">
            <AlertCircle className="size-3.5 text-medio" /> {c.resumen.AVISO} con hallazgos
          </span>
          <span className="inline-flex items-center gap-1">
            <Info className="size-3.5 text-slate-400" /> {c.resumen.INFO} descriptivos
          </span>
        </div>
      }
      sinRelleno
    >
      <div className="grid divide-y divide-slate-100 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        {[secciones.slice(0, Math.ceil(secciones.length / 2)), secciones.slice(Math.ceil(secciones.length / 2))].map((grupo, gi) => (
          <div key={gi} className="divide-y divide-slate-100">
            {grupo.map((s) => (
              <div key={s} className="px-4 py-3">
                <div className="etiqueta mb-2">{s}</div>
                <ul className="space-y-2">
                  {c.chequeos
                    .filter((x) => x.seccion === s)
                    .map((x) => (
                      <li key={x.clave} className="flex items-start gap-2 text-sm">
                        <span className="mt-0.5">
                          <IconoEstado e={x.estado} />
                        </span>
                        <span className="flex-1 text-slate-700">{x.descripcion}</span>
                        <span className="num shrink-0 text-right text-slate-900">
                          {fmtNum(x.valor)}
                          {x.total !== null && x.total > 0 && x.valor > 0 && <span className="block text-xs text-slate-500">{fmtPct(x.proporcion, x.proporcion! < 0.01 && x.valor > 0 ? 2 : 1)} de {fmtNum(x.total)}</span>}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-100 px-4 py-3">
        <div className="etiqueta mb-2">Dato más reciente de cada fuente</div>
        <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-5">
          {c.frescura.map((f) => (
            <div key={f.fuente} className="rounded-lg bg-slate-50 px-3 py-2">
              <div className="text-xs text-slate-500">{f.fuente}</div>
              <div className="num font-medium text-slate-900">{f.ultimo_dato === 'None' ? '—' : fmtFecha(f.ultimo_dato)}</div>
            </div>
          ))}
        </div>
      </div>
    </Seccion>
  )
}

function EstadoSync() {
  const q = useQuery({ queryKey: ['sync'], queryFn: () => api<Sync>('/sistema/sincronizacion'), staleTime: 60_000 })
  return (
    <Seccion titulo="Disponibilidad de las fuentes y sincronización" subtitulo={q.data ? `Portales verificados en vivo hace ${fmtNum(q.data.verificado_hace_s)} s.` : 'Verificando portales oficiales…'}>
      {q.isLoading ? (
        <Cargando filas={4} />
      ) : q.error || !q.data ? (
        <ErrorMsg error={q.error ?? 'Sin datos'} />
      ) : (
        <div className="space-y-4">
          <ul className="space-y-2">
            {(q.data.fuentes ?? []).map((f) => (
              <li key={f.fuente} className="flex items-center gap-2 text-sm">
                <CircleDot className={`size-4 ${f.estado === 'EN_LINEA' ? 'text-bajo' : 'text-alto'}`} />
                <span className="flex-1 text-slate-700">{f.fuente}</span>
                <span className={`text-xs font-medium ${f.estado === 'EN_LINEA' ? 'text-bajo' : 'text-alto'}`}>{f.estado === 'EN_LINEA' ? 'En línea' : f.estado.replace('_', ' ').toLowerCase()}</span>
                <span className="num w-16 text-right text-xs text-slate-500">{fmtNum(f.ms)} ms</span>
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Última sincronización automática</dt>
              <dd className="mt-0.5">{q.data.ultima_sincronizacion ? `${q.data.ultima_sincronizacion.estado.toLowerCase()} · ${fmtFecha(q.data.ultima_sincronizacion.inicio)}` : 'Aún sin ejecuciones del proceso programado'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Próxima actualización programada</dt>
              <dd className="mt-0.5">{fmtFecha(q.data.proxima_sincronizacion)}</dd>
            </div>
          </dl>
        </div>
      )}
    </Seccion>
  )
}

/** Diagrama: cinco fuentes oficiales entran a SATO y salen como alertas, fichas y mapa. */
function DiagramaFuentes({ c }: { c: Record<string, number> }) {
  const fuentes = [
    { t: 'Cuaderno de obra digital', o: 'OECE', n: c.obras, u: 'obras' },
    { t: 'Contratos públicos', o: 'SEACE', n: c.obras_con_contrato_seace, u: 'contratos' },
    { t: 'Fichas de obra', o: 'INFOBRAS · Contraloría', n: c.obras_con_infobras, u: 'obras enlazadas' },
    { t: 'Gasto mes a mes', o: 'SIAF · MEF', n: c.inversiones_con_siaf, u: 'inversiones' },
    { t: 'Obras paralizadas', o: 'Contraloría', n: c.registros_contraloria, u: 'registros' },
  ]
  const salidas: { t: string; i: NombreIlustracion }[] = [
    { t: 'Alertas de atraso', i: 'alertas' },
    { t: 'Ficha de cada obra', i: 'obras' },
    { t: 'Mapa del Perú', i: 'datos' },
  ]
  return (
    <section className="tarjeta p-5 sm:p-6" aria-labelledby="t-diagrama">
      <h2 id="t-diagrama" className="font-display text-xl font-semibold text-tinta">
        Cómo llegan los datos
      </h2>
      <div className="mt-5 grid items-center gap-4 lg:grid-cols-[1.2fr_auto_0.8fr_auto_1fr]">
        <ul className="space-y-2">
          {fuentes.map((f) => (
            <li key={f.t} className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">{f.t}</span>
                <span className="block text-xs text-slate-500">{f.o}</span>
              </span>
              <span className="text-right">
                <span className="num block font-display text-lg leading-none font-bold text-white">{fmtNum(f.n)}</span>
                <span className="text-[0.7rem] text-slate-500">{f.u}</span>
              </span>
            </li>
          ))}
        </ul>
        <Flecha />
        <div className="relative mx-auto grid size-40 place-items-center rounded-full border-2 border-senal/60 bg-senal/10 text-center shadow-[0_0_60px_-10px_var(--color-senal)]">
          <span className="pulso absolute inset-3 rounded-full text-senal/20" aria-hidden />
          <span className="relative">
            <span className="block font-display text-3xl font-bold text-senal">SATO</span>
            <span className="block px-4 text-xs text-slate-700">une, revisa y estima el riesgo cada mes</span>
          </span>
        </div>
        <Flecha />
        <ul className="grid grid-cols-3 gap-2 lg:grid-cols-1">
          {salidas.map((x) => (
            <li key={x.t} className="flex flex-col items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 text-center lg:flex-row lg:text-left">
              <Ilustracion nombre={x.i} className="h-12 w-16 shrink-0" />
              <span className="text-sm font-semibold text-slate-900">{x.t}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Flecha() {
  return (
    <svg viewBox="0 0 60 20" className="mx-auto h-5 w-14 rotate-90 lg:rotate-0" aria-hidden>
      <path d="M2 10H52" stroke="var(--color-senal)" strokeWidth="2" strokeDasharray="5 4" className="flujo-linea" />
      <path d="M48 4l8 6-8 6" fill="none" stroke="var(--color-senal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Bloque técnico plegado: se abre solo si la persona lo pide. */
function Plegado({ titulo: t, resumen, children }: { titulo: string; resumen: ReactNode; children: ReactNode }) {
  return (
    <details className="tarjeta group overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-5 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-5 shrink-0 text-senal transition-transform group-open:rotate-90" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-semibold text-tinta">{t}</span>
          <span className="block text-sm text-slate-500">{resumen}</span>
        </span>
        <span className="hidden rounded-full border border-white/10 px-3 py-1 text-sm font-semibold text-slate-700 sm:inline group-open:hidden">Ver</span>
      </summary>
      <div className="border-t border-white/[0.07] [&_.tarjeta]:border-0 [&_.tarjeta]:bg-transparent [&_.tarjeta]:shadow-none">{children}</div>
    </details>
  )
}

export default function FuentesPage() {
  const q = useQuery({ queryKey: ['fuentes'], queryFn: () => api<Fuentes>('/fuentes') })
  const [linaje, setLinaje] = useState(false)
  if (q.isLoading) return <CargandoPagina />
  if (q.error) return <ErrorMsg error={q.error} reintentar={() => q.refetch()} />
  const d = q.data!
  const c = d.cobertura
  const bytes = d.archivos.reduce((s, a) => s + (a.bytes ?? 0), 0)
  return (
    <div className="space-y-5">
      <EncabezadoPagina ilustracion="datos"
        titulo="De dónde salen los datos"
        descripcion={`Solo datos oficiales y abiertos del Estado peruano. Datos al ${fmtFecha(d.corte?.fecha_corte)}.`}
        acciones={
          <button className="btn" onClick={() => setLinaje(true)}>
            Ver los {fmtNum(d.archivos.length)} archivos oficiales
          </button>
        }
      />
      <DiagramaFuentes c={c} />
      <EstadoSync />
      <Plegado titulo="Revisión de calidad de los datos" resumen="Verificaciones automáticas sobre cada carga: qué falta y qué se descartó.">
        <CalidadDatos />
      </Plegado>
      <Plegado titulo="Límites conocidos" resumen="Lo que los datos públicos no permiten afirmar.">
        <ul className="space-y-2 p-5 text-sm leading-relaxed text-slate-700">
          {LIMITES.map((l) => (
            <li key={l} className="flex gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden />
              {l}
            </li>
          ))}
        </ul>
      </Plegado>
      <Panel abierto={linaje} onClose={() => setLinaje(false)} titulo="Linaje de los datos" subtitulo={`${fmtNum(d.archivos.length)} archivos oficiales · ${fmtNum(bytes / 1e9, 2)} GB en total`} ancho="max-w-4xl">
        <p className="mb-3 flex items-center gap-1 text-sm text-slate-600">
          URL de origen, tamaño, fecha de modificación declarada por el servidor, fecha de descarga y huella SHA-256 de cada archivo.
          <InfoTip texto="La huella SHA-256 identifica el contenido exacto del archivo: si la fuente cambia, la huella cambia." />
        </p>
        <table className="tabla">
          <thead>
            <tr>
              <th>Fuente y archivo</th>
              <th className="text-right">Tamaño</th>
              <th>Descargado</th>
              <th>SHA-256</th>
            </tr>
          </thead>
          <tbody>
            {d.archivos.map((a) => (
              <tr key={a.ruta}>
                <td className="text-xs">
                  <div className="text-slate-500">{a.fuente}</div>
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="enlace inline-flex items-center gap-1 break-all">
                    {a.ruta} <ExternalLink className="size-3 shrink-0" />
                  </a>
                </td>
                <td className="num text-right text-xs whitespace-nowrap">{fmtNum(a.bytes / 1e6, 1)} MB</td>
                <td className="text-xs whitespace-nowrap">{fmtFecha(a.descargado_en)}</td>
                <td className="font-mono text-xs text-slate-500">{a.sha256?.slice(0, 16)}…</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}
