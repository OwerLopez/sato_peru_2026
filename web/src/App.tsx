import { useQuery } from '@tanstack/react-query'
import { Activity, BarChart3, BookOpen, BookOpenCheck, Building2, ChevronDown, Database, ExternalLink, FileText, HardHat, Handshake, LayoutDashboard, LogIn, LogOut, Mail, MapPin, Menu, Search, ShieldCheck, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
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
const Login = lazy(() => import('./pages/Login'))
const ObraDetalle = lazy(() => import('./pages/ObraDetalle'))
const Obras = lazy(() => import('./pages/Obras'))
const Panorama = lazy(() => import('./pages/Panorama'))
const Sistema = lazy(() => import('./pages/Sistema'))
const Suscribirse = lazy(() => import('./pages/Suscribirse'))

// Organizada por tarea: vigilar las obras, conocer a los actores y consultar la norma. El análisis técnico y la
// transparencia quedan en un grupo plegable.
const NAV = [
  {
    grupo: 'Supervisar obras',
    items: [
      { to: '/', label: 'Panorama', icono: LayoutDashboard, end: true },
      { to: '/obras', label: 'Alertas del cuaderno', icono: FileText },
      { to: '/cartera', label: 'Cartera nacional', icono: Building2 },
    ],
  },
  {
    grupo: 'Conocer a los actores',
    items: [
      { to: '/actores', label: 'Entidades y contratistas', icono: HardHat },
      { to: '/evaluar', label: 'Evaluar una contratación', icono: Handshake },
    ],
  },
  {
    grupo: 'Consultar la norma',
    items: [{ to: '/asistente', label: 'Asistente normativo', icono: BookOpenCheck }],
  },
  {
    grupo: 'Análisis y transparencia',
    plegable: true,
    items: [
      { to: '/comparador', label: 'Comparador de obras', icono: BarChart3 },
      { to: '/laboratorio', label: 'Validación del modelo', icono: ShieldCheck },
      { to: '/fuentes', label: 'Datos y fuentes', icono: Database },
      { to: '/sistema', label: 'Estado y monitoreo', icono: Activity },
      { to: '/guia', label: 'Guía y glosario', icono: BookOpen },
    ],
  },
]

type ItemNav = (typeof NAV)[number]['items'][number] & { end?: boolean }

function EnlaceNav({ n, alNavegar }: { n: ItemNav; alNavegar?: () => void }) {
  return (
    <NavLink
      to={n.to}
      end={n.end}
      onClick={alNavegar}
      className={({ isActive }) =>
        `relative flex items-center gap-3 rounded-md px-3 py-2.5 text-[0.95rem] font-semibold transition-colors duration-150 ${
          isActive
            ? 'bg-white/10 text-white before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-r before:bg-senal'
            : 'text-marca-100 hover:bg-white/5 hover:text-white'
        }`
      }
    >
      <n.icono className="size-[1.15rem] shrink-0" aria-hidden />
      {n.label}
    </NavLink>
  )
}

const ESTADO_TEXTO = { OPERATIVO: 'Operativo', CON_AVISOS: 'Operativo con avisos', DEGRADADO: 'Degradado' } as const
const ESTADO_PUNTO = { OPERATIVO: 'bg-bajo', CON_AVISOS: 'bg-amber-500', DEGRADADO: 'bg-alto' } as const

function Logo({ className = 'size-9' }: { className?: string }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className={className} />
}

function Marca({ compacta, oscura }: { compacta?: boolean; oscura?: boolean }) {
  return (
    <NavLink to="/" className="flex items-center gap-3 rounded-lg">
      <Logo className={compacta ? 'size-8' : 'size-10'} />
      <span className="leading-tight">
        <span className={`block font-display text-xl font-bold ${oscura ? 'text-white' : 'text-tinta'}`}>SATO</span>
        {!compacta && <span className={`block text-xs font-medium ${oscura ? 'text-marca-200' : 'text-slate-600'}`}>Alerta temprana de obras públicas</span>}
      </span>
    </NavLink>
  )
}

function Navegacion({ alNavegar }: { alNavegar?: () => void }) {
  const { departamento } = useAmbito()
  const r = useQuery({
    queryKey: ['resumen', departamento],
    queryFn: () => api<{ fecha_corte_cuaderno: string; fecha_corte_cartera: string | null }>(`/resumen${qs({ departamento })}`),
  })
  const estado = useEstado()
  return (
    <div className="flex h-full flex-col bg-tinta text-white">
      <div className="border-b border-tinta-linea px-5 pt-5 pb-4">
        <Marca oscura />
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Navegación principal">
        {NAV.map((g) =>
          'plegable' in g ? (
            <GrupoPlegable key={g.grupo} titulo={g.grupo} items={g.items} alNavegar={alNavegar} />
          ) : (
            <div key={g.grupo}>
              <div className="px-3 pb-1.5 text-xs font-semibold text-marca-300">{g.grupo}</div>
              <ul className="space-y-0.5">
                {g.items.map((n) => (
                  <li key={n.to}>
                    <EnlaceNav n={n} alNavegar={alNavegar} />
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </nav>
      <div className="m-3 rounded-md border border-tinta-linea bg-tinta-claro p-3.5 text-sm">
        <div className="font-semibold text-white">Datos al corte</div>
        <dl className="mt-1 space-y-0.5 text-marca-200">
          <div className="flex justify-between gap-2">
            <dt>Cuaderno digital</dt>
            <dd className="num font-medium text-white">{r.data ? fmtFecha(r.data.fecha_corte_cuaderno) : '…'}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Cartera INFOBRAS</dt>
            <dd className="num font-medium text-white">{r.data ? fmtFecha(r.data.fecha_corte_cartera) : '…'}</dd>
          </div>
        </dl>
        {estado.data && (
          <NavLink to="/sistema" onClick={alNavegar} className="mt-2.5 flex items-center gap-2 border-t border-tinta-linea pt-2.5 font-semibold text-marca-100 hover:text-white hover:underline">
            <span className={`size-2.5 rounded-full ${ESTADO_PUNTO[estado.data.estado]}`} aria-hidden />
            Sistema: {ESTADO_TEXTO[estado.data.estado].toLowerCase()}
          </NavLink>
        )}
      </div>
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
        className="flex w-full items-center justify-between rounded-md px-3 pb-1.5 text-left text-xs font-semibold text-marca-300 hover:text-white"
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
        className="entrada w-full pl-10"
        type="search"
        enterKeyHint="search"
        placeholder="Buscar obra, entidad, CUI o código INFOBRAS"
        aria-label="Buscar obras"
        maxLength={120}
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => setQ(e.target.value)}
      />
    </form>
  )
}

function BarraSuperior({ abrirMenu }: { abrirMenu: () => void }) {
  const { usuario, logout } = useAuth()
  const { departamento, setDepartamento, opciones } = useAmbito()
  const { pathname } = useLocation()
  // el buscador del teléfono queda abierto solo en la pantalla donde se abrió
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null)
  const buscando = abiertoEn === pathname
  return (
    <header role="banner" style={{ zIndex: 'var(--z-cabecera)' }} className="sticky top-0 border-b border-linea bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="flex h-16 items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <button className="btn-fantasma size-10 p-0 lg:hidden" onClick={abrirMenu} aria-label="Abrir menú">
          <Menu className="size-5" />
        </button>
        <div className="lg:hidden">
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
            <button className="btn-fantasma size-10 p-0 md:hidden" onClick={() => setAbiertoEn(buscando ? null : pathname)} aria-label={buscando ? 'Cerrar búsqueda' : 'Buscar'} aria-expanded={buscando}>
              {buscando ? <X className="size-5" /> : <Search className="size-5" />}
            </button>
          </>
        )}
        <label className="hidden items-center gap-2 sm:flex">
          <MapPin className="size-4 text-slate-500" aria-hidden />
          <span className="sr-only">Ámbito geográfico</span>
          <select className="entrada max-w-44 xl:max-w-56" value={departamento ?? ''} onChange={(e) => setDepartamento(e.target.value || null)} aria-label="Ámbito geográfico">
            <option value="">Todo el Perú</option>
            {opciones.map((o) => (
              <option key={o.departamento} value={o.departamento}>
                {titulo(o.departamento)}
              </option>
            ))}
          </select>
        </label>
        {!ESTATICO && (
        <NavLink to="/suscribirse" className="btn-primario hidden lg:inline-flex">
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
          <NavLink to="/login" className="btn-fantasma" aria-label="Ingresar (analistas)">
            <LogIn className="size-4" aria-hidden />
            <span className="hidden sm:inline">Ingresar</span>
          </NavLink>
        )}
      </div>
      {buscando && (
        <div className="space-y-2 border-t border-slate-100 px-3 py-3 md:hidden">
          <Busqueda autoFocus alBuscar={() => setAbiertoEn(null)} />
          <select className="entrada w-full sm:hidden" value={departamento ?? ''} onChange={(e) => setDepartamento(e.target.value || null)} aria-label="Ámbito geográfico (teléfono)">
            <option value="">Todo el Perú</option>
            {opciones.map((o) => (
              <option key={o.departamento} value={o.departamento}>
                {titulo(o.departamento)}
              </option>
            ))}
          </select>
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
    <footer className="mt-10 border-t border-linea bg-white">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-8 px-4 py-8 text-sm text-slate-600 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <Logo className="size-8" />
            <span className="font-display text-lg font-bold text-tinta">SATO</span>
          </div>
          <p className="mt-3 leading-relaxed">
            Sistema de alerta temprana de atraso en obras públicas construido solo con datos abiertos oficiales. Las estimaciones son probabilísticas: sirven para priorizar la supervisión y no
            determinan responsabilidades de ninguna entidad, funcionario o contratista.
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
          <h2 className="etiqueta">Transparencia del sistema</h2>
          <ul className="mt-3 space-y-2">
            <li>
              <NavLink to="/laboratorio" className="font-medium text-marca-700 hover:underline">
                Cómo se validó el modelo
              </NavLink>
            </li>
            <li>
              <NavLink to="/fuentes" className="font-medium text-marca-700 hover:underline">
                Archivos fuente y auditoría de calidad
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
      <div className="border-t border-slate-100">
        <p className="mx-auto max-w-[1440px] px-4 py-4 text-xs text-slate-600 sm:px-6 lg:px-8">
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
      {/* sin animación de entrada: el contenido aparece en cuanto llega, nunca se muestra atenuado */}
      <Suspense fallback={<CargandoPagina />}>{children}</Suspense>
    </LimiteDeError>
  )
}

export default function App() {
  const [menu, setMenu] = useState(false)
  return (
    <div className="min-h-screen">
      <a
        href="#contenido"
        style={{ zIndex: 'var(--z-salto)' }}
        className="sr-only rounded-md bg-white px-4 py-2.5 text-sm font-semibold text-marca-800 shadow-lg ring-2 ring-marca-600 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Saltar al contenido principal
      </a>
      <div className="no-imprimir border-b-2 border-senal bg-marca-950 text-marca-100">
        <p className="mx-auto flex max-w-[1600px] items-center gap-2 px-4 py-1.5 text-xs sm:px-6">
          <span className="font-semibold text-white">Prototipo de investigación</span>
          <span aria-hidden>·</span>
          {ESTATICO ? (
            <>
              <span className="hidden truncate sm:inline">Copia pública de solo lectura con los resultados reales del modelo; no es un sitio oficial de ninguna entidad pública.</span>
              <span className="truncate sm:hidden">Copia pública de solo lectura.</span>
            </>
          ) : (
            <>
              <span className="hidden truncate sm:inline">Construido con datos abiertos del Estado peruano; no es un sitio oficial de ninguna entidad pública.</span>
              <span className="truncate sm:hidden">No es un sitio oficial del Estado.</span>
            </>
          )}
        </p>
      </div>
      <div className="flex">
        <aside style={{ zIndex: 'var(--z-lateral)' }} className="sticky top-0 hidden h-screen w-72 shrink-0 bg-tinta lg:block">
          <Navegacion />
        </aside>
        <Dialog.Root open={menu} onOpenChange={setMenu}>
          <Dialog.Portal>
            <Dialog.Overlay style={{ zIndex: 'var(--z-capa)' }} className="fixed inset-0 bg-tinta/40 lg:hidden" />
            <Dialog.Content style={{ zIndex: 'var(--z-dialogo)' }} className="fixed inset-y-0 left-0 w-80 max-w-[88vw] animate-deslizar bg-tinta shadow-2xl lg:hidden">
              <Dialog.Title className="sr-only">Menú</Dialog.Title>
              <Dialog.Description className="sr-only">Navegación principal de SATO</Dialog.Description>
              <Dialog.Close className="absolute top-4 right-3 grid size-10 place-items-center rounded-md text-marca-100 hover:bg-white/10" aria-label="Cerrar menú">
                <X className="size-5" />
              </Dialog.Close>
              <Navegacion alNavegar={() => setMenu(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <div className="flex min-w-0 flex-1 flex-col">
          <BarraSuperior abrirMenu={() => setMenu(true)} />
          <main id="contenido" tabIndex={-1} className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-[1440px] flex-1 px-4 pt-6 pb-24 outline-none sm:px-6 lg:px-8 lg:pt-8">
            <Pagina>
              <Routes>
                <Route path="/" element={<Panorama />} />
                <Route path="/buscar" element={<Buscar />} />
                <Route path="/cartera" element={<Cartera />} />
                <Route path="/cartera/:codigo" element={<CarteraDetalle />} />
                <Route path="/obras" element={<Obras />} />
                <Route path="/obras/:id" element={<ObraDetalle />} />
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
                <Route path="/login" element={<Login />} />
                <Route
                  path="*"
                  element={
                    <div className="tarjeta">
                      <Vacio
                        titulo="Página no encontrada"
                        texto="La dirección no existe o fue movida."
                        accion={
                          <NavLink to="/" className="btn">
                            Ir al panorama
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
      <Mascota />
    </div>
  )
}
