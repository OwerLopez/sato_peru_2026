import { useQuery } from '@tanstack/react-query'
import { Simulador } from '../components/Simulador'
import { Check, Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, ESTADO_OP, fmtFecha, fmtNum, fmtPct, nombreObra, qs, titulo, type Nivel } from '../api'
import { Cargando, EncabezadoPagina, ErrorMsg, NivelBadge, Seccion, Vacio } from '../components/ui'
import { ClasificacionBadge, ReglaTasa } from '../components/Actor'
import { TIPO_TEXTO, type PerfilActor, type TipoActor } from '../lib/actores'

interface Evaluacion {
  entidad: PerfilActor
  contratista: PerfilActor
  obras_en_comun: { codigo_infobras: string; nombre: string; departamento: string; estado_operativo: string; fecha_inicio: string; sobreplazo: number | null; retraso_significativo: number | null; nivel: Nivel | null; score: number | null }[]
  historial_comun: { obras: number; con_resultado: number; retrasos: number }
}

function Selector({ tipo, valor, onChange }: { tipo: TipoActor; valor: string | null; onChange: (clave: string | null) => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const cambiar = useRef<HTMLButtonElement>(null)
  const moverFoco = useRef(false)
  const [q, setQ] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(-1)
  const termino = q.trim()
  const listo = termino.length >= 3 && busqueda === termino

  useEffect(() => {
    const espera = window.setTimeout(() => setBusqueda(termino), 220)
    return () => window.clearTimeout(espera)
  }, [termino])
  useEffect(() => {
    if (!moverFoco.current) return
    moverFoco.current = false
    if (valor) cambiar.current?.focus()
    else input.current?.focus()
  }, [valor])

  const sel = useQuery({
    queryKey: ['actor-min', tipo, valor],
    queryFn: ({ signal }) => api<{ perfil: PerfilActor }>(`/actores/${tipo}/${encodeURIComponent(valor!)}`, { signal }),
    enabled: !!valor,
  })
  const r = useQuery({
    queryKey: ['actores-sugerir', tipo, busqueda],
    queryFn: ({ signal }) => api<{ items: PerfilActor[] }>(`/actores${qs({ tipo, q: busqueda, min_resultados: 0, tamanio: 8 })}`, { signal }),
    enabled: !valor && abierto && listo,
  })
  const items = listo ? r.data?.items ?? [] : []
  const expandido = abierto && items.length > 0
  const elegir = (clave: string | null) => {
    moverFoco.current = true
    setAbierto(false)
    setActivo(-1)
    setQ('')
    onChange(clave)
  }
  const ayuda = tipo === 'entidad' ? 'Nombre o código de entidad' : 'Razón social o RUC'

  if (valor) {
    return (
      <div className="flex min-w-0 items-start justify-between gap-3 rounded-lg border border-linea bg-marca-50/60 p-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-tinta">
            {sel.data && <Check className="size-4" aria-hidden />}
            {TIPO_TEXTO[tipo].singular}
          </div>
          <p className="mt-1 line-clamp-2 font-semibold text-tinta" role="status">{sel.data?.perfil.nombre ?? (sel.isError ? 'Perfil no disponible' : 'Cargando perfil…')}</p>
          <p className="text-sm text-slate-600">{TIPO_TEXTO[tipo].clave} {valor}</p>
        </div>
        <button ref={cambiar} type="button" className="btn-fantasma min-h-11 shrink-0" onClick={() => elegir(null)} aria-label={tipo === 'entidad' ? 'Cambiar entidad' : 'Cambiar contratista'}>
          <X className="size-4" aria-hidden /> Cambiar
        </button>
      </div>
    )
  }
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700">{TIPO_TEXTO[tipo].singular}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={expandido}
          aria-controls={expandido ? `${id}-lista` : undefined}
          aria-autocomplete="list"
          aria-describedby={`${id}-ayuda`}
          aria-activedescendant={expandido && items[activo] ? `${id}-${activo}` : undefined}
          className="entrada min-h-11 w-full pl-9"
          placeholder={ayuda}
          value={q}
          maxLength={120}
          onFocus={() => setAbierto(true)}
          onChange={(e) => { setQ(e.target.value); setAbierto(true); setActivo(-1) }}
          onBlur={() => setAbierto(false)}
          onKeyDown={(e) => {
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
              e.preventDefault()
              setAbierto(true)
              const ultimo = items.length - 1
              const nuevo = e.key === 'ArrowDown'
                ? (expandido ? Math.min(activo + 1, ultimo) : 0)
                : (!expandido || activo < 0 ? ultimo : Math.max(activo - 1, 0))
              setActivo(nuevo)
              requestAnimationFrame(() => document.getElementById(`${id}-${nuevo}`)?.scrollIntoView({ block: 'nearest' }))
            } else if (e.key === 'Enter' && expandido && items[activo]) {
              e.preventDefault()
              elegir(items[activo].clave)
            } else if (e.key === 'Escape') {
              setAbierto(false)
              setActivo(-1)
            }
          }}
        />
        {expandido && (
          <ul id={`${id}-lista`} role="listbox" aria-label={ayuda} className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-linea bg-panel py-1 shadow-lg">
            {items.map((a, i) => (
              <li key={a.clave} id={`${id}-${i}`} role="option" aria-selected={i === activo}
                onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(a.clave)}
                className={`min-h-11 cursor-pointer px-3 py-2.5 ${i === activo ? 'bg-marca-100' : 'hover:bg-marca-50'}`}>
                <div className="font-semibold text-slate-900">{a.nombre}</div>
                <div className="text-xs text-slate-600">{TIPO_TEXTO[tipo].clave} {a.clave} · {fmtNum(a.obras)} obras{a.departamento ? ` · ${titulo(a.departamento)}` : ''}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p id={`${id}-ayuda`} role="status" className="mt-1.5 text-sm text-slate-600">
        {termino.length < 3 ? 'Escriba al menos 3 caracteres.'
          : !listo || (abierto && r.isFetching) ? 'Buscando perfiles…'
          : r.isError ? 'La búsqueda falló. Vuelva a intentar.'
          : !r.data ? ''
          : items.length ? `${items.length} ${items.length === 1 ? 'opción disponible' : 'opciones disponibles'}.`
          : 'Sin resultados. Pruebe con otro nombre o identificador.'}
      </p>
      {listo && r.isError && <button type="button" className="btn-fantasma mt-1" onClick={() => { input.current?.focus(); setAbierto(true); void r.refetch() }}>Reintentar búsqueda</button>}
    </div>
  )
}

function Tarjeta({ p }: { p: PerfilActor }) {
  return (
    <div className="rounded-md border border-linea p-4">
      <div className="text-xs font-semibold text-slate-600">{TIPO_TEXTO[p.tipo].singular}</div>
      <Link to={`/actores/${p.tipo}/${p.clave}`} className="mt-0.5 line-clamp-2 font-display text-lg leading-snug font-semibold text-tinta hover:underline">
        {p.nombre}
      </Link>
      <div className="mt-2">
        <ClasificacionBadge c={p.clasificacion} />
      </div>
      <p className="mt-3 text-sm text-slate-700">
        {p.tasa === null ? (
          'Sin obras terminadas con resultado conocido.'
        ) : (
          <>
            <b className="num">{fmtPct(p.tasa)}</b> de sus {fmtNum(p.con_resultado)} obras terminadas tuvo retraso significativo.
            {p.activas_riesgo_alto > 0 && <span className="text-alto"> {fmtNum(p.activas_riesgo_alto)} en ejecución con riesgo alto.</span>}
          </>
        )}
      </p>
      <ReglaTasa p={p} />
    </div>
  )
}

function Resultado({ e }: { e: Evaluacion }) {
  const h = e.historial_comun
  const tasa = h.con_resultado ? h.retrasos / h.con_resultado : null
  const alertas = [e.entidad, e.contratista].filter((p) => p.clasificacion === 'PEOR')
  return (
    <div className="space-y-6">
      <section className="cartel rounded-lg border-t-4 border-senal p-5 text-white sm:p-6" aria-label="Lectura de la contratación">
        <h2 className="font-display text-2xl leading-tight font-semibold sm:text-[1.75rem]">
          {h.obras === 0
            ? 'Nunca trabajaron juntas en una obra registrada en INFOBRAS'
            : `Trabajaron juntas en ${fmtNum(h.obras)} ${h.obras === 1 ? 'obra' : 'obras'}${tasa !== null ? `; ${fmtNum(h.retrasos)} de ${fmtNum(h.con_resultado)} terminaron con retraso significativo` : ''}`}
        </h2>
        <p className="mt-3 max-w-3xl leading-relaxed text-marca-800">
          {[e.entidad, e.contratista].some((p) => p.clasificacion === 'INSUFICIENTE')
            ? 'Hay evidencia insuficiente para comparar con el promedio nacional al menos uno de los dos perfiles.'
            : alertas.length === 0
            ? 'Ninguna de las dos tiene un historial de retrasos peor que el promedio del Perú.'
            : alertas.length === 2
              ? 'Las dos tienen un historial de retrasos peor que el promedio del Perú: conviene una supervisión reforzada desde el inicio.'
              : `${alertas[0].tipo === 'entidad' ? 'La entidad' : 'La contratista'} tiene un historial de retrasos peor que el promedio del Perú: conviene revisar sus obras anteriores antes de contratar.`}{' '}
          Es el registro de lo que ya ocurrió, no una predicción ni una calificación de la propuesta.
        </p>
      </section>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Tarjeta p={e.entidad} />
        <Tarjeta p={e.contratista} />
      </div>
      {e.obras_en_comun.length > 0 && (
        <Seccion titulo="Obras que hicieron juntas" sinRelleno>
          {h.obras > e.obras_en_comun.length && (
            <p className="px-4 py-3 text-sm text-slate-600">Se muestran las {fmtNum(e.obras_en_comun.length)} obras más recientes de {fmtNum(h.obras)} en el historial.</p>
          )}
          <ul className="divide-y divide-slate-100">
            {e.obras_en_comun.map((o) => (
              <li key={o.codigo_infobras}>
                <Link to={`/cartera/${o.codigo_infobras}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-marca-50/50 sm:px-5">
                  <span className="min-w-0">
                    <span className="line-clamp-1 font-semibold text-slate-900">{nombreObra(o.nombre)}</span>
                    <span className="mt-0.5 block text-sm text-slate-600">
                      {titulo(o.departamento)} · inicio {fmtFecha(o.fecha_inicio)} · {ESTADO_OP[o.estado_operativo] ?? o.estado_operativo}
                      {o.retraso_significativo === 1 && <span className="font-medium text-alto"> · con retraso significativo</span>}
                      {o.retraso_significativo === 0 && <span className="text-bajo"> · sin retraso significativo</span>}
                    </span>
                  </span>
                  {o.estado_operativo === 'ACTIVA' && <NivelBadge nivel={o.nivel} score={o.score} compacto />}
                </Link>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
    </div>
  )
}

export default function EvaluarContratacion() {
  const [sp, setSp] = useSearchParams()
  const entidad = sp.get('entidad')
  const contratista = sp.get('contratista')
  const fijar = (k: 'entidad' | 'contratista', v: string | null) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v)
    else n.delete(k)
    setSp(n, { replace: true })
  }
  const r = useQuery({
    queryKey: ['evaluar', entidad, contratista],
    queryFn: () => api<Evaluacion>(`/actores/evaluar${qs({ entidad, contratista })}`),
    enabled: !!entidad && !!contratista,
  })
  return (
    <div className="space-y-6">
      <EncabezadoPagina ilustracion="contrato"
        titulo="Revisar una contratación"
        descripcion="Antes de firmar, vea cómo les fue antes a la entidad y a la contratista, y si ya trabajaron juntas."
      />
      <section className="tarjeta grid grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-2">
        <Selector tipo="entidad" valor={entidad} onChange={(v) => fijar('entidad', v)} />
        <Selector tipo="contratista" valor={contratista} onChange={(v) => fijar('contratista', v)} />
      </section>
      <Simulador entidad={entidad} contratista={contratista} />
      {!entidad || !contratista ? (
        <div className="tarjeta">
          <Vacio
            titulo="Elija las dos partes"
            texto="Al elegir ambas partes, verá sus historiales y las obras que hicieron juntas."
            accion={
              <Link to="/actores" className="btn">
                Explorar entidades y contratistas
              </Link>
            }
          />
        </div>
      ) : r.isLoading ? (
        <Cargando filas={6} texto="Reuniendo el historial" />
      ) : r.error ? (
        <ErrorMsg error={r.error} reintentar={() => r.refetch()} />
      ) : (
        <Resultado e={r.data!} />
      )}
    </div>
  )
}
