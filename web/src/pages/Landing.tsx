import { useQueries, useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowRight, Camera, LogIn, MapPin } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, fmtMillones, fmtNum, montoPartes, nombreObra, titulo, useCalibracion, type Nivel } from '../api'
import { Ilustracion, type NombreIlustracion } from '../components/Ilustraciones'
import { AmautaSvg } from '../components/Mascota'
import { COLOR_NIVEL } from '../lib/colores'
import { FOTOS, urlFoto, type Foto } from '../lib/fotos'
import { useEsAncho, useModoMapa, usePuntos } from '../lib/mapa'
import { NIVEL_TEXTO } from '../lib/nivel'

const Peru3D = lazy(() => import('../components/Peru3D'))

/*
  Portada pública. Se recorre como un video: el Perú en 3D gira detrás del titular, las cifras cuentan, la comparación
  "al azar contra SATO" se llena cuadro por cuadro, y las obras reales de Arequipa aparecen con su foto.
  Desde aquí se pasa a /ingresar y luego al centro de control (/panel).
*/

interface Resumen {
  cuaderno: { activas: number; alto: number }
  consolidado: { obras: number; monto: number; monto_alto: number }
  distribucion: { ambito: string; evaluadas: number; alto: number }[]
}
interface ItemRadar {
  prediccion_id: number
  nombre: string
  departamento: string
  score: number
  nivel: Nivel
}
interface DetalleCartera {
  obra: { codigo_infobras: string; nombre: string; costo: number | null; estado_ejecucion: string | null; provincia: string; distrito: string }
  riesgos: { score: number; nivel: Nivel }[]
}

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Marca los elementos con [data-revelar] cuando entran en pantalla; si algo falla, todo queda visible. */
function useRevelar() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-revelar]'))
    if (sinMovimiento() || document.hidden || !('IntersectionObserver' in window)) {
      els.forEach((e) => e.classList.add('visto'))
      return
    }
    document.documentElement.classList.add('con-revelado')
    const io = new IntersectionObserver(
      (entradas) =>
        entradas.forEach((x) => {
          if (x.isIntersecting) {
            x.target.classList.add('visto')
            io.unobserve(x.target)
          }
        }),
      { threshold: 0.18 },
    )
    els.forEach((e) => io.observe(e))
    return () => {
      io.disconnect()
      document.documentElement.classList.remove('con-revelado')
    }
  })
}

/** Número que cuenta hasta su valor la primera vez que se ve. */
function Contador({ valor, decimales = 0 }: { valor: number; decimales?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [n, setN] = useState(() => (sinMovimiento() || document.hidden ? valor : 0))
  useEffect(() => {
    if (sinMovimiento() || document.hidden) return
    const el = ref.current
    if (!el) return
    let id = 0
    const io = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting) return
      io.disconnect()
      const t0 = performance.now()
      const paso = (t: number) => {
        const p = Math.min(1, (t - t0) / 1600)
        setN(valor * (1 - Math.pow(1 - p, 3)))
        if (p < 1) id = requestAnimationFrame(paso)
      }
      id = requestAnimationFrame(paso)
    })
    io.observe(el)
    // si la pestaña queda en segundo plano, mostrar el valor final
    const t = window.setTimeout(() => setN(valor), 4000)
    return () => {
      io.disconnect()
      cancelAnimationFrame(id)
      window.clearTimeout(t)
    }
  }, [valor])
  return (
    <span ref={ref} className="num">
      {n.toLocaleString('es-PE', { maximumFractionDigits: decimales, minimumFractionDigits: decimales })}
    </span>
  )
}

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-3" aria-label="SATO, inicio">
      <span className="grid size-10 place-items-center rounded-xl bg-senal text-noche shadow-[0_0_30px_-6px_var(--color-senal)]">
        <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
          <path d="M3 21V10l9-6 9 6v11h-6v-6H9v6H3Z" fill="currentColor" />
          <path d="M10 11h4v2h-4z" fill="#0b1a2a" />
        </svg>
      </span>
      <span className="font-display text-2xl font-bold tracking-wide text-white">SATO</span>
    </Link>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// 1. Portada con el Perú en 3D
// ---------------------------------------------------------------------------------------------------------------------

function Marquesina({ items }: { items: ItemRadar[] }) {
  if (!items.length) return null
  const fila = (oculta: boolean) => (
    <ul className="flex shrink-0 items-center gap-8 pr-8" aria-hidden={oculta || undefined}>
      {items.map((x) => (
        <li key={`${oculta}-${x.prediccion_id}`} className="flex items-center gap-2.5 text-sm whitespace-nowrap">
          <span className="size-2 rounded-full" style={{ background: COLOR_NIVEL[x.nivel] }} aria-hidden />
          <span className="font-semibold text-white">{Math.round(100 * x.score)}%</span>
          <span className="max-w-[26rem] truncate text-slate-700">{nombreObra(x.nombre)}</span>
          <span className="text-slate-500">{titulo(x.departamento)}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="interactivo relative overflow-hidden border-y border-white/10 bg-noche/80 py-2.5 backdrop-blur" aria-label="Obras con mayor riesgo de atraso en este momento">
      <div className="absolute inset-y-0 left-0 z-10 flex items-center gap-2 bg-senal px-3 font-display text-sm font-bold text-noche">
        <span className="pulso relative size-2 rounded-full bg-noche text-noche" aria-hidden /> Ahora
      </div>
      <div className="marquesina flex w-max pl-24">
        {fila(false)}
        {fila(true)}
      </div>
    </div>
  )
}

function Portada({ r, radar }: { r?: Resumen; radar: ItemRadar[] }) {
  const ancho = useEsAncho()
  const puntos = usePuntos(null)
  const monto = montoPartes(r?.consolidado.monto)
  const mapa = (
    <Suspense fallback={<div className="esqueleto h-full w-full" />}>
      <Peru3D
        fondo={ancho}
        paseo
        hueco={() => {
          const w = window.innerWidth
          return { top: 90, bottom: 110, left: Math.min(w * 0.5, 720), right: 40 }
        }}
        puntos={puntos.filter((p) => p.nivel === 'ALTO')}
        departamentos={r?.distribucion ?? []}
        departamento={null}
        alElegirDepartamento={() => undefined}
        alAbrirObra={() => undefined}
      />
    </Suspense>
  )
  return (
    <section className="portada-hero relative flex min-h-[100dvh] flex-col" aria-labelledby="titular">
      <div className="cinta cinta-movil relative z-10 h-1.5" aria-hidden />
      <header className="relative z-10 mx-auto flex w-full max-w-[1500px] items-center justify-between px-5 py-5 sm:px-8">
        <span className="interactivo">
          <Logo />
        </span>
        <nav className="interactivo flex items-center gap-2 text-sm" aria-label="Portada">
          <a href="#como-funciona" className="hidden rounded-full px-4 py-2 font-semibold text-slate-700 hover:text-white md:inline">
            Cómo funciona
          </a>
          <a href="#arequipa" className="hidden rounded-full px-4 py-2 font-semibold text-slate-700 hover:text-white md:inline">
            Obras de Arequipa
          </a>
          <Link to="/ingresar" viewTransition className="btn-primario h-10 rounded-full px-5">
            <LogIn className="size-4" aria-hidden /> Ingresar
          </Link>
        </nav>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-[1500px] flex-1 flex-col justify-center px-5 pb-10 sm:px-8">
        <div className="max-w-[40rem]">
          <p className="entrada-1 inline-flex items-center gap-2 rounded-full border border-senal/40 bg-senal/10 px-3.5 py-1.5 text-sm font-semibold text-senal-claro">
            <span className="pulso relative size-2 rounded-full bg-senal text-senal" aria-hidden />
            Sistema de alerta temprana · obras públicas del Perú
          </p>
          <h1 id="titular" className="mt-5 font-display text-[2.7rem] leading-[1.02] font-bold text-white sm:text-[4.1rem]">
            <span className="entrada-2 block">Sepa qué obra pública</span>
            <span className="entrada-3 block">puede atrasarse,</span>
            <span className="entrada-4 block text-senal">antes de que pase.</span>
          </h1>
          <p className="entrada-5 mt-5 max-w-[34rem] text-lg leading-relaxed text-slate-700">
            SATO lee cada mes los datos oficiales de miles de obras y le muestra cuáles necesitan atención, dónde están y por qué.
          </p>
          <div className="entrada-5 mt-7 flex flex-wrap gap-3">
            <Link to="/ingresar" viewTransition className="btn-primario h-12 rounded-full px-7 text-base">
              Entrar a SATO <ArrowRight className="size-5" aria-hidden />
            </Link>
            <a href="#problema" className="btn h-12 rounded-full px-6 text-base">
              Ver cómo funciona <ArrowDown className="size-4" aria-hidden />
            </a>
          </div>
          <dl className="entrada-6 mt-10 grid max-w-[36rem] grid-cols-3 gap-3">
            {[
              { v: r?.consolidado.obras, l: 'obras vigiladas', c: 'text-white' },
              { v: r?.cuaderno.alto, l: 'podrían atrasarse en 60 días', c: 'text-alto' },
              { v: null, l: monto.unidad || 'soles en juego', c: 'text-senal', m: monto.valor },
            ].map((x) => (
              <div key={x.l} className="vidrio rounded-2xl px-4 py-3.5">
                <dt className="sr-only">{x.l}</dt>
                <dd className={`font-display text-[2rem] leading-none font-bold ${x.c}`}>
                  {x.m ? x.m : x.v === undefined ? '—' : <Contador valor={x.v ?? 0} />}
                </dd>
                <dd className="mt-1.5 text-xs leading-snug text-slate-600">{x.l}</dd>
              </div>
            ))}
          </dl>
        </div>
        {!ancho && <div className="mt-8 h-[58vh] min-h-[340px]">{mapa}</div>}
      </div>
      <div className="relative z-10">
        <Marquesina items={radar} />
      </div>
      {ancho && mapa}
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// 2. El problema: al azar contra SATO
// ---------------------------------------------------------------------------------------------------------------------

function Cuadricula({ de, color, etiqueta }: { de: number; color: string; etiqueta: string }) {
  return (
    <div className="cuadricula grid grid-cols-10 gap-1.5" role="img" aria-label={etiqueta}>
      {Array.from({ length: 100 }, (_, i) => (
        <span
          key={i}
          className="aspect-square rounded-[4px] transition-[background-color,transform] duration-500"
          style={{ background: i < de ? color : 'rgba(255,255,255,0.07)', transitionDelay: `${i * 12}ms` }}
        />
      ))}
    </div>
  )
}

function Problema() {
  const c = useCalibracion()
  const base = c.data?.alerta_60d.tasa_base
  const alto = c.data?.alerta_60d.niveles.find((n) => n.nivel === 'ALTO')?.tasa_observada
  if (base === undefined || alto === undefined) return null
  const nBase = Math.round(100 * base)
  const nAlto = Math.round(100 * alto)
  return (
    <section id="problema" className="seccion-portada" aria-labelledby="t-problema">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div data-revelar className="revelar max-w-3xl">
          <h2 id="t-problema" className="font-display text-[2.2rem] leading-tight font-bold text-white sm:text-5xl">
            Revisar al azar casi nunca encuentra el problema a tiempo.
          </h2>
          <p className="mt-4 text-lg text-slate-700">Cada cuadro es una obra. En rojo, las que se atrasaron en los 60 días siguientes.</p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <figure data-revelar className="revelar tarjeta p-6 sm:p-8">
            <figcaption className="mb-5 flex items-end justify-between gap-4">
              <span>
                <span className="block text-sm font-semibold text-slate-600">Si se revisan obras al azar</span>
                <span className="font-display text-5xl font-bold text-white">
                  {nBase} <span className="text-2xl text-slate-600">de 100</span>
                </span>
              </span>
              <Ilustracion nombre="buscar" className="h-20 w-24 shrink-0" />
            </figcaption>
            <Cuadricula de={nBase} color={COLOR_NIVEL.ALTO} etiqueta={`${nBase} de cada 100 obras al azar se atrasaron`} />
          </figure>
          <figure data-revelar className="revelar tarjeta border-senal/40 p-6 shadow-[0_0_60px_-20px_var(--color-senal)] sm:p-8">
            <figcaption className="mb-5 flex items-end justify-between gap-4">
              <span>
                <span className="block text-sm font-semibold text-senal">Si se revisan primero las que marca SATO</span>
                <span className="font-display text-5xl font-bold text-white">
                  {nAlto} <span className="text-2xl text-slate-600">de 100</span>
                </span>
              </span>
              <Ilustracion nombre="alertas" className="h-20 w-24 shrink-0" />
            </figcaption>
            <Cuadricula de={nAlto} color={COLOR_NIVEL.ALTO} etiqueta={`${nAlto} de cada 100 obras en riesgo alto se atrasaron`} />
          </figure>
        </div>
        <p data-revelar className="revelar mt-8 text-center font-display text-2xl font-semibold text-white sm:text-3xl">
          <span className="text-senal">{(alto / base).toLocaleString('es-PE', { maximumFractionDigits: 1 })} veces</span> más atrasos encontrados con el mismo esfuerzo.
        </p>
        <p className="mt-2 text-center text-sm text-slate-500">Comprobado con meses pasados, comparando lo que SATO estimó con lo que luego pasó.</p>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// 3. Cómo funciona
// ---------------------------------------------------------------------------------------------------------------------

const PASOS: { i: NombreIlustracion; t: string; x: string }[] = [
  { i: 'datos', t: 'Reúne los datos públicos', x: 'Cuaderno de obra digital, INFOBRAS de la Contraloría y contrataciones del SEACE.' },
  { i: 'acierto', t: 'Compara con miles de obras', x: 'Un modelo aprende de obras pasadas qué señales anticipan un atraso.' },
  { i: 'alertas', t: 'Le avisa qué revisar', x: 'Cada obra recibe un nivel de riesgo, con las razones a la vista.' },
]

function ComoFunciona() {
  return (
    <section id="como-funciona" className="seccion-portada" aria-labelledby="t-como">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <h2 id="t-como" data-revelar className="revelar font-display text-[2.2rem] leading-tight font-bold text-white sm:text-5xl">
          Tres pasos, cada mes.
        </h2>
        <ol className="relative mt-12 grid gap-6 md:grid-cols-3">
          <svg className="pointer-events-none absolute top-[4.5rem] right-[16%] left-[16%] hidden h-4 md:block" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden>
            <path d="M0 2H100" stroke="var(--color-senal)" strokeWidth="0.6" strokeDasharray="2 2" className="flujo-linea" vectorEffect="non-scaling-stroke" />
          </svg>
          {PASOS.map((p, k) => (
            <li key={p.t} data-revelar className="revelar tarjeta relative p-6 text-center" style={{ transitionDelay: `${k * 140}ms` }}>
              <span className="absolute top-4 left-4 grid size-8 place-items-center rounded-full bg-senal font-display font-bold text-noche">{k + 1}</span>
              <Ilustracion nombre={p.i} className="mx-auto h-28 w-36" />
              <h3 className="mt-3 font-display text-2xl font-semibold text-white">{p.t}</h3>
              <p className="mt-2 text-slate-700">{p.x}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// 4. Obras reales de Arequipa
// ---------------------------------------------------------------------------------------------------------------------

function TarjetaFoto({ f, d }: { f: Foto; d?: DetalleCartera }) {
  const riesgo = d?.riesgos.at(-1)
  const codigo = f.obras[0]
  const cuerpo = (
    <>
      <img src={urlFoto(f)} alt={`${f.titulo}, ${f.lugar}`} loading="lazy" decoding="async" style={{ objectPosition: f.encuadre }} className="ken-burns absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-noche via-noche/40 to-transparent" aria-hidden />
      {riesgo && (
        <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-noche/85 px-3 py-1 text-sm font-semibold text-white backdrop-blur">
          <span className="size-2.5 rounded-full" style={{ background: COLOR_NIVEL[riesgo.nivel] }} aria-hidden />
          Riesgo {NIVEL_TEXTO[riesgo.nivel].toLowerCase()}
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 p-5">
        <p className="flex items-center gap-1.5 text-sm text-senal-claro">
          <MapPin className="size-4" aria-hidden /> {f.lugar}
        </p>
        <h3 className="mt-1 font-display text-2xl leading-tight font-semibold text-white">{f.titulo}</h3>
        {d && (
          <p className="mt-1 line-clamp-1 text-sm text-slate-700">
            {d.obra.costo ? fmtMillones(d.obra.costo) : 'Monto no informado'}
            {d.obra.estado_ejecucion ? ` · ${d.obra.estado_ejecucion}` : ''}
          </p>
        )}
        {f.muestra === 'lugar' && <p className="mt-1 text-xs text-slate-500">La foto muestra el lugar donde se ejecuta la obra.</p>}
      </div>
    </>
  )
  return (
    <figure className="w-[82vw] max-w-[25rem] shrink-0 snap-start sm:w-[24rem]">
      {codigo ? (
        <Link to={`/cartera/${codigo}`} viewTransition className="tarjeta-foto group relative block aspect-[4/5] overflow-hidden rounded-3xl border border-white/10" aria-label={`${f.titulo}: ver la ficha de la obra`}>
          {cuerpo}
          <span className="absolute right-4 bottom-4 grid size-10 place-items-center rounded-full bg-senal text-noche opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden>
            <ArrowRight className="size-5" />
          </span>
        </Link>
      ) : (
        <div className="relative aspect-[4/5] overflow-hidden rounded-3xl border border-white/10">{cuerpo}</div>
      )}
      <figcaption className="mt-2 flex items-center gap-1.5 px-1 text-xs text-slate-500">
        <Camera className="size-3.5 shrink-0" aria-hidden />
        <a href={f.origen} target="_blank" rel="noreferrer" className="truncate hover:text-slate-700 hover:underline">
          {f.autor} · {f.licencia} · Wikimedia Commons
        </a>
      </figcaption>
    </figure>
  )
}

function Arequipa() {
  const fotos = FOTOS.filter((f) => f.obras.length && f.archivo !== 'chilina')
  const detalles = useQueries({
    queries: fotos.map((f) => ({ queryKey: ['cartera', f.obras[0]], queryFn: () => api<DetalleCartera>(`/cartera/${f.obras[0]}`), retry: false })),
  })
  const carril = useRef<HTMLDivElement>(null)
  const mover = (dir: 1 | -1) => carril.current?.scrollBy({ left: dir * 420, behavior: sinMovimiento() ? 'instant' : 'smooth' })
  return (
    <section id="arequipa" className="seccion-portada overflow-hidden" aria-labelledby="t-arequipa">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div data-revelar className="revelar max-w-2xl">
            <h2 id="t-arequipa" className="font-display text-[2.2rem] leading-tight font-bold text-white sm:text-5xl">
              Obras reales de Arequipa.
            </h2>
            <p className="mt-3 text-lg text-slate-700">Toque una foto para ver su ficha, su riesgo y sus razones.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => mover(-1)} className="btn size-11 rounded-full p-0" aria-label="Ver fotos anteriores">
              <ArrowRight className="size-5 rotate-180" aria-hidden />
            </button>
            <button type="button" onClick={() => mover(1)} className="btn size-11 rounded-full p-0" aria-label="Ver más fotos">
              <ArrowRight className="size-5" aria-hidden />
            </button>
          </div>
        </div>
      </div>
      <div ref={carril} className="carril mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 sm:px-[max(2rem,calc((100vw_-_1200px)/2_+_2rem))] scroll-px-5 sm:scroll-px-[max(2rem,calc((100vw_-_1200px)/2_+_2rem))]" tabIndex={0} aria-label="Galería de obras de Arequipa">
        {fotos.map((f, i) => (
          <TarjetaFoto key={f.archivo} f={f} d={detalles[i].data} />
        ))}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// 5. Para quién y 6. Amauta
// ---------------------------------------------------------------------------------------------------------------------

const PERSONAS: { i: NombreIlustracion; t: string; x: string; a: string }[] = [
  { i: 'buscar', t: 'Vecinos y vecinas', x: 'Busque la obra de su barrio y vea si va bien.', a: '/buscar' },
  { i: 'datos', t: 'Periodistas', x: 'Encuentre dónde se concentran los riesgos.', a: '/cartera' },
  { i: 'alertas', t: 'Control y supervisión', x: 'Decida qué obras visitar primero.', a: '/obras?nivel=ALTO' },
  { i: 'contrato', t: 'Quien contrata', x: 'Revise el historial antes de firmar.', a: '/evaluar' },
]

function ParaQuien() {
  return (
    <section className="seccion-portada" aria-labelledby="t-quien">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <h2 id="t-quien" data-revelar className="revelar font-display text-[2.2rem] leading-tight font-bold text-white sm:text-5xl">
          Hecho para quien vigila lo público.
        </h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PERSONAS.map((p) => (
            <Link key={p.t} to={p.a} viewTransition data-revelar className="revelar tarjeta-explorar tarjeta group block p-5">
              <Ilustracion nombre={p.i} className="h-24 w-32" />
              <h3 className="mt-3 flex items-center gap-2 font-display text-xl font-semibold text-white">
                {p.t} <ArrowRight className="size-4 text-senal transition-transform group-hover:translate-x-1" aria-hidden />
              </h3>
              <p className="mt-1 text-slate-700">{p.x}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

const PREGUNTAS = ['¿Qué pasa si una obra se paraliza?', '¿Quién debe aprobar una ampliación de plazo?', '¿Qué es una adenda y cuándo se permite?']

function Amauta() {
  return (
    <section className="seccion-portada" aria-labelledby="t-amauta">
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 sm:px-8 md:grid-cols-[1fr_1.2fr]">
        <div data-revelar className="revelar flex justify-center">
          <div className="relative">
            <div className="absolute inset-0 rounded-full bg-senal/20 blur-3xl" aria-hidden />
            <AmautaSvg className="relative size-56 sm:size-72" />
          </div>
        </div>
        <div data-revelar className="revelar">
          <h2 id="t-amauta" className="font-display text-[2.2rem] leading-tight font-bold text-white sm:text-5xl">
            Amauta le explica la ley de contrataciones.
          </h2>
          <p className="mt-3 text-lg text-slate-700">Pregunte con sus palabras. Cada respuesta cita el artículo de donde sale.</p>
          <ul className="mt-6 space-y-3">
            {PREGUNTAS.map((q, i) => (
              <li key={q} className="burbuja vidrio w-fit max-w-full rounded-2xl rounded-bl-sm px-4 py-3 text-white" style={{ animationDelay: `${i * 0.4}s` }}>
                {q}
              </li>
            ))}
          </ul>
          <Link to="/asistente" viewTransition className="btn-primario mt-7 h-12 rounded-full px-6">
            Preguntar a Amauta <ArrowRight className="size-5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  )
}

function Cierre({ r }: { r?: Resumen }) {
  return (
    <section className="seccion-portada pb-10" aria-labelledby="t-cierre">
      <div data-revelar className="revelar cartel mx-auto max-w-[1100px] rounded-[2rem] px-6 py-14 text-center sm:px-12">
        <div className="cinta absolute inset-x-0 top-0 h-2" aria-hidden />
        <h2 id="t-cierre" className="font-display text-[2.2rem] leading-tight font-bold text-white sm:text-5xl">
          {r ? `${fmtNum(r.cuaderno.alto)} obras esperan una revisión.` : 'Las obras esperan una revisión.'}
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-lg text-slate-700">Entre, elija su región y vea qué está pasando.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/ingresar" viewTransition className="btn-primario h-12 rounded-full px-7 text-base">
            Entrar a SATO <ArrowRight className="size-5" aria-hidden />
          </Link>
          <Link to="/panel" viewTransition className="btn h-12 rounded-full px-6 text-base">
            Ver el mapa sin cuenta
          </Link>
        </div>
      </div>
      <footer className="mx-auto mt-14 flex max-w-[1200px] flex-col gap-2 px-5 text-sm text-slate-500 sm:flex-row sm:justify-between sm:px-8">
        <p>Prototipo de investigación académica. No es un sitio oficial del Estado peruano.</p>
        <p>
          Datos: Contraloría (INFOBRAS), OSCE (SEACE) y cuaderno de obra digital. Fotos: Wikimedia Commons.
        </p>
      </footer>
    </section>
  )
}

function Bloque({ children }: { children: ReactNode }) {
  // las secciones bajo la portada tapan el mapa con un fondo propio
  return <div className="relative z-10 bg-gradient-to-b from-transparent via-fondo to-fondo pt-24">{children}</div>
}

export default function Landing() {
  const ancho = useEsAncho()
  useModoMapa(ancho)
  useRevelar()
  useEffect(() => {
    document.title = 'SATO · Alerta temprana de obras públicas del Perú'
  }, [])
  const r = useQuery({ queryKey: ['resumen', null], queryFn: () => api<Resumen>('/resumen') })
  const radar = useQuery({ queryKey: ['radar-portada'], queryFn: () => api<{ items: ItemRadar[] }>('/radar/cuaderno?nivel=ALTO&limite=14') })
  return (
    <main id="contenido" className="portada min-h-screen">
      <Portada r={r.data} radar={radar.data?.items ?? []} />
      <Bloque>
        <Problema />
        <ComoFunciona />
        <Arequipa />
        <ParaQuien />
        <Amauta />
        <Cierre r={r.data} />
      </Bloque>
    </main>
  )
}
