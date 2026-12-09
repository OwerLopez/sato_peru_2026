import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  BarChart3,
  BookOpen,
  BookOpenCheck,
  Building2,
  ChevronDown,
  Coins,
  Database,
  ExternalLink,
  FileText,
  Handshake,
  HardHat,
  LayoutDashboard,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Dialog, Tooltip } from 'radix-ui'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, fmtFecha, qs, titulo, useEstado } from './api'
import { useAmbito } from './ambito'
import { useAuth } from './auth'
import { Mascota } from './components/Mascota'
import { CargandoPagina, LimiteDeError, Vacio } from './components/ui'
import { ESTATICO } from './estatico'

// Cada página se descarga al visitarla: el mapa y los gráficos no se cargan en pantallas que no los usan
const Actores = lazy(() => import('./pages/Actores'))
const ActorDetalle = lazy(() => import('./pages/ActorDetalle'))
const AsistentePagina = lazy(() => import('./pages/Asistente'))
const EvaluarContratacion = lazy(() => import('./pages/EvaluarContratacion'))
const Buscar = lazy(() => import('./pages/Buscar'))
const Cartera = lazy(() => import('./pages/Cartera'))
const CarteraDetalle = lazy(() => import('./pages/CarteraDetalle'))
const Comparador = lazy(() => import('./pages/Comparador'))
const Fuentes = lazy(() => import('./pages/Fuentes'))
const Guia = lazy(() => import('./pages/Guia'))
const Laboratorio = lazy(() => import('./pages/Laboratorio'))
const Landing = lazy(() => import('./pages/Landing'))
const Ingresar = lazy(() => import('./pages/Ingresar'))
const Impacto = lazy(() => import('./pages/Impacto'))
const ObraDetalle = lazy(() => import('./pages/ObraDetalle'))
const Obras = lazy(() => import('./pages/Obras'))
const Panorama = lazy(() => import('./pages/Panorama'))
const Sistema = lazy(() => import('./pages/Sistema'))
const Suscribirse = lazy(() => import('./pages/Suscribirse'))

// Organizada por tarea, con nombres que cualquier persona entiende: vigilar las obras, conocer a quién las ejecuta,
// consultar la ley y, plegado, cómo funciona el sistema.
const NAV = [
  {
    grupo: 'Vigilar las obras',
    items: [
      { to: '/panel', label: 'Centro de control', icono: LayoutDashboard, end: true },
      { to: '/obras', label: 'Alertas de atraso', icono: FileText },
      { to: '/cartera', label: 'Todas las obras del país', icono: Building2 },
      { to: '/impacto', label: 'Costo del atraso', icono: Coins },
    ],
  },
  {
    grupo: 'Quién construye',
    items: [
      { to: '/actores', label: 'Entidades y contratistas', icono: HardHat },
      { to: '/evaluar', label: 'Revisar una contratación', icono: Handshake },
    ],
  },
  {
    grupo: 'Consultar la ley',
    items: [{ to: '/asistente', label: 'Preguntar a Amauta', icono: BookOpenCheck }],
  },
  {
    grupo: 'Cómo funciona',
    plegable: true,
    items: [
      { to: '/comparador', label: 'Comparar obras', icono: BarChart3 },
      { to: '/laboratorio', label: '¿Qué tan bien acierta?', icono: ShieldCheck },
      { to: '/fuentes', label: 'De dónde salen los datos', icono: Database },
      { to: '/sistema', label: 'Estado del sistema', icono: Activity },
      { to: '/guia', label: 'Guía y glosario', icono: BookOpen },
    ],
  },
]

type ItemNav = (typeof NAV)[number]['items'][number] & { end?: boolean }

const CLAVE_RAIL = 'sato:barra-compacta'

function EnlaceNav({ n, alNavegar, compacta }: { n: ItemNav; alNavegar?: () => void; compacta?: boolean }) {
  const enlace = (
    <NavLink
      to={n.to}
      end={n.end}
      viewTransition
      onClick={alNavegar}
      aria-label={compacta ? n.label : undefined}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-lg py-2.5 text-[0.95rem] font-semibold transition-colors duration-150 ${compacta ? 'justify-center px-0' : 'px-3'} ${
          isActive ? 'bg-gradient-to-r from-senal/[0.16] to-transparent text-white' : 'text-slate-600 hover:bg-white/[0.05] hover:text-white'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="cinta absolute inset-y-1.5 left-0 w-1 rounded-r" aria-hidden />}
          <n.icono className={`size-[1.2rem] shrink-0 ${isActive ? 'text-senal' : ''}`} aria-hidden />
          {!compacta && <span className="truncate">{n.label}</span>}
        </>
      )}
    </NavLink>
  )
  if (!compacta) return enlace
  return (
    <Tooltip.Root delayDuration={80}>
      <Tooltip.Trigger asChild>{enlace}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="right" sideOffset={10} style={{ zIndex: 'var(--z-ayuda)' }} className="animate-aparecer rounded-md border border-white/10 bg-noche px-2.5 py-1.5 text-sm font-semibold text-slate-900 shadow-lg">
          {n.label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

const ESTADO_TEXTO = { OPERATIVO: 'Operativo', CON_AVISOS: 'Operativo con avisos', DEGRADADO: 'Con fallas' } as const
const ESTADO_PUNTO = { OPERATIVO: 'bg-bajo text-bajo', CON_AVISOS: 'bg-amber-500 text-amber-500', DEGRADADO: 'bg-alto text-alto' } as const

function Logo({ className = 'size-9' }: { className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className={`${className} rounded-lg ring-1 ring-white/15`} />
}

function Marca({ compacta, sinTexto }: { compacta?: boolean; sinTexto?: boolean }) {
  return (
    <NavLink to="/panel" className="flex items-center gap-3 rounded-lg" aria-label={sinTexto ? 'SATO, ir al centro de control' : undefined}>
      <Logo className={compacta ? 'size-8' : 'size-10'} />
      {!sinTexto && (
        <span className="leading-tight">
          <span className="block font-display text-[1.35rem] font-bold tracking-wide text-white">SATO</span>
          {!compacta && <span className="block text-xs font-medium text-slate-500">Alerta temprana de obras públicas</span>}
        </span>
      )}
    </NavLink>
  )
}

function Navegacion({ alNavegar, compacta, alternar }: { alNavegar?: () => void; compacta?: boolean; alternar?: () => void }) {
  const { departamento } = useAmbito()
  const r = useQuery({
    queryKey: ['resumen', departamento],
    queryFn: () => api<{ fecha_corte_cuaderno: string; fecha_corte_cartera: string | null }>(`/resumen${qs({ departamento })}`),
  })
  const estado = useEstado()
  return (
    <div className="flex h-full flex-col border-r border-white/[0.07] bg-noche/95 text-white backdrop-blur-xl">
      <div className="cinta h-1.5 shrink-0" aria-hidden />
      <div className={`flex items-center border-b border-white/[0.07] pt-4 pb-4 ${compacta ? 'flex-col gap-3 px-2' : 'justify-between gap-2 px-5'}`}>
        <Marca sinTexto={compacta} />
        {alternar && (
          <button
            type="button"
            onClick={alternar}
            className="grid size-9 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-white"
            aria-label={compacta ? 'Expandir el menú lateral' : 'Contraer el menú lateral'}
            aria-expanded={!compacta}
          >
            {compacta ? <PanelLeftOpen className="size-[1.15rem]" aria-hidden /> : <PanelLeftClose className="size-[1.15rem]" aria-hidden />}
          </button>
        )}
      </div>
      <nav className={`flex-1 space-y-5 overflow-y-auto py-4 ${compacta ? 'px-2' : 'px-3'}`} aria-label="Navegación principal">
        {NAV.map((g) =>
          'plegable' in g && !compacta ? (
            <GrupoPlegable key={g.grupo} titulo={g.grupo} items={g.items} alNavegar={alNavegar} />
          ) : (
            <div key={g.grupo}>
              {compacta ? <div className="mx-auto mb-2 h-px w-8 bg-white/10" aria-hidden /> : <div className="px-3 pb-1.5 text-xs font-semibold text-slate-500">{g.grupo}</div>}
              <ul className="space-y-0.5">
                {g.items.map((n) => (
                  <li key={n.to}>
                    <EnlaceNav n={n} alNavegar={alNavegar} compacta={compacta} />
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </nav>
      {compacta ? (
        estado.data && (
          <NavLink to="/sistema" className="mx-auto mb-4 grid size-10 place-items-center rounded-lg hover:bg-white/[0.06]" aria-label={`Sistema: ${ESTADO_TEXTO[estado.data.estado].toLowerCase()}`}>
            <span className={`pulso relative size-2.5 rounded-full ${ESTADO_PUNTO[estado.data.estado]}`} aria-hidden />
          </NavLink>
        )
      ) : (
        <div className="m-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-sm">
          <div className="font-semibold text-white">Datos actualizados al</div>
          <dl className="mt-1.5 space-y-1 text-slate-500">
            <div className="flex justify-between gap-2">
              <dt>Cuaderno de obra digital</dt>
              <dd className="num font-medium text-slate-900">{r.data ? fmtFecha(r.data.fecha_corte_cuaderno) : '…'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt>INFOBRAS</dt>
              <dd className="num font-medium text-slate-900">{r.data ? fmtFecha(r.data.fecha_corte_cartera) : '…'}</dd>
            </div>
          </dl>
          {estado.data && (
            <NavLink to="/sistema" onClick={alNavegar} className="mt-2.5 flex items-center gap-2 border-t border-white/[0.08] pt-2.5 font-semibold text-slate-700 hover:text-white">
              <span className={`pulso relative size-2.5 rounded-full ${ESTADO_PUNTO[estado.data.estado]}`} aria-hidden />
              Sistema {ESTADO_TEXTO[estado.data.estado].toLowerCase()}
            </NavLink>
          )}
        </div>
      )}
    </div>
  )
}

/** Grupo de navegación desplegable: se abre solo si la pantalla actual pertenece a él o si el usuario lo dejó abierto. */
function GrupoPlegable({ titulo, items, alNavegar }: { titulo: string; items: ItemNav[]; alNavegar?: () => void }) {
  const { pathname } = useLocation()
  const dentro = items.some((n) => pathname.startsWith(n.to))
  const [preferido, setPreferido] = useState(() => localStorage.getItem('sato:nav-analisis') === '1')
  const abierto = dentro || preferido
  return (
    <div>
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-md px-3 pb-1.5 text-left text-xs font-semibold text-slate-500 hover:text-white"
        aria-expanded={abierto}
        onClick={() => {
          localStorage.setItem('sato:nav-analisis', abierto ? '0' : '1')
          setPreferido(!abierto)
        }}
      >
        {titulo}
        <ChevronDown className={`size-4 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {abierto && (
        <ul className="space-y-0.5">
          {items.map((n) => (
            <li key={n.to}>
              <EnlaceNav n={n} alNavegar={alNavegar} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Busqueda({ alBuscar, autoFocus }: { alBuscar?: () => void; autoFocus?: boolean }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  return (
    <form
      role="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault()
        if (q.trim()) {
          nav(`/buscar?q=${encodeURIComponent(q.trim())}`)
          alBuscar?.()
        }
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 size-[1.1rem] -translate-y-1/2 text-slate-500" aria-hidden />
      <input
        className="entrada w-full rounded-full border-white/10 bg-white/[0.05] pl-10"
        type="search"
        enterKeyHint="search"
        placeholder="Buscar una obra, entidad, CUI o código INFOBRAS"
        aria-label="Buscar obras"
        maxLength={120}
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)}
      />
    </form>
  )
}

function SelectorAmbito({ id, className = '', alCambiar, autoFocus }: { id?: string; className?: string; alCambiar?: () => void; autoFocus?: boolean }) {
  const { departamento, setDepartamento, opciones } = useAmbito()
  return (
    <select
      id={id}
      autoFocus={autoFocus}
      className={`entrada rounded-full border-white/10 bg-white/[0.05] ${className}`}
      value={departamento ?? ''}
      onChange={(e) => {
        setDepartamento(e.target.value || null)
        alCambiar?.()
      }}
      aria-label="Zona del país que se muestra"
    >
      <option value="">Todo el Perú</option>
      {opciones.map((o) => (
        <option key={o.departamento} value={o.departamento}>
          {titulo(o.departamento)}
        </option>
      ))}
    </select>
  )
}

function BarraSuperior({ abrirMenu, inmersivo }: { abrirMenu: () => void; inmersivo: boolean }) {
  const { usuario, logout } = useAuth()
  const { pathname } = useLocation()
  const [panel, setPanel] = useState<{ ruta: string; tipo: 'buscar' | 'ambito' } | null>(null)
  const botonBusqueda = useRef<HTMLButtonElement>(null)
  const botonAmbito = useRef<HTMLButtonElement>(null)
  const activo = panel?.ruta === pathname ? panel.tipo : null
  const alternar = (tipo: 'buscar' | 'ambito') => setPanel(activo === tipo ? null : { ruta: pathname, tipo })
  const cerrarPanel = () => {
    setPanel(null)
    if (activo === 'ambito') botonAmbito.current?.focus()
    else if (activo === 'buscar') botonBusqueda.current?.focus()
  }
  return (
    <header
      role="banner"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && activo) cerrarPanel()
      }}
      style={{ zIndex: 'var(--z-cabecera)' }}
      className={`sticky top-0 border-b border-white/[0.07] bg-fondo/80 backdrop-blur-xl ${inmersivo ? 'xl:border-transparent xl:bg-transparent xl:bg-gradient-to-b xl:from-noche/90 xl:via-noche/50 xl:to-transparent xl:backdrop-blur-none' : ''}`}
    >
      <div className="flex h-16 items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <button className={inmersivo ? 'vidrio grid size-11 place-items-center rounded-xl text-white transition-colors hover:border-senal/60 hover:text-senal' : 'btn-fantasma size-11 p-0 lg:hidden'} onClick={abrirMenu} aria-label="Abrir menú" title="Menú">
          <Menu className="size-5" />
        </button>
        <div className={inmersivo ? '' : 'lg:hidden'}>
          <Marca compacta />
        </div>
        {ESTATICO ? (
          <div className="flex-1" />
        ) : (
          <>
            <div className="hidden max-w-xl flex-1 md:block">
              <Busqueda />
            </div>
            <div className="flex-1 md:hidden" />
            <button
              ref={botonBusqueda}
              className="btn-fantasma size-11 p-0 md:hidden"
              onClick={() => alternar('buscar')}
              aria-label={activo === 'buscar' ? 'Cerrar búsqueda' : 'Abrir búsqueda de obras'}
              aria-expanded={activo === 'buscar'}
            >
              {activo === 'buscar' ? <X className="size-5" /> : <Search className="size-5" />}
            </button>
          </>
        )}
        <div className="hidden flex-1 md:block" />
        <button ref={botonAmbito} type="button" className="btn-fantasma size-11 p-0 sm:hidden" onClick={() => alternar('ambito')} aria-label="Cambiar la zona del país" aria-expanded={activo === 'ambito'}>
          <MapPin className="size-5" aria-hidden />
        </button>
        <label className="hidden items-center gap-2 sm:flex">
          <MapPin className="size-4 text-senal" aria-hidden />
          <span className="sr-only">Zona del país</span>
          <SelectorAmbito className="max-w-48 xl:max-w-60" />
        </label>
        {!ESTATICO && (
          <NavLink to="/suscribirse" className="btn-primario hidden rounded-full lg:inline-flex">
            <Mail className="size-4" aria-hidden />
            Recibir alertas
          </NavLink>
        )}
        {ESTATICO ? null : usuario ? (
          <button onClick={logout} className="btn-fantasma" title={usuario.email}>
            <LogOut className="size-4" aria-hidden />
            <span className="hidden sm:inline">Salir</span>
            <span className="sr-only sm:hidden">Salir</span>
          </button>
        ) : (
          <NavLink to="/ingresar" className="btn-fantasma" aria-label="Ingresar (analistas)">
            <LogIn className="size-4" aria-hidden />
            <span className="hidden sm:inline">Ingresar</span>
          </NavLink>
        )}
      </div>
      {activo === 'buscar' && (
        <div className="border-t border-white/[0.07] px-3 py-3 md:hidden">
          <Busqueda autoFocus alBuscar={() => setPanel(null)} />
        </div>
      )}
      {activo === 'ambito' && (
        <div className="border-t border-white/[0.07] px-3 py-3 sm:hidden">
          <SelectorAmbito autoFocus className="w-full" alCambiar={cerrarPanel} />
        </div>
      )}
    </header>
  )
}

const PORTALES = [
  { l: 'Plataforma Nacional de Datos Abiertos', u: 'https://www.datosabiertos.gob.pe' },
  { l: 'OECE: CONOSCE y cuaderno de obra digital', u: 'https://conosce.osce.gob.pe' },
  { l: 'MEF: datos abiertos (Invierte.pe, SIAF)', u: 'https://datosabiertos.mef.gob.pe' },
  { l: 'Contraloría: INFOBRAS', u: 'https://infobras.contraloria.gob.pe' },
]

function Pie() {
  return (
    <footer className="mt-10 border-t border-white/[0.07] bg-noche/70">
      <div className="cinta h-1 opacity-70" aria-hidden />
      <div className="mx-auto grid max-w-[1600px] grid-cols-1 gap-8 px-4 py-9 text-sm text-slate-600 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <Logo className="size-8" />
            <span className="font-display text-lg font-bold text-tinta">SATO</span>
          </div>
          <p className="mt-3 max-w-prose leading-relaxed">
            Avisa con anticipación qué obras públicas del Perú podrían atrasarse, usando solo datos abiertos del Estado. Son estimaciones para decidir qué revisar primero:
            no acusan a ninguna entidad, funcionario ni contratista.
          </p>
        </div>
        <div>
          <h2 className="etiqueta">Fuentes oficiales</h2>
          <ul className="mt-3 space-y-2">
            {PORTALES.map((p) => (
              <li key={p.u}>
                <a href={p.u} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-marca-700 hover:text-marca-900 hover:underline">
                  {p.l}
                  <ExternalLink className="size-3.5" aria-hidden />
                  <span className="sr-only">(se abre en otra pestaña)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="etiqueta">Transparencia</h2>
          <ul className="mt-3 space-y-2">
            <li>
              <NavLink to="/laboratorio" className="font-medium text-marca-700 hover:underline">
                Qué tan bien acierta el sistema
              </NavLink>
            </li>
            <li>
              <NavLink to="/fuentes" className="font-medium text-marca-700 hover:underline">
                De dónde salen los datos
              </NavLink>
            </li>
            <li>
              <NavLink to="/sistema" className="font-medium text-marca-700 hover:underline">
                Estado de la plataforma
              </NavLink>
            </li>
            <li>
              {ESTATICO ? (
                <a href="https://github.com/OwerLopez/sato_peru_2026" className="font-medium text-marca-700 hover:underline">
                  Código fuente del sistema
                </a>
              ) : (
                <a href="/api/docs" className="font-medium text-marca-700 hover:underline">
                  API pública y su documentación
                </a>
              )}
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/[0.06]">
        <p className="mx-auto max-w-[1600px] px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          Prototipo de investigación académica (tesis de Ingeniería de Sistemas). No es un sitio oficial de ninguna entidad del Estado peruano.
        </p>
      </div>
    </footer>
  )
}

function Pagina({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const [inicial] = useState(pathname)
  useEffect(() => {
    // al cambiar de pantalla, el foco pasa al contenido (lectores de pantalla); no en la carga inicial
    if (pathname !== inicial) document.getElementById('contenido')?.focus({ preventScroll: true })
  }, [pathname, inicial])
  return (
    <LimiteDeError key={pathname}>
      <Suspense fallback={<CargandoPagina />}>{children}</Suspense>
    </LimiteDeError>
  )
}

function Tablero() {
  const [menu, setMenu] = useState(false)
  // En el centro de control el mapa ocupa toda la pantalla: sin barra lateral; el menú se abre como cajón flotante
  const inmersivo = useLocation().pathname === '/panel'
  const soloMovil = inmersivo ? '' : 'lg:hidden'
  const [compacta, setCompacta] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_RAIL) === '1'
    } catch {
      return false
    }
  })
  const alternarRail = () =>
    setCompacta((c) => {
      try {
        localStorage.setItem(CLAVE_RAIL, c ? '0' : '1')
      } catch {
        /* almacenamiento no disponible */
      }
      return !c
    })
  return (
    <div className="app-raiz min-h-screen">
      <a
        href="#contenido"
        style={{ zIndex: 'var(--z-salto)' }}
        className="sr-only rounded-md bg-senal px-4 py-2.5 text-sm font-semibold text-noche shadow-lg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Saltar al contenido principal
      </a>
      <div className="flex">
        <aside
          style={{ zIndex: 'var(--z-lateral)' }}
          className={`sticky top-0 hidden h-screen shrink-0 transition-[width] duration-300 ease-out ${inmersivo ? '' : 'lg:block'} ${compacta ? 'w-[76px]' : 'w-72'}`}
        >
          <Navegacion compacta={compacta} alternar={alternarRail} />
        </aside>
        <Dialog.Root open={menu} onOpenChange={setMenu}>
          <Dialog.Portal>
            <Dialog.Overlay style={{ zIndex: 'var(--z-capa)' }} className={`fixed inset-0 bg-noche/70 backdrop-blur-[2px] ${soloMovil}`} />
            <Dialog.Content style={{ zIndex: 'var(--z-dialogo)' }} className={`fixed inset-y-0 left-0 w-80 max-w-[88vw] animate-deslizar-izq shadow-2xl ${soloMovil}`}>
              <Dialog.Title className="sr-only">Menú</Dialog.Title>
              <Dialog.Description className="sr-only">Navegación principal de SATO</Dialog.Description>
              <Dialog.Close className="absolute top-5 right-3 z-10 grid size-10 place-items-center rounded-md text-slate-600 hover:bg-white/10 hover:text-white" aria-label="Cerrar menú">
                <X className="size-5" />
              </Dialog.Close>
              <Navegacion alNavegar={() => setMenu(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="flex min-w-0 flex-1 flex-col">
          <BarraSuperior abrirMenu={() => setMenu(true)} inmersivo={inmersivo} />
          <main
            id="contenido"
            tabIndex={-1}
            className={`mx-auto min-h-[calc(100vh-4rem)] w-full flex-1 px-4 pt-6 pb-24 outline-none sm:px-6 lg:px-8 lg:pt-7 ${inmersivo ? 'max-w-none xl:px-5 xl:pt-2' : 'max-w-[1600px]'}`}
          >
            <Pagina>
              <Routes>
                <Route path="/panel" element={<Panorama />} />
                <Route path="/buscar" element={<Buscar />} />
                <Route path="/cartera" element={<Cartera />} />
                <Route path="/cartera/:codigo" element={<CarteraDetalle />} />
                <Route path="/obras" element={<Obras />} />
                <Route path="/obras/:id" element={<ObraDetalle />} />
                <Route path="/impacto" element={<Impacto />} />
                <Route path="/comparador" element={<Comparador />} />
                <Route path="/laboratorio" element={<Laboratorio />} />
                <Route path="/modelo" element={<Navigate to="/laboratorio" replace />} />
                <Route path="/alertas" element={<Navigate to="/obras?nivel=ALTO" replace />} />
                <Route path="/asistente" element={<AsistentePagina />} />
                <Route path="/actores" element={<Actores />} />
                <Route path="/actores/:tipo/:clave" element={<ActorDetalle />} />
                <Route path="/evaluar" element={<EvaluarContratacion />} />
                <Route path="/fuentes" element={<Fuentes />} />
                <Route path="/sistema" element={<Sistema />} />
                <Route path="/guia" element={<Guia />} />
                <Route path="/suscribirse" element={<Suscribirse />} />
                <Route
                  path="*"
                  element={
                    <div className="tarjeta">
                      <Vacio
                        titulo="Esta página no existe"
                        texto="La dirección no existe o fue movida."
                        accion={
                          <NavLink to="/panel" className="btn">
                            Ir al centro de control
                          </NavLink>
                        }
                      />
                    </div>
                  }
                />
              </Routes>
            </Pagina>
          </main>
          <Pie />
        </div>
      </div>
    </div>
  )
}

/** Portada pública → ingreso → centro de control. El asistente Amauta flota encima en todas las pantallas. */
export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Suspense fallback={<CargandoPagina />}><Landing /></Suspense>} />
        <Route path="/ingresar" element={<Suspense fallback={<CargandoPagina />}><Ingresar /></Suspense>} />
        <Route path="/login" element={<Navigate to="/ingresar" replace />} />
        <Route path="*" element={<Tablero />} />
      </Routes>
      <Mascota />
    </>
  )
}
