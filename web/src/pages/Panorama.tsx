import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BarChart3, Building2, Camera, ChevronRight, Coins, Compass, Database, FileDown, FileText, HardHat, Landmark, Layers, ListChecks, MapPinned, MessageCircleQuestion, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, PieChart as IconoTorta, Table2, Target, Wallet } from 'lucide-react'
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmtDec, fmtFecha, fmtMes, fmtMillones, fmtNum, fmtPct, montoPartes, nombreObra, qs, titulo, useCalibracion, type Nivel } from '../api'
import { useAmbito } from '../ambito'
import { Acierto, CarteraZona, DatosAlDia, ObraEnFoco, PreguntaRapida, QuienConstruye, TiposQueSeAtrasan } from '../components/Centro'
import { VistaPreviaCuaderno } from '../components/Factores'
import { Ilustracion, type NombreIlustracion } from '../components/Ilustraciones'
import { CostoAtrasoZona, DescargarInforme } from '../components/Impacto'
import { Cargando, CargandoPagina, Desplegable, ErrorMsg, InfoTip, NivelBadge, Panel, Seccion, Segmentado, Tendencia, Vacio } from '../components/ui'
import { COLOR_NIVEL, COLORES, SERIE } from '../lib/colores'
import { centroDe } from '../lib/departamentos'
import { useEsAncho, useModoMapa, usePuntos } from '../lib/mapa'
import { NIVEL_TEXTO } from '../lib/nivel'

// el mapa 3D (MapLibre + WebGL) se descarga aparte para que el centro de control pinte sus cifras de inmediato
const Peru3D = lazy(() => import('../components/Peru3D'))

/*
  Centro de control. El Perú en 3D ocupa todo el fondo; encima, paneles de vidrio que se abren y cierran (resumen a la
  izquierda, análisis a la derecha) y una franja de tarjetas ilustradas que llevan a cada sección.
  Poco texto: cada cifra va con un gráfico y cada explicación larga queda plegada.
*/

interface Resumen {
  fecha_corte_cuaderno: string
  fecha_corte_cartera: string | null
  cuaderno: { activas: number; alto: number; medio: number; monto_activo: number; monto_alto: number }
  cartera: { activas: number; alto: number; medio: number; monto_activo: number; monto_alto: number; con_cuaderno: number }
  consolidado: { obras: number; en_ambos: number; monto: number; alto: number; monto_alto: number }
  distribucion: { ambito: string; evaluadas: number; alto: number }[]
  historico: { fecha_corte: string; evaluadas: number; alertas: number; alertas_confirmadas: number; eventos_observados: number; observables: number }[]
}
interface ItemC {
  prediccion_id: number
  cuaderno_id: string
  nombre: string
  departamento: string
  provincia: string
  score: number
  nivel: Nivel
  entidad: string
  factores: { descripcion: string }[] | null
}
interface ItemK {
  codigo_infobras: string
  nombre: string
  departamento: string
  provincia: string
  tipo_obra: string
  modalidad: string
  monto: number | null
  modelo: string
  score: number
  nivel: Nivel
  entidad: string
  fin_programado: string
  factores: { descripcion: string }[] | null
}

type Fuente = 'ambas' | 'cuaderno' | 'cartera'
type Filtro = 'ALTO' | 'todos'

/** Preferencia guardada en el navegador (paneles abiertos o cerrados). */
function usePreferencia(clave: string, inicial: boolean) {
  const [v, setV] = useState(() => {
    try {
      const x = localStorage.getItem(clave)
      return x === null ? inicial : x === '1'
    } catch {
      return inicial
    }
  })
  const cambiar = (n: boolean) => {
    setV(n)
    try {
      localStorage.setItem(clave, n ? '1' : '0')
    } catch {
      /* almacenamiento no disponible */
    }
  }
  return [v, cambiar] as const
}

// ---------------------------------------------------------------------------------------------------------------------
// Paneles laterales
// ---------------------------------------------------------------------------------------------------------------------

function PanelLateral({ lado, titulo: t, icono, abierto, alternar, children }: { lado: 'izq' | 'der'; titulo: string; icono: ReactNode; abierto: boolean; alternar: () => void; children: ReactNode }) {
  const IconoCerrar = lado === 'izq' ? PanelLeftClose : PanelRightClose
  const IconoAbrir = lado === 'izq' ? PanelLeftOpen : PanelRightOpen
  return (
    <aside aria-label={t} className={`vidrio flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl transition-[width] duration-300 ease-out xl:h-full ${abierto ? 'xl:w-[350px]' : 'xl:w-[58px]'}`}>
      <div className={`flex min-h-14 items-center gap-2 border-b border-white/[0.07] px-3 ${abierto ? '' : 'xl:flex-col xl:border-b-0 xl:px-0 xl:pt-3'}`}>
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg bg-senal/15 text-senal ${abierto ? '' : 'xl:hidden'}`}>{icono}</span>
        <h2 className={`min-w-0 flex-1 truncate font-display text-lg font-semibold text-tinta ${abierto ? '' : 'xl:hidden'}`}>{t}</h2>
        <button
          type="button"
          onClick={alternar}
          className="hidden size-9 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-white/[0.07] hover:text-white xl:grid"
          aria-expanded={abierto}
          aria-label={abierto ? `Cerrar el panel ${t.toLowerCase()}` : `Abrir el panel ${t.toLowerCase()}`}
        >
          {abierto ? <IconoCerrar className="size-[1.15rem]" aria-hidden /> : <IconoAbrir className="size-[1.15rem]" aria-hidden />}
        </button>
        {!abierto && (
          <button
            type="button"
            onClick={alternar}
            tabIndex={-1}
            aria-hidden
            className="mt-2 hidden flex-1 items-center rounded-lg px-1 py-3 font-display text-base font-semibold whitespace-nowrap text-slate-600 transition-colors [writing-mode:vertical-rl] hover:bg-white/[0.05] hover:text-white xl:flex"
          >
            <span className={lado === 'izq' ? 'rotate-180' : ''}>{t}</span>
          </button>
        )}
      </div>
      <div className={`min-h-0 flex-1 divide-y divide-white/[0.06] overflow-y-auto overscroll-contain ${abierto ? '' : 'xl:hidden'}`}>{children}</div>
    </aside>
  )
}

function Cifra({ icono, valor, unidad, tono = 'normal', serie, ayuda }: { icono: ReactNode; valor: string; unidad: string; tono?: 'normal' | 'alto'; serie?: number[]; ayuda?: ReactNode }) {
  const alto = tono === 'alto'
  return (
    <div className={`relative overflow-hidden rounded-xl border p-3 ${alto ? 'border-alto/35 bg-alto-suave/60' : 'border-white/[0.08] bg-white/[0.03]'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`grid size-7 place-items-center rounded-md ${alto ? 'bg-alto/20 text-alto' : 'bg-marca-50 text-marca-700'}`}>{icono}</span>
        {serie && <Tendencia valores={serie} tono={alto ? 'alto' : 'marca'} etiqueta={`Evolución mensual: ${unidad}`} />}
      </div>
      <div className={`num mt-2 font-display text-[1.75rem] leading-none font-semibold ${alto ? 'text-alto' : 'text-tinta'}`}>{valor}</div>
      <div className="mt-1 flex items-center gap-1 text-xs leading-snug text-slate-600">
        {unidad}
        {ayuda}
      </div>
    </div>
  )
}

function Resumen({ d, departamento }: { d: Resumen; departamento: string | null }) {
  const inv = montoPartes(d.consolidado.monto)
  const invAlto = montoPartes(d.consolidado.monto_alto)
  return (
    <div className="p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-senal">
        <MapPinned className="size-4" aria-hidden /> {departamento ? titulo(departamento) : 'Todo el Perú'}
      </p>
      <h1 id="titulo-panorama" className="mt-1.5 font-display text-[1.85rem] leading-[1.08] font-semibold text-white">
        {fmtNum(d.cuaderno.alto)} obras podrían atrasarse en los próximos 60 días
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">Una estimación para decidir qué revisar primero.</p>
      <Link to="/obras?nivel=ALTO" viewTransition className="btn-primario mt-3 h-10 w-full rounded-full">
        Revisar las alertas <ArrowRight className="size-4" aria-hidden />
      </Link>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <Cifra icono={<Building2 className="size-4" aria-hidden />} valor={fmtNum(d.consolidado.obras)} unidad="obras vigiladas" serie={d.historico.map((h) => h.evaluadas)} />
        <Cifra icono={<FileText className="size-4" aria-hidden />} valor={fmtNum(d.cuaderno.alto)} unidad="en riesgo alto" tono="alto" serie={d.historico.map((h) => h.alertas)} ayuda={<InfoTip termino="atraso_formal" />} />
        <Cifra icono={<Wallet className="size-4" aria-hidden />} valor={inv.valor} unidad={inv.unidad} />
        <Cifra icono={<Coins className="size-4" aria-hidden />} valor={invAlto.valor} unidad={`${invAlto.unidad} en riesgo`} tono="alto" />
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Datos al {fmtFecha(d.fecha_corte_cuaderno)} (cuaderno digital) y al {fmtFecha(d.fecha_corte_cartera)} (Contraloría).
      </p>
    </div>
  )
}

function OpcionFuente({ activo, onClick, titulo: t, texto }: { activo: boolean; onClick: () => void; titulo: string; texto: string }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`w-full rounded-xl border px-3 py-2 text-left transition-colors ${activo ? 'border-senal/60 bg-senal/10' : 'border-white/[0.08] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]'}`}
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className={`grid size-4 place-items-center rounded-full border-2 ${activo ? 'border-senal' : 'border-slate-400'}`} aria-hidden>
          {activo && <span className="size-1.5 rounded-full bg-senal" />}
        </span>
        {t}
      </span>
      <span className="mt-0.5 block pl-6 text-xs text-slate-500">{texto}</span>
    </button>
  )
}

function PanelIzquierdo({ d, departamento, fuente, setFuente, filtro, setFiltro, abierto, alternar }: { d: Resumen; departamento: string | null; fuente: Fuente; setFuente: (f: Fuente) => void; filtro: Filtro; setFiltro: (f: Filtro) => void; abierto: boolean; alternar: () => void }) {
  return (
    <PanelLateral lado="izq" titulo="Resumen" icono={<Layers className="size-4" aria-hidden />} abierto={abierto} alternar={alternar}>
      <div key={departamento ?? 'pais'} className="cambio-zona">
        <Resumen d={d} departamento={departamento} />
      </div>
      <Desplegable titulo="Obra en foco" resumen="Las de más riesgo, con su foto de avance" icono={<Camera className="size-4" aria-hidden />}>
        <ObraEnFoco departamento={departamento} />
      </Desplegable>
      <Desplegable titulo="Obras de la Contraloría" resumen="Lo que registra INFOBRAS en la zona" icono={<Building2 className="size-4" aria-hidden />} abierto={false}>
        <CarteraZona cartera={d.cartera} />
      </Desplegable>
      <Desplegable titulo="Quién construye" resumen="Entidades que suelen atrasarse" icono={<Landmark className="size-4" aria-hidden />} abierto={false}>
        <QuienConstruye departamento={departamento} />
      </Desplegable>
      <Desplegable titulo="Qué ver en el mapa" resumen="Fuente y nivel de las obras" icono={<Compass className="size-4" aria-hidden />} abierto={false}>
        <Segmentado
          etiqueta="Qué obras mostrar en el mapa"
          valor={filtro}
          onChange={setFiltro}
          opciones={[
            { v: 'ALTO', l: 'Solo riesgo alto' },
            { v: 'todos', l: 'Todas' },
          ]}
        />
        <div className="mt-2.5 space-y-2" role="group" aria-label="Fuente de las obras del mapa">
          <OpcionFuente activo={fuente === 'ambas'} onClick={() => setFuente('ambas')} titulo="Todas las fuentes" texto={`${fmtNum(d.consolidado.obras)} obras`} />
          <OpcionFuente activo={fuente === 'cuaderno'} onClick={() => setFuente('cuaderno')} titulo="Cuaderno de obra digital" texto="Puede atrasarse en 60 días" />
          <OpcionFuente activo={fuente === 'cartera'} onClick={() => setFuente('cartera')} titulo="Contraloría (INFOBRAS)" texto="Puede terminar con retraso" />
        </div>
      </Desplegable>
      <Desplegable titulo="Cómo leer el mapa" resumen="Colores y columnas" icono={<ListChecks className="size-4" aria-hidden />} abierto={false}>
        <ul className="space-y-2 text-sm text-slate-700">
          {(
            [
              ['ALTO', 'revisar primero'],
              ['MEDIO', 'hacer seguimiento'],
              ['BAJO', 'sin señales de atraso'],
            ] as [Nivel, string][]
          ).map(([n, t]) => (
            <li key={n} className="flex items-center gap-2.5">
              <span className="size-3 shrink-0 rounded-full" style={{ background: COLOR_NIVEL[n] }} aria-hidden />
              <b className="text-slate-900">{NIVEL_TEXTO[n]}:</b> {t}
            </li>
          ))}
          <li className="flex items-center gap-2.5">
            <span className="h-4 w-3 shrink-0 rounded-sm bg-gradient-to-t from-marca-500 via-senal to-alto" aria-hidden />
            <span>
              <b className="text-slate-900">Columnas:</b> más altas, más obras en riesgo alto
            </span>
          </li>
        </ul>
      </Desplegable>
    </PanelLateral>
  )
}

function FilaObra({ nombre, lugar, nivel, score, onClick }: { nombre: string; lugar: string; nivel: Nivel; score: number; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.05]">
        <span className="num grid size-10 shrink-0 place-items-center rounded-lg bg-alto-suave font-display text-sm font-bold text-alto">{Math.round(100 * score)}%</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-snug font-semibold text-slate-900">{nombreObra(nombre)}</span>
          <span className="mt-0.5 block truncate text-xs text-slate-500">{lugar}</span>
        </span>
        <span className="sr-only">{`Riesgo ${NIVEL_TEXTO[nivel].toLowerCase()}`}</span>
        <ChevronRight className="size-4 shrink-0 text-slate-400 transition-colors group-hover:text-senal" aria-hidden />
      </button>
    </li>
  )
}

function Prioridad({ departamento, total }: { departamento: string | null; total: { cuaderno: number; cartera: number } }) {
  const [tab, setTab] = useState<'cuaderno' | 'cartera'>('cuaderno')
  const [sel, setSel] = useState<ItemC | null>(null)
  const [selK, setSelK] = useState<ItemK | null>(null)
  const p = { departamento, nivel: 'ALTO', limite: 6 }
  const rc = useQuery({ queryKey: ['radar-c', p], queryFn: () => api<{ items: ItemC[] }>(`/radar/cuaderno${qs(p)}`) })
  const rk = useQuery({ queryKey: ['radar-k', p], queryFn: () => api<{ items: ItemK[] }>(`/radar/cartera${qs(p)}`), enabled: tab === 'cartera' })
  const q = tab === 'cuaderno' ? rc : rk
  return (
    <div>
      <Segmentado
        etiqueta="Tipo de riesgo"
        valor={tab}
        onChange={setTab}
        opciones={[
          { v: 'cuaderno', l: 'En 60 días' },
          { v: 'cartera', l: 'Al terminar' },
        ]}
      />
      <div className="mt-2">
        {q.isLoading ? (
          <Cargando filas={4} />
        ) : q.error ? (
          <ErrorMsg error={q.error} reintentar={() => q.refetch()} />
        ) : tab === 'cuaderno' ? (
          rc.data!.items.length === 0 ? (
            <Vacio titulo="Ninguna obra en riesgo alto" texto="En esta zona no hay obras con cuaderno digital en riesgo alto." />
          ) : (
            <ol className="-mx-2.5">
              {rc.data!.items.map((x) => (
                <FilaObra key={x.prediccion_id} nombre={x.nombre} lugar={`${titulo(x.provincia)}, ${titulo(x.departamento)}`} nivel={x.nivel} score={x.score} onClick={() => setSel(x)} />
              ))}
            </ol>
          )
        ) : rk.data!.items.length === 0 ? (
          <Vacio titulo="Ninguna obra en riesgo alto" texto="En esta zona no hay obras de INFOBRAS en riesgo alto." />
        ) : (
          <ol className="-mx-2.5">
            {rk.data!.items.map((x) => (
              <FilaObra key={x.codigo_infobras} nombre={x.nombre} lugar={`${titulo(x.provincia)} · ${fmtMillones(x.monto)}`} nivel={x.nivel} score={x.score} onClick={() => setSelK(x)} />
            ))}
          </ol>
        )}
      </div>
      <Link to={tab === 'cuaderno' ? '/obras?nivel=ALTO' : '/cartera?nivel=ALTO'} viewTransition className="enlace mt-2 inline-flex items-center gap-1.5 text-sm">
        Ver las {fmtNum(tab === 'cuaderno' ? total.cuaderno : total.cartera)} <ArrowRight className="size-4" aria-hidden />
      </Link>
      <Panel abierto={!!sel} onClose={() => setSel(null)} titulo="Vista rápida de la alerta" subtitulo="Por qué el sistema marcó esta obra">
        {sel && <VistaPreviaCuaderno prediccionId={sel.prediccion_id} cuadernoId={sel.cuaderno_id} nombre={nombreObra(sel.nombre)} />}
      </Panel>
      <Panel abierto={!!selK} onClose={() => setSelK(null)} titulo="Vista rápida del riesgo" subtitulo="Contraloría (INFOBRAS): probabilidad de terminar con retraso">
        {selK && (
          <div className="space-y-5">
            <div className="font-display text-lg font-semibold text-tinta">{nombreObra(selK.nombre)}</div>
            <div className="rounded-xl border border-linea p-4">
              <NivelBadge nivel={selK.nivel} score={selK.score} />
              <p className="mt-2 text-sm text-slate-700">Debería terminar el {fmtFecha(selK.fin_programado)}.</p>
            </div>
            <div>
              <div className="etiqueta mb-2">Qué aumenta el riesgo</div>
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-800">
                {(selK.factores ?? []).map((f) => (
                  <li key={f.descripcion}>{f.descripcion}</li>
                ))}
              </ul>
            </div>
            <Link to={`/cartera/${selK.codigo_infobras}`} className="btn-primario">
              Ver la ficha completa <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        )}
      </Panel>
    </div>
  )
}

function Reparto({ d }: { d: Resumen }) {
  const bajo = Math.max(0, d.cuaderno.activas - d.cuaderno.alto - d.cuaderno.medio)
  const datos = [
    { nivel: 'ALTO' as Nivel, n: d.cuaderno.alto },
    { nivel: 'MEDIO' as Nivel, n: d.cuaderno.medio },
    { nivel: 'BAJO' as Nivel, n: bajo },
  ]
  const total = d.cuaderno.activas || 1
  return (
    <div className="flex items-center gap-4">
      <div className="relative size-32 shrink-0" role="img" aria-label={`De ${fmtNum(d.cuaderno.activas)} obras: ${datos.map((x) => `${fmtNum(x.n)} en riesgo ${NIVEL_TEXTO[x.nivel].toLowerCase()}`).join(', ')}`}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={datos} dataKey="n" nameKey="nivel" innerRadius="70%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false} startAngle={90} endAngle={-270}>
              {datos.map((x) => (
                <Cell key={x.nivel} fill={COLOR_NIVEL[x.nivel]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="num font-display text-2xl leading-none font-semibold text-tinta">{fmtNum(d.cuaderno.activas)}</div>
            <div className="mt-0.5 text-[0.7rem] text-slate-500">obras</div>
          </div>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2.5">
        {datos.map((x) => (
          <li key={x.nivel}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="flex items-center gap-1.5 text-slate-700">
                <span className="size-2.5 rounded-full" style={{ background: COLOR_NIVEL[x.nivel] }} aria-hidden />
                {NIVEL_TEXTO[x.nivel]}
              </span>
              <span className="num font-semibold text-slate-900">{fmtPct(x.n / total)}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div className="h-full rounded-full" style={{ width: `${(100 * x.n) / total}%`, background: COLOR_NIVEL[x.nivel] }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Lugares({ d, departamento, elegir }: { d: Resumen; departamento: string | null; elegir: (x: string | null) => void }) {
  const top = [...d.distribucion].filter((x) => x.ambito !== 'MULTIDEPARTAMENTAL').sort((a, b) => b.alto - a.alto).slice(0, 7)
  const max = Math.max(...top.map((x) => x.alto), 1)
  return (
    <div>
      {departamento && (
        <button type="button" onClick={() => elegir(null)} className="btn-fantasma btn-sm mb-2 -ml-2">
          <ArrowLeft className="size-4" aria-hidden /> Volver a todo el Perú
        </button>
      )}
      <ul className="space-y-1">
        {top.map((x) => {
          const clicable = !departamento && !!centroDe(x.ambito)
          const contenido = (
            <>
              <span className="w-28 shrink-0 truncate text-left text-sm text-slate-800">{titulo(x.ambito)}</span>
              <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                <span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-senal to-alto" style={{ width: `${(100 * x.alto) / max}%` }} />
              </span>
              <span className="num w-8 text-right text-sm font-semibold text-alto">{fmtNum(x.alto)}</span>
            </>
          )
          return (
            <li key={x.ambito}>
              {clicable ? (
                <button type="button" onClick={() => elegir(x.ambito)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-white/[0.05]" aria-label={`Ver ${titulo(x.ambito)}: ${fmtNum(x.alto)} obras en riesgo alto`}>
                  {contenido}
                </button>
              ) : (
                <div className="flex items-center gap-2.5 px-1.5 py-1.5">{contenido}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function PanelDerecho({ d, departamento, elegir, abierto, alternar }: { d: Resumen; departamento: string | null; elegir: (x: string | null) => void; abierto: boolean; alternar: () => void }) {
  return (
    <PanelLateral lado="der" titulo="Análisis" icono={<BarChart3 className="size-4" aria-hidden />} abierto={abierto} alternar={alternar}>
      <Desplegable titulo="Revisar primero" resumen="Obras con mayor probabilidad de atraso" icono={<FileText className="size-4" aria-hidden />}>
        <Prioridad departamento={departamento} total={{ cuaderno: d.cuaderno.alto, cartera: d.cartera.alto }} />
      </Desplegable>
      <Desplegable titulo="Costo del atraso" resumen="Dónde se pierde más dinero si se atrasan" icono={<Coins className="size-4" aria-hidden />}>
        <CostoAtrasoZona departamento={departamento} />
      </Desplegable>
      <Desplegable titulo="Informe de la zona" resumen="Descárguelo en PDF o en Excel" icono={<FileDown className="size-4" aria-hidden />} abierto={false}>
        <p className="mb-3 text-sm text-slate-600">Cifras, obras a revisar, costo del atraso, entidades y método, listo para enviar.</p>
        <DescargarInforme departamento={departamento} compacto />
      </Desplegable>
      <Desplegable titulo={departamento ? 'Provincias con más alertas' : 'Dónde hay más alertas'} resumen={departamento ? 'Obras en riesgo alto' : 'Toque un departamento para verlo'} icono={<MapPinned className="size-4" aria-hidden />}>
        <Lugares d={d} departamento={departamento} elegir={elegir} />
      </Desplegable>
      <Desplegable titulo="Cómo se reparte el riesgo" resumen="Obras con cuaderno digital" icono={<IconoTorta className="size-4" aria-hidden />} abierto={false}>
        <Reparto d={d} />
      </Desplegable>
      <Desplegable titulo="Obras que más se atrasan" resumen="Por tipo de obra, en todo el país" icono={<HardHat className="size-4" aria-hidden />} abierto={false}>
        <TiposQueSeAtrasan />
      </Desplegable>
      <Desplegable titulo="¿Acierta el sistema?" resumen="Riesgo alto frente al azar" icono={<Target className="size-4" aria-hidden />} abierto={false}>
        <Acierto />
      </Desplegable>
      <Desplegable titulo="Preguntar a Amauta" resumen="La ley de contrataciones, explicada" icono={<MessageCircleQuestion className="size-4" aria-hidden />} abierto={false}>
        <PreguntaRapida />
      </Desplegable>
      <Desplegable titulo="Datos al día" resumen="De cuándo es la información" icono={<Database className="size-4" aria-hidden />} abierto={false}>
        <DatosAlDia cuaderno={d.fecha_corte_cuaderno} cartera={d.fecha_corte_cartera} />
      </Desplegable>
    </PanelLateral>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Tarjetas para explorar
// ---------------------------------------------------------------------------------------------------------------------

function Explorar({ d }: { d: Resumen }) {
  const TARJETAS: { a: string; t: string; x: string; i: NombreIlustracion; n?: string }[] = [
    { a: '/obras?nivel=ALTO', t: 'Alertas de atraso', x: 'Obras que podrían atrasarse', i: 'alertas', n: fmtNum(d.cuaderno.alto) },
    { a: '/cartera', t: 'Obras del país', x: 'Lo que registra la Contraloría', i: 'obras', n: fmtNum(d.cartera.activas) },
    { a: '/actores', t: 'Quién construye', x: 'Entidades y contratistas', i: 'actores' },
    { a: '/evaluar', t: 'Revisar un contrato', x: 'Antes de firmar', i: 'contrato' },
    { a: '/asistente', t: 'Preguntar a Amauta', x: 'La ley, explicada', i: 'ley' },
    { a: '/laboratorio', t: '¿Acierta?', x: 'Cómo se comprobó', i: 'acierto' },
  ]
  return (
    <nav aria-label="Explorar SATO" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6 xl:gap-2.5 xl:pr-20">
      {TARJETAS.map((c) => (
        <Link key={c.a} to={c.a} viewTransition className="tarjeta-explorar vidrio group relative flex items-center gap-3 overflow-hidden rounded-2xl p-3 xl:gap-2.5 xl:py-2.5">
          <Ilustracion nombre={c.i} className="h-16 w-20 shrink-0 xl:h-11 xl:w-14" />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 pr-8 font-display text-[1.05rem] leading-tight font-semibold text-tinta xl:text-[0.95rem]">
              {c.t}
              <ArrowRight className="size-4 text-senal opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
            </span>
            <span className="block truncate text-xs text-slate-500">{c.x}</span>
          </span>
          {c.n && <span className="num absolute top-2 right-2 rounded-full bg-senal px-2 py-0.5 font-display text-xs font-bold text-noche">{c.n}</span>}
        </Link>
      ))}
    </nav>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Debajo del mapa
// ---------------------------------------------------------------------------------------------------------------------

function Distribucion({ datos, departamento, elegir }: { datos: Resumen['distribucion']; departamento: string | null; elegir: (x: string) => void }) {
  const [vista, setVista] = useState<'tabla' | 'grafico'>('tabla')
  const d = datos.slice(0, 25).map((x) => ({ ...x, nombre: titulo(x.ambito) }))
  const unidad = departamento ? 'Provincia' : 'Departamento'
  const max = Math.max(...d.map((x) => x.evaluadas), 1)
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Segmentado
          etiqueta="Vista del detalle"
          valor={vista}
          onChange={setVista}
          opciones={[
            { v: 'tabla', l: 'Tabla' },
            { v: 'grafico', l: 'Gráfico' },
          ]}
        />
      </div>
      {vista === 'grafico' ? (
        <div style={{ height: Math.max(300, d.length * 22 + 50) }} role="img" aria-label={`Obras evaluadas y en riesgo alto por ${unidad.toLowerCase()}`}>
          <ResponsiveContainer>
            <BarChart data={d} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 4 }} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={COLORES.rejilla} />
              <XAxis type="number" tick={{ fontSize: 12 }} />
              <YAxis dataKey="nombre" type="category" tick={{ fontSize: 12 }} width={120} interval={0} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              <Bar isAnimationActive={false} dataKey="evaluadas" name="Obras evaluadas" fill={SERIE[0]} radius={[0, 4, 4, 0]} />
              <Bar isAnimationActive={false} dataKey="alto" name="En riesgo alto" fill={COLOR_NIVEL.ALTO} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="max-h-[420px] overflow-auto rounded-xl border border-linea">
          <table className="tabla">
            <thead>
              <tr>
                <th>{unidad}</th>
                <th className="text-right">Evaluadas</th>
                <th className="text-right">Riesgo alto</th>
                <th className="w-[40%]">Proporción</th>
              </tr>
            </thead>
            <tbody>
              {d.map((x) => {
                const prop = x.evaluadas ? x.alto / x.evaluadas : 0
                const clicable = !departamento && !!centroDe(x.ambito)
                return (
                  <tr key={x.ambito}>
                    <td className="font-medium text-slate-900">
                      {clicable ? (
                        <button type="button" className="enlace text-left" onClick={() => elegir(x.ambito)}>
                          {x.nombre}
                        </button>
                      ) : (
                        x.nombre
                      )}
                    </td>
                    <td className="num text-right">{fmtNum(x.evaluadas)}</td>
                    <td className="num text-right font-semibold text-alto">{fmtNum(x.alto)}</td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                          <div className="absolute inset-y-0 left-0 rounded-full bg-marca-400/50" style={{ width: `${(100 * x.evaluadas) / max}%` }} />
                          <div className="absolute inset-y-0 left-0 rounded-full bg-alto" style={{ width: `${(100 * x.alto) / max}%` }} />
                        </div>
                        <span className="num w-14 text-right text-xs text-slate-600">{x.evaluadas ? `${fmtDec(100 * prop, 1)} %` : '—'}</span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Confiabilidad({ historico }: { historico: Resumen['historico'] }) {
  const c = useCalibracion()
  const hist = historico.filter((h) => h.observables > 0 && h.observables === h.evaluadas).map((h) => ({ ...h, mes: fmtMes(h.fecha_corte) }))
  const niveles = c.data?.alerta_60d.niveles ?? []
  const veces = c.data && niveles[0] ? niveles[0].tasa_observada / c.data.alerta_60d.tasa_base : null
  return (
    <Seccion
      titulo="¿Se puede confiar en las alertas?"
      ayuda="backtest"
      subtitulo="Se probó con meses pasados: lo estimado frente a lo que realmente pasó."
      accion={
        <Link to="/laboratorio" viewTransition className="btn btn-sm">
          Ver la prueba completa
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          {veces !== null && (
            <div className="flex items-center gap-4 rounded-2xl border border-senal/30 bg-senal/[0.07] p-4">
              <Ilustracion nombre="acierto" className="h-20 w-24 shrink-0" />
              <div>
                <div className="num font-display text-[2.6rem] leading-none font-semibold text-senal">{fmtDec(veces, 1)}×</div>
                <p className="mt-1 text-sm text-slate-700">más probable encontrar un atraso revisando primero las obras en riesgo alto que eligiendo al azar.</p>
              </div>
            </div>
          )}
          <ul className="space-y-3">
            {niveles.map((n) => (
              <li key={n.nivel} className="grid grid-cols-[6.5rem_1fr_3.5rem] items-center gap-3">
                <NivelBadge nivel={n.nivel} compacto />
                <div className="flex h-3 gap-[2px]" role="img" aria-label={`${Math.round(100 * n.tasa_observada)} de cada 100 se atrasaron`}>
                  {Array.from({ length: 20 }, (_, i) => (
                    <span key={i} className="flex-1 rounded-[2px]" style={{ background: i < Math.round(20 * n.tasa_observada) ? COLOR_NIVEL[n.nivel] : 'rgba(255,255,255,0.07)' }} />
                  ))}
                </div>
                <span className="num text-right text-sm font-semibold text-slate-900">{Math.round(100 * n.tasa_observada)} / 100</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">De cada 100 obras de cada nivel, cuántas se atrasaron en los 60 días siguientes.</p>
        </div>
        <div className="lg:col-span-3">
          <h3 className="text-lg font-semibold text-slate-900">Alertas y atrasos mes a mes</h3>
          <div className="mt-3 h-64" role="img" aria-label="Alertas emitidas, atrasos ocurridos y alertas confirmadas por mes">
            <ResponsiveContainer>
              <LineChart data={hist} margin={{ left: -12, right: 12, top: 6 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLORES.rejilla} />
                <XAxis dataKey="mes" tick={{ fontSize: 12 }} minTickGap={20} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Line isAnimationActive={false} dataKey="alertas" name="Alertas emitidas" stroke={SERIE[0]} dot={false} strokeWidth={2} />
                <Line isAnimationActive={false} dataKey="eventos_observados" name="Atrasos ocurridos" stroke={SERIE[1]} dot={false} strokeWidth={2} />
                <Line isAnimationActive={false} dataKey="alertas_confirmadas" name="Alertas que acertaron" stroke={SERIE[2]} dot={{ r: 2.5 }} strokeWidth={2} strokeDasharray="5 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </Seccion>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Centro de control
// ---------------------------------------------------------------------------------------------------------------------

export default function Panorama() {
  const { departamento, setDepartamento } = useAmbito()
  const nav = useNavigate()
  const ancho = useEsAncho()
  const r = useQuery({ queryKey: ['resumen', departamento], queryFn: () => api<Resumen>(`/resumen${qs({ departamento })}`) })
  // la vista nacional da las columnas por departamento aunque se mire una sola zona
  const nacional = useQuery({ queryKey: ['resumen', null], queryFn: () => api<Resumen>('/resumen') })
  const puntos = usePuntos(departamento)
  const [fuente, setFuente] = useState<Fuente>('ambas')
  const [filtro, setFiltro] = useState<Filtro>('ALTO')
  const [izq, setIzq] = usePreferencia('sato:panel-izq', true)
  const [der, setDer] = usePreferencia('sato:panel-der', true)
  const [detalle, setDetalle] = usePreferencia('sato:panel-detalle', true)
  useModoMapa(ancho)

  const visibles = useMemo(() => {
    const f = fuente === 'ambas' ? puntos : puntos.filter((x) => x.tipo === fuente)
    return filtro === 'ALTO' ? f.filter((x) => x.nivel === 'ALTO') : f
  }, [puntos, fuente, filtro])

  if (r.isLoading) return <CargandoPagina />
  if (r.error) return <ErrorMsg error={r.error} reintentar={() => r.refetch()} />
  const d = r.data!

  const mapa = (
    <Suspense fallback={<div className="esqueleto h-full w-full" />}>
      <Peru3D
        fondo={ancho}
        puntos={visibles}
        departamentos={nacional.data?.distribucion ?? []}
        departamento={departamento}
        alElegirDepartamento={(x) => setDepartamento(x)}
        alAbrirObra={(p) => nav(p.tipo === 'cuaderno' ? `/obras/${p.id}` : `/cartera/${p.id}`, { viewTransition: true })}
      />
    </Suspense>
  )

  return (
    <div className="space-y-5">
      {/* primera pantalla: paneles sobre el Perú 3D */}
      <section aria-labelledby="titulo-panorama" className="flex flex-col gap-4 xl:h-[calc(100dvh-6.25rem)]">
        <div className="flex min-h-0 flex-1 flex-col gap-4 xl:flex-row xl:justify-between">
          <div className="interactivo order-1 min-h-0">
            <PanelIzquierdo d={d} departamento={departamento} fuente={fuente} setFuente={setFuente} filtro={filtro} setFiltro={setFiltro} abierto={izq} alternar={() => setIzq(!izq)} />
          </div>
          {!ancho && <div className="order-2 h-[62vh] min-h-[380px]">{mapa}</div>}
          {ancho && (
            <div className="pointer-events-none order-2 flex flex-1 items-end justify-center pb-1">
              <div className="vidrio interactivo flex flex-wrap items-center gap-x-4 gap-y-1 rounded-full px-4 py-2 text-xs text-slate-700">
                {(['ALTO', 'MEDIO', 'BAJO'] as Nivel[]).map((n) => (
                  <span key={n} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: COLOR_NIVEL[n] }} aria-hidden /> {NIVEL_TEXTO[n]}
                  </span>
                ))}
                <span className="num font-semibold text-slate-900">{fmtNum(visibles.length)} obras en el mapa</span>
                {departamento ? (
                  <button type="button" onClick={() => setDepartamento(null)} className="inline-flex items-center gap-1 rounded-full bg-senal px-2.5 py-0.5 font-semibold text-noche hover:brightness-110">
                    <ArrowLeft className="size-3.5" aria-hidden /> Todo el Perú
                  </button>
                ) : (
                  <span className="text-slate-500">Toque un departamento para verlo en bloque</span>
                )}
              </div>
            </div>
          )}
          <div className="interactivo order-3 min-h-0">
            <PanelDerecho d={d} departamento={departamento} elegir={(x) => setDepartamento(x)} abierto={der} alternar={() => setDer(!der)} />
          </div>
        </div>
        <div className="interactivo">
          <Explorar d={d} />
        </div>
      </section>
      {ancho && mapa}

      {/* debajo: el mapa se oscurece al bajar y aparecen los detalles */}
      <div className="interactivo space-y-5 pt-4">
        <section className="tarjeta overflow-hidden">
          <button
            type="button"
            onClick={() => setDetalle(!detalle)}
            aria-expanded={detalle}
            aria-controls="detalle-territorio"
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.03] sm:px-5"
          >
            <span className="grid size-8 place-items-center rounded-lg bg-senal/15 text-senal">
              <Table2 className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl font-semibold text-tinta">Detalle por {departamento ? 'provincia' : 'departamento'}</span>
              <span className="block text-sm text-slate-500">Dónde se concentran las obras en riesgo alto</span>
            </span>
            <span className="hidden rounded-full border border-white/10 px-3 py-1 text-sm font-semibold text-slate-700 sm:inline">{detalle ? 'Ocultar' : 'Mostrar'}</span>
            <ChevronRight className={`size-5 text-slate-500 transition-transform duration-200 ${detalle ? 'rotate-90' : ''}`} aria-hidden />
          </button>
          {detalle && (
            <div id="detalle-territorio" className="border-t border-white/[0.07] p-4 sm:p-5">
              <Distribucion datos={d.distribucion} departamento={departamento} elegir={(x) => setDepartamento(x)} />
            </div>
          )}
        </section>
        <Confiabilidad historico={d.historico} />
      </div>
    </div>
  )
}
