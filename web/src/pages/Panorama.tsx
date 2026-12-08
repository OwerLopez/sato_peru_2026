import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  BarChart3,
  Building2,
  ChevronRight,
  Coins,
  Compass,
  FileText,
  Layers,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PieChart as IconoTorta,
  Printer,
  Table2,
  Users,
  Wallet,
} from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CircleMarker, MapContainer, TileLayer, Tooltip as MapTip, useMap, ZoomControl } from 'react-leaflet'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, fmtDec, fmtFecha, fmtMes, fmtMillones, fmtNum, fmtPct, montoPartes, nombreObra, qs, titulo, useCalibracion, type Nivel } from '../api'
import { useAmbito } from '../ambito'
import { VistaPreviaCuaderno } from '../components/Factores'
import { Cargando, CargandoPagina, Desplegable, ErrorMsg, Kpi, NivelBadge, Panel, Seccion, Segmentado, Tendencia, Vacio } from '../components/ui'
import { COLOR_NIVEL, COLORES, SERIE } from '../lib/colores'
import { NIVEL_TEXTO } from '../lib/nivel'

/*
  Centro de control: la portada de SATO. Una sola pantalla para entender dónde están las obras en riesgo y actuar.
  El mapa ocupa el centro; a los costados, paneles que se abren y cierran con un clic (filtros y perfiles a la izquierda,
  obras prioritarias y reparto del riesgo a la derecha); abajo, el detalle por territorio y la confiabilidad del sistema.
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
interface Punto {
  id: string
  nombre: string
  lat: number
  lon: number
  nivel: Nivel | null
  score: number | null
  tipo: 'cuaderno' | 'cartera'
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
// Mapa
// ---------------------------------------------------------------------------------------------------------------------

function Encuadre({ puntos, clave }: { puntos: Punto[]; clave: string }) {
  const map = useMap()
  useEffect(() => {
    if (!puntos.length) return
    const lats = puntos.map((p) => p.lat).sort((a, b) => a - b)
    const lons = puntos.map((p) => p.lon).sort((a, b) => a - b)
    const q = (a: number[], f: number) => a[Math.min(a.length - 1, Math.max(0, Math.floor(f * (a.length - 1))))]
    map.fitBounds(
      [
        [q(lats, 0.01), q(lons, 0.01)],
        [q(lats, 0.99), q(lons, 0.99)],
      ],
      { padding: [24, 24], maxZoom: 9 },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])
  return null
}

/** Los paneles cambian el tamaño del mapa: Leaflet debe recalcularlo para no dejar zonas grises. */
function Redimensionar({ clave }: { clave: string }) {
  const map = useMap()
  useEffect(() => {
    const t = window.setTimeout(() => map.invalidateSize(), 320)
    return () => window.clearTimeout(t)
  }, [clave, map])
  return null
}

function usePuntos(departamento: string | null) {
  const p = { departamento }
  const mc = useQuery({
    queryKey: ['mapa-c', departamento],
    queryFn: () => api<{ cuaderno_id: string; denominacion: string; latitud: number; longitud: number; nivel: Nivel; score: number }[]>(`/obras/mapa${qs(p)}`),
  })
  const mk = useQuery({
    queryKey: ['mapa-k', departamento],
    queryFn: () => api<{ codigo_infobras: string; nombre: string; latitud: number; longitud: number; nivel: Nivel; score: number }[]>(`/cartera/mapa${qs(p)}`),
  })
  const puntos = useMemo<Punto[]>(
    () => [
      ...(mk.data ?? []).map((x) => ({ id: x.codigo_infobras, nombre: x.nombre, lat: x.latitud, lon: x.longitud, nivel: x.nivel, score: x.score, tipo: 'cartera' as const })),
      ...(mc.data ?? []).map((x) => ({ id: x.cuaderno_id, nombre: x.denominacion, lat: x.latitud, lon: x.longitud, nivel: x.nivel, score: x.score, tipo: 'cuaderno' as const })),
    ],
    [mc.data, mk.data],
  )
  return { puntos, cargando: mc.isLoading || mk.isLoading }
}

const ORDEN: Record<string, number> = { BAJO: 0, MEDIO: 1, ALTO: 2 }

function Mapa({ departamento, fuente, filtro, setFiltro, redimension }: { departamento: string | null; fuente: Fuente; filtro: Filtro; setFiltro: (f: Filtro) => void; redimension: string }) {
  const nav = useNavigate()
  const { puntos, cargando } = usePuntos(departamento)
  const deFuente = fuente === 'ambas' ? puntos : puntos.filter((x) => x.tipo === fuente)
  const visibles = filtro === 'ALTO' ? deFuente.filter((x) => x.nivel === 'ALTO') : deFuente
  const dibujo = [...visibles].sort((a, b) => (ORDEN[a.nivel ?? 'BAJO'] ?? 0) - (ORDEN[b.nivel ?? 'BAJO'] ?? 0))
  const altos = deFuente.filter((x) => x.nivel === 'ALTO').length
  return (
    <div className="mapa-noche relative h-full min-h-[420px] overflow-hidden rounded-2xl border border-white/10">
      {cargando && <div className="esqueleto absolute inset-0 z-[500] rounded-none" />}
      <MapContainer center={[-9.2, -75.0]} zoom={5} scrollWheelZoom={false} preferCanvas className="h-full w-full" zoomControl={false}>
        <TileLayer
          attribution="Mapa base &copy; Esri, HERE, Garmin, &copy; colaboradores de OpenStreetMap"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
          maxNativeZoom={16}
        />
        <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}" maxNativeZoom={16} />
        <ZoomControl position="bottomright" />
        <Encuadre puntos={puntos} clave={`${departamento ?? 'PE'}-${puntos.length}`} />
        <Redimensionar clave={redimension} />
        {dibujo.map((x) => {
          const color = x.nivel ? COLOR_NIVEL[x.nivel] : COLORES.gris
          const r = x.nivel === 'ALTO' ? 5 : x.nivel === 'MEDIO' ? 4 : 3
          return (
            <CircleMarker
              key={x.tipo + x.id}
              center={[x.lat, x.lon]}
              radius={r}
              pathOptions={{ color: x.nivel === 'ALTO' ? color : '#06111d', weight: x.nivel === 'ALTO' ? 4 : 1, opacity: x.nivel === 'ALTO' ? 0.28 : 0.9, fillColor: color, fillOpacity: 0.92 }}
              eventHandlers={{ click: () => nav(x.tipo === 'cuaderno' ? `/obras/${x.id}` : `/cartera/${x.id}`) }}
            >
              <MapTip>
                <div className="max-w-64 text-xs leading-snug">
                  <b className="text-[0.8rem]">{nombreObra(x.nombre).slice(0, 110)}</b>
                  <div className="mt-1 text-slate-600">
                    {x.tipo === 'cuaderno' ? 'Podría atrasarse en 60 días' : 'Podría terminar con retraso'} · riesgo {x.nivel ? NIVEL_TEXTO[x.nivel].toLowerCase() : '—'}
                    {x.score !== null && <> ({fmtPct(x.score)})</>}
                  </div>
                  <div className="mt-1 font-semibold text-marca-700">Clic para abrir la ficha</div>
                </div>
              </MapTip>
            </CircleMarker>
          )
        })}
      </MapContainer>
      {/* superposiciones de vidrio */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap items-start justify-between gap-2">
        <div className="vidrio pointer-events-auto rounded-xl px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span className="pulso relative size-2.5 rounded-full bg-alto text-alto" aria-hidden />
            <span className="num">{fmtNum(altos)}</span> obras en riesgo alto en el mapa
          </div>
          <div className="hidden text-xs text-slate-500 sm:block">Toque un punto para abrir la ficha de la obra</div>
        </div>
        <div className="vidrio pointer-events-auto rounded-xl p-1">
          <Segmentado
            etiqueta="Qué obras mostrar en el mapa"
            valor={filtro}
            onChange={setFiltro}
            opciones={[
              { v: 'ALTO', l: 'Solo riesgo alto' },
              { v: 'todos', l: 'Todas' },
            ]}
          />
        </div>
      </div>
      <div className="vidrio absolute bottom-3 left-3 z-[500] mr-16 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl px-3.5 py-2 text-sm text-slate-700">
        {(['ALTO', 'MEDIO', 'BAJO'] as Nivel[]).map((n) => (
          <span key={n} className="flex items-center gap-1.5">
            <span className="size-3 rounded-full ring-2 ring-noche" style={{ background: COLOR_NIVEL[n] }} aria-hidden /> Riesgo {NIVEL_TEXTO[n].toLowerCase()}
          </span>
        ))}
        <span className="num font-semibold text-slate-900">{fmtNum(visibles.length)} obras visibles</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Paneles laterales
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Panel lateral de la sala de control. En pantallas anchas se contrae a una franja con su ícono; en el teléfono y la
 * tableta se muestra completo, debajo del mapa.
 */
function PanelLateral({
  lado,
  titulo,
  icono,
  abierto,
  alternar,
  children,
}: {
  lado: 'izq' | 'der'
  titulo: string
  icono: ReactNode
  abierto: boolean
  alternar: () => void
  children: ReactNode
}) {
  const IconoCerrar = lado === 'izq' ? PanelLeftClose : PanelRightClose
  const IconoAbrir = lado === 'izq' ? PanelLeftOpen : PanelRightOpen
  const ancho = lado === 'izq' ? 'xl:w-[272px]' : 'xl:w-[340px]'
  return (
    <aside
      aria-label={titulo}
      className={`vidrio flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl transition-[width] xl:h-full duration-300 ease-out ${abierto ? ancho : 'xl:w-[58px]'}`}
    >
      <div className={`flex min-h-14 items-center gap-2 border-b border-white/[0.07] px-3 ${abierto ? '' : 'xl:flex-col xl:border-b-0 xl:px-0 xl:pt-3'}`}>
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg bg-senal/15 text-senal ${abierto ? '' : 'xl:hidden'}`}>{icono}</span>
        <h2 className={`min-w-0 flex-1 truncate font-display text-lg font-semibold text-tinta ${abierto ? '' : 'xl:hidden'}`}>{titulo}</h2>
        <button
          type="button"
          onClick={alternar}
          className="hidden size-9 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-white/[0.07] hover:text-white xl:grid"
          aria-expanded={abierto}
          aria-label={abierto ? `Cerrar el panel ${titulo.toLowerCase()}` : `Abrir el panel ${titulo.toLowerCase()}`}
        >
          {abierto ? <IconoCerrar className="size-[1.15rem]" aria-hidden /> : <IconoAbrir className="size-[1.15rem]" aria-hidden />}
        </button>
        {!abierto && (
          <button
            type="button"
            onClick={alternar}
            className="mt-2 hidden flex-1 items-center rounded-lg px-1 py-3 font-display text-base font-semibold whitespace-nowrap text-slate-600 transition-colors [writing-mode:vertical-rl] hover:bg-white/[0.05] hover:text-white xl:flex"
            tabIndex={-1}
            aria-hidden
          >
            <span className={lado === 'izq' ? 'rotate-180' : ''}>{titulo}</span>
          </button>
        )}
      </div>
      <div className={`min-h-0 flex-1 divide-y divide-white/[0.06] overflow-y-auto overscroll-contain ${abierto ? '' : 'xl:hidden'}`}>{children}</div>
    </aside>
  )
}

const PERFILES = [
  { rol: 'Supervisión e inspección', texto: 'Qué obras revisar esta semana y por qué', a: '/obras?nivel=ALTO' },
  { rol: 'Órgano de control', texto: 'Entidades con más retrasos que el promedio', a: '/actores?clasificacion=PEOR&activas=1' },
  { rol: 'Entidad que contrata', texto: 'Historial de una contratista antes de firmar', a: '/evaluar' },
  { rol: 'Empresa constructora', texto: 'Cómo terminan las obras de una entidad', a: '/actores' },
  { rol: 'Ciudadanía', texto: 'Obras en riesgo cerca de usted', a: '/cartera?estado=ACTIVA' },
]

function OpcionFuente({ activo, onClick, titulo: t, texto }: { activo: boolean; onClick: () => void; titulo: string; texto: string }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${activo ? 'border-senal/60 bg-senal/10' : 'border-white/[0.08] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]'}`}
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span className={`grid size-4 place-items-center rounded-full border-2 ${activo ? 'border-senal' : 'border-slate-400'}`} aria-hidden>
          {activo && <span className="size-1.5 rounded-full bg-senal" />}
        </span>
        {t}
      </span>
      <span className="mt-0.5 block pl-6 text-xs leading-snug text-slate-500">{texto}</span>
    </button>
  )
}

function PanelIzquierdo({ d, fuente, setFuente, abierto, alternar }: { d: Resumen; fuente: Fuente; setFuente: (f: Fuente) => void; abierto: boolean; alternar: () => void }) {
  return (
    <PanelLateral lado="izq" titulo="Qué ver" icono={<Layers className="size-4" aria-hidden />} abierto={abierto} alternar={alternar}>
      <Desplegable titulo="Fuente de las obras" resumen="Qué registro oficial se dibuja en el mapa" icono={<Compass className="size-4" aria-hidden />}>
        <div className="space-y-2" role="group" aria-label="Fuente de las obras del mapa">
          <OpcionFuente activo={fuente === 'ambas'} onClick={() => setFuente('ambas')} titulo="Todas las fuentes" texto={`${fmtNum(d.consolidado.obras)} obras en ejecución`} />
          <OpcionFuente
            activo={fuente === 'cuaderno'}
            onClick={() => setFuente('cuaderno')}
            titulo="Cuaderno de obra digital"
            texto={`Puede atrasarse en 60 días · al ${fmtFecha(d.fecha_corte_cuaderno)}`}
          />
          <OpcionFuente
            activo={fuente === 'cartera'}
            onClick={() => setFuente('cartera')}
            titulo="Contraloría (INFOBRAS)"
            texto={`Puede terminar con retraso · al ${fmtFecha(d.fecha_corte_cartera)}`}
          />
        </div>
      </Desplegable>
      <Desplegable titulo="Cómo leer los colores" resumen="El nivel de riesgo de cada obra" icono={<ListChecks className="size-4" aria-hidden />}>
        <ul className="space-y-2.5 text-sm text-slate-700">
          <li className="flex gap-2.5">
            <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: COLOR_NIVEL.ALTO }} aria-hidden />
            <span>
              <b className="text-slate-900">Alto:</b> conviene revisarla primero; es mucho más probable que se atrase.
            </span>
          </li>
          <li className="flex gap-2.5">
            <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: COLOR_NIVEL.MEDIO }} aria-hidden />
            <span>
              <b className="text-slate-900">Medio:</b> merece seguimiento.
            </span>
          </li>
          <li className="flex gap-2.5">
            <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: COLOR_NIVEL.BAJO }} aria-hidden />
            <span>
              <b className="text-slate-900">Bajo:</b> por ahora no muestra señales de atraso.
            </span>
          </li>
        </ul>
        <p className="mt-3 rounded-lg bg-white/[0.04] p-2.5 text-xs leading-relaxed text-slate-500">
          Son estimaciones calculadas con datos públicos para decidir qué supervisar primero. No son certezas ni acusaciones.
        </p>
      </Desplegable>
      <Desplegable titulo="¿Qué viene a hacer?" resumen="Accesos directos según su perfil" icono={<Users className="size-4" aria-hidden />} abierto={false}>
        <ul className="space-y-1.5">
          {PERFILES.map((r) => (
            <li key={r.rol}>
              <Link to={r.a} className="group flex items-center gap-2 rounded-lg border border-white/[0.07] px-3 py-2.5 transition-colors hover:border-senal/50 hover:bg-white/[0.04]">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{r.rol}</span>
                  <span className="block text-xs text-slate-500">{r.texto}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-slate-400 group-hover:text-senal" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Desplegable>
    </PanelLateral>
  )
}

function FilaObra({ nombre, lugar, factor, nivel, score, onClick }: { nombre: string; lugar: string; factor?: string; nivel: Nivel; score: number; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="group flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/[0.05]">
        <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-lg bg-alto-suave font-display text-sm font-bold text-alto num">{Math.round(100 * score)}%</span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-snug font-semibold text-slate-900">{nombreObra(nombre)}</span>
          <span className="mt-0.5 block truncate text-xs text-slate-500">{lugar}</span>
          {factor && <span className="mt-1 line-clamp-1 block text-xs text-slate-600">Por qué: {factor}</span>}
        </span>
        <span className="sr-only">{`Riesgo ${NIVEL_TEXTO[nivel].toLowerCase()}`}</span>
        <ChevronRight className="mt-2.5 size-4 shrink-0 text-slate-400 transition-colors group-hover:text-senal" aria-hidden />
      </button>
    </li>
  )
}

function Prioridad({ departamento, total }: { departamento: string | null; total: { cuaderno: number; cartera: number } }) {
  const [tab, setTab] = useState<'cuaderno' | 'cartera'>('cuaderno')
  const [sel, setSel] = useState<ItemC | null>(null)
  const [selK, setSelK] = useState<ItemK | null>(null)
  const p = { departamento, nivel: 'ALTO', limite: 8 }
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
          <Cargando filas={5} />
        ) : q.error ? (
          <ErrorMsg error={q.error} reintentar={() => q.refetch()} />
        ) : tab === 'cuaderno' ? (
          rc.data!.items.length === 0 ? (
            <Vacio titulo="Ninguna obra en riesgo alto" texto="En esta zona no hay obras con cuaderno digital en riesgo alto." />
          ) : (
            <ol className="-mx-2.5">
              {rc.data!.items.map((x) => (
                <FilaObra
                  key={x.prediccion_id}
                  nombre={x.nombre}
                  lugar={`${titulo(x.provincia)}, ${titulo(x.departamento)} · ${x.entidad}`}
                  factor={x.factores?.[0]?.descripcion}
                  nivel={x.nivel}
                  score={x.score}
                  onClick={() => setSel(x)}
                />
              ))}
            </ol>
          )
        ) : rk.data!.items.length === 0 ? (
          <Vacio titulo="Ninguna obra en riesgo alto" texto="En esta zona no hay obras de INFOBRAS en riesgo alto." />
        ) : (
          <ol className="-mx-2.5">
            {rk.data!.items.map((x) => (
              <FilaObra
                key={x.codigo_infobras}
                nombre={x.nombre}
                lugar={`${titulo(x.provincia)}, ${titulo(x.departamento)} · ${fmtMillones(x.monto)}`}
                factor={x.factores?.[0]?.descripcion}
                nivel={x.nivel}
                score={x.score}
                onClick={() => setSelK(x)}
              />
            ))}
          </ol>
        )}
      </div>
      <Link to={tab === 'cuaderno' ? '/obras?nivel=ALTO' : '/cartera?nivel=ALTO'} className="enlace mt-3 inline-flex items-center gap-1.5 text-sm">
        Ver las {fmtNum(tab === 'cuaderno' ? total.cuaderno : total.cartera)} obras en riesgo alto <ArrowRight className="size-4" aria-hidden />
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
              <p className="mt-2 text-sm text-slate-700">
                Estimación {selK.modelo === 'seguimiento' ? 'del seguimiento mensual (incluye cuánto se ha gastado)' : 'hecha al inicio de la obra'}. Debería terminar el{' '}
                {fmtFecha(selK.fin_programado)}.
              </p>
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
      <div className="relative size-36 shrink-0" role="img" aria-label={`De ${fmtNum(d.cuaderno.activas)} obras: ${datos.map((x) => `${fmtNum(x.n)} en riesgo ${NIVEL_TEXTO[x.nivel].toLowerCase()}`).join(', ')}`}>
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
            <div className="mt-1 text-[0.7rem] leading-tight text-slate-500">obras con
              <br />
              cuaderno</div>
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
              <span className="num font-semibold text-slate-900">{fmtNum(x.n)}</span>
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

function Inversion({ d }: { d: Resumen }) {
  const filas = [
    { l: 'Con cuaderno digital', total: d.cuaderno.monto_activo, alto: d.cuaderno.monto_alto },
    { l: 'Contraloría (INFOBRAS)', total: d.cartera.monto_activo, alto: d.cartera.monto_alto },
  ]
  return (
    <ul className="space-y-3.5">
      {filas.map((f) => (
        <li key={f.l}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-slate-700">{f.l}</span>
            <span className="num text-xs text-slate-500">{f.total ? fmtPct(f.alto / f.total) : '—'} en riesgo alto</span>
          </div>
          <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full bg-alto" style={{ width: `${f.total ? (100 * f.alto) / f.total : 0}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-500">
            <span className="num">{fmtMillones(f.alto)} en riesgo</span>
            <span className="num">de {fmtMillones(f.total)}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}

function PanelDerecho({ d, departamento, abierto, alternar }: { d: Resumen; departamento: string | null; abierto: boolean; alternar: () => void }) {
  return (
    <PanelLateral lado="der" titulo="Análisis" icono={<BarChart3 className="size-4" aria-hidden />} abierto={abierto} alternar={alternar}>
      <Desplegable titulo="Obras que revisar primero" resumen="Las de mayor probabilidad estimada" icono={<FileText className="size-4" aria-hidden />}>
        <Prioridad departamento={departamento} total={{ cuaderno: d.cuaderno.alto, cartera: d.cartera.alto }} />
      </Desplegable>
      <Desplegable titulo="Cómo se reparte el riesgo" resumen="Obras con cuaderno digital por nivel" icono={<IconoTorta className="size-4" aria-hidden />}>
        <Reparto d={d} />
      </Desplegable>
      <Desplegable titulo="Dinero en juego" resumen="Inversión de las obras en riesgo alto" icono={<Coins className="size-4" aria-hidden />} abierto={false}>
        <Inversion d={d} />
        <p className="mt-3 text-xs leading-relaxed text-slate-500">Es el monto del contrato de esas obras, no una pérdida.</p>
      </Desplegable>
    </PanelLateral>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Detalle inferior
// ---------------------------------------------------------------------------------------------------------------------

function Distribucion({ datos, departamento }: { datos: Resumen['distribucion']; departamento: string | null }) {
  const [vista, setVista] = useState<'grafico' | 'tabla'>('tabla')
  const d = datos.slice(0, 25).map((x) => ({ ...x, ambito: titulo(x.ambito) }))
  const unidad = departamento ? 'Provincia' : 'Departamento'
  const max = Math.max(...d.map((x) => x.evaluadas), 1)
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Obras con cuaderno digital evaluadas y cuántas están en riesgo alto, por {unidad.toLowerCase()}.</p>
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
              <YAxis dataKey="ambito" type="category" tick={{ fontSize: 12 }} width={120} interval={0} />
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
                <th className="w-[38%]">Proporción en riesgo alto</th>
              </tr>
            </thead>
            <tbody>
              {d.map((x) => {
                const prop = x.evaluadas ? x.alto / x.evaluadas : 0
                return (
                  <tr key={x.ambito}>
                    <td className="font-medium text-slate-900">{x.ambito}</td>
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
  const [vista, setVista] = useState<'grafico' | 'tabla'>('grafico')
  // solo cortes cuyo resultado a 60 días ya es observable: los más recientes aún no pueden confirmarse
  const hist = historico.filter((h) => h.observables > 0 && h.observables === h.evaluadas).map((h) => ({ ...h, mes: fmtMes(h.fecha_corte) }))
  const niveles = c.data?.alerta_60d.niveles ?? []
  const maxTasa = Math.max(...niveles.map((m) => m.tasa_observada), 0.0001)
  return (
    <Seccion
      titulo="¿Qué tan confiables son las alertas?"
      ayuda="backtest"
      subtitulo="Se probó con el pasado: cada mes se calculó el riesgo solo con lo que se sabía en esa fecha y luego se comparó con lo que realmente pasó."
      accion={
        <Link to="/laboratorio" className="btn btn-sm">
          Ver la prueba completa
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <h3 className="text-lg font-semibold text-slate-900">Lo que ocurrió con cada nivel</h3>
          <p className="mt-1 text-sm text-slate-600">De cada 100 obras de cada nivel, cuántas se atrasaron formalmente en los 60 días siguientes.</p>
          <ul className="mt-4 space-y-4">
            {niveles.map((n) => (
              <li key={n.nivel} className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
                <NivelBadge nivel={n.nivel} compacto />
                <div>
                  <span className="num text-sm text-slate-800">
                    <b className="font-display text-xl">{Math.round(100 * n.tasa_observada)}</b> de cada 100
                  </span>
                  <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full" style={{ width: `${(100 * n.tasa_observada) / maxTasa}%`, background: COLOR_NIVEL[n.nivel] }} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {c.data && (
            <p className="mt-5 rounded-xl border border-senal/25 bg-senal/[0.07] p-3.5 text-sm leading-relaxed text-slate-700">
              En promedio se atrasan <b className="text-slate-900">{Math.round(100 * c.data.alerta_60d.tasa_base)} de cada 100</b>. Revisar primero las obras en riesgo alto multiplica por{' '}
              <b className="text-slate-900">{niveles[0] ? fmtDec(niveles[0].tasa_observada / c.data.alerta_60d.tasa_base, 1) : '—'}</b> la probabilidad de encontrar un atraso frente a elegir al azar
              (de {fmtMes(c.data.alerta_60d.desde)} a {fmtMes(c.data.alerta_60d.hasta)}; {fmtNum(c.data.alerta_60d.n)} observaciones).
            </p>
          )}
        </div>
        <div className="lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-slate-900">Alertas y atrasos mes a mes</h3>
            <Segmentado
              etiqueta="Vista del historial"
              valor={vista}
              onChange={setVista}
              opciones={[
                { v: 'grafico', l: 'Gráfico' },
                { v: 'tabla', l: 'Tabla' },
              ]}
            />
          </div>
          {vista === 'grafico' ? (
            <div className="mt-3 h-64" role="img" aria-label="Alertas emitidas, atrasos ocurridos y alertas confirmadas por mes">
              <ResponsiveContainer>
                <LineChart data={hist} margin={{ left: -12, right: 12, top: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={COLORES.rejilla} />
                  <XAxis dataKey="mes" tick={{ fontSize: 12 }} minTickGap={20} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                  <Line isAnimationActive={false} dataKey="alertas" name="Alertas emitidas (riesgo alto)" stroke={SERIE[0]} dot={false} strokeWidth={2} />
                  <Line isAnimationActive={false} dataKey="eventos_observados" name="Atrasos que ocurrieron" stroke={SERIE[1]} dot={false} strokeWidth={2} />
                  <Line isAnimationActive={false} dataKey="alertas_confirmadas" name="Alertas que acertaron" stroke={SERIE[2]} dot={{ r: 2.5 }} strokeWidth={2} strokeDasharray="5 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-3 max-h-64 overflow-auto rounded-xl border border-linea">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th className="text-right">Alertas emitidas</th>
                    <th className="text-right">Atrasos ocurridos</th>
                    <th className="text-right">Alertas que acertaron</th>
                  </tr>
                </thead>
                <tbody>
                  {[...hist].reverse().map((h) => (
                    <tr key={h.fecha_corte}>
                      <td>{h.mes}</td>
                      <td className="num text-right">{fmtNum(h.alertas)}</td>
                      <td className="num text-right">{fmtNum(h.eventos_observados)}</td>
                      <td className="num text-right">{fmtNum(h.alertas_confirmadas)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Seccion>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Portada
// ---------------------------------------------------------------------------------------------------------------------

/** Cartel de obra: la lectura principal, con la cinta de señalización como borde. */
function Cartel({ d, departamento }: { d: Resumen; departamento: string | null }) {
  const lugar = departamento ? titulo(departamento) : 'Todo el Perú'
  return (
    <section aria-labelledby="titulo-panorama" className="cartel rounded-2xl">
      <div className="cinta h-2" aria-hidden />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 p-5 sm:p-7">
        <div className="min-w-0 max-w-4xl flex-1 basis-[28rem]">
          <p className="flex items-center gap-2 text-sm font-semibold text-senal">
            <Building2 className="size-4" aria-hidden /> Centro de control de obras públicas · {lugar}
          </p>
          <h1 id="titulo-panorama" className="mt-2 font-display text-[1.9rem] leading-[1.08] font-semibold text-white sm:text-[2.75rem]">
            {fmtNum(d.cuaderno.alto)} obras en ejecución podrían atrasarse en los próximos 60 días
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-700">
            Y {fmtNum(d.cartera.alto)} obras registradas por la Contraloría podrían terminar con retraso. Úselo para decidir qué revisar primero: son estimaciones, no certezas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/obras?nivel=ALTO" className="btn-primario h-11 rounded-full px-5">
            Revisar las {fmtNum(d.cuaderno.alto)} alertas <ArrowRight className="size-4" aria-hidden />
          </Link>
          <button type="button" className="btn h-11 rounded-full border-white/15 bg-white/[0.06]" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden /> Imprimir
          </button>
        </div>
      </div>
      <dl className="grid grid-cols-2 border-t border-white/[0.08] text-sm md:grid-cols-4">
        {[
          ['Zona', lugar],
          ['Cuaderno de obra digital', `al ${fmtFecha(d.fecha_corte_cuaderno)}`],
          ['Contraloría (INFOBRAS)', `al ${fmtFecha(d.fecha_corte_cartera)}`],
          ['Obras en ejecución vigiladas', fmtNum(d.consolidado.obras)],
        ].map(([l, v], i) => (
          <div key={l} className={`px-5 py-3 sm:px-7 ${i > 0 ? 'border-l border-white/[0.08]' : ''} ${i > 1 ? 'border-t border-white/[0.08] md:border-t-0' : ''} ${i === 2 ? 'border-l-0 md:border-l' : ''}`}>
            <dt className="text-xs text-slate-500">{l}</dt>
            <dd className="num mt-0.5 font-display text-lg font-semibold text-white">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default function Panorama() {
  const { departamento } = useAmbito()
  const r = useQuery({ queryKey: ['resumen', departamento], queryFn: () => api<Resumen>(`/resumen${qs({ departamento })}`) })
  const [fuente, setFuente] = useState<Fuente>('ambas')
  const [filtro, setFiltro] = useState<Filtro>('ALTO')
  const [izq, setIzq] = usePreferencia('sato:panel-izq', true)
  const [der, setDer] = usePreferencia('sato:panel-der', true)
  const [detalle, setDetalle] = usePreferencia('sato:panel-detalle', true)
  if (r.isLoading) return <CargandoPagina />
  if (r.error) return <ErrorMsg error={r.error} reintentar={() => r.refetch()} />
  const d = r.data!
  const inv = montoPartes(d.consolidado.monto)
  const invAlto = montoPartes(d.consolidado.monto_alto)
  const serieAlertas = d.historico.map((h) => h.alertas)
  const serieEvaluadas = d.historico.map((h) => h.evaluadas)
  return (
    <div className="encender space-y-5">
      <Cartel d={d} departamento={departamento} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          titulo="Obras en ejecución vigiladas"
          icono={<Building2 className="size-4" aria-hidden />}
          valor={fmtNum(d.consolidado.obras)}
          unidad="obras"
          tendencia={<Tendencia valores={serieEvaluadas} etiqueta="Evolución de las obras evaluadas por mes" />}
          detalle={`${fmtNum(d.cuaderno.activas)} con cuaderno digital y ${fmtNum(d.cartera.activas)} en INFOBRAS (${fmtNum(d.consolidado.en_ambos)} están en ambas y se cuentan una vez).`}
        />
        <Kpi titulo="Dinero que se está invirtiendo" icono={<Wallet className="size-4" aria-hidden />} valor={inv.valor} unidad={inv.unidad} detalle="Monto del contrato o costo de las obras en ejecución evaluadas." />
        <Kpi
          titulo="Podrían atrasarse en 60 días"
          icono={<FileText className="size-4" aria-hidden />}
          tono="alto"
          ayuda="atraso_formal"
          valor={fmtNum(d.cuaderno.alto)}
          unidad={`de ${fmtNum(d.cuaderno.activas)} obras con cuaderno digital`}
          tendencia={<Tendencia valores={serieAlertas} tono="alto" etiqueta="Evolución mensual de las obras en riesgo alto" />}
          detalle={`Además, ${fmtNum(d.cuaderno.medio)} obras en riesgo medio.`}
        />
        <Kpi
          titulo="Dinero en obras de riesgo alto"
          icono={<Coins className="size-4" aria-hidden />}
          tono="alto"
          valor={invAlto.valor}
          unidad={invAlto.unidad}
          detalle={`${fmtNum(d.consolidado.alto)} obras en riesgo alto en al menos una fuente. Es el monto comprometido, no una pérdida.`}
        />
      </div>

      {/* sala de control: paneles desplegables a los costados del mapa */}
      <div
        className="flex flex-col gap-4 xl:grid xl:h-[min(80vh,780px)] xl:[grid-template-columns:auto_minmax(0,1fr)_auto]"
        role="region"
        aria-label="Mapa de obras con paneles de análisis"
      >
        <div className="order-2 min-h-0 xl:order-1 xl:h-full">
          <PanelIzquierdo d={d} fuente={fuente} setFuente={setFuente} abierto={izq} alternar={() => setIzq(!izq)} />
        </div>
        <div className="order-1 h-[62vh] min-h-[420px] xl:order-2 xl:h-auto">
          <Mapa departamento={departamento} fuente={fuente} filtro={filtro} setFiltro={setFiltro} redimension={`${izq}-${der}`} />
        </div>
        <div className="order-3 min-h-0 xl:h-full">
          <PanelDerecho d={d} departamento={departamento} abierto={der} alternar={() => setDer(!der)} />
        </div>
      </div>

      {/* detalle inferior desplegable, como el cajón de una sala de control */}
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
          <span className="hidden rounded-full border border-white/10 px-3 py-1 text-sm font-semibold text-slate-700 sm:inline">{detalle ? 'Ocultar detalle' : 'Mostrar detalle'}</span>
          <ChevronRight className={`size-5 text-slate-500 transition-transform duration-200 ${detalle ? 'rotate-90' : ''}`} aria-hidden />
        </button>
        {detalle && (
          <div id="detalle-territorio" className="border-t border-white/[0.07] p-4 sm:p-5">
            <Distribucion datos={d.distribucion} departamento={departamento} />
          </div>
        )}
      </section>

      <Confiabilidad historico={d.historico} />
    </div>
  )
}
