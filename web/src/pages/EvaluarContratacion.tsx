import { useQuery } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'
import { useId, useState } from 'react'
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

/** Buscador con lista de sugerencias (patrón combobox de WAI-ARIA, sin dependencias). */
function Selector({ tipo, valor, onChange }: { tipo: TipoActor; valor: string | null; onChange: (clave: string | null) => void }) {
  const id = useId()
  const [q, setQ] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const sel = useQuery({ queryKey: ['actor-min', tipo, valor], queryFn: () => api<{ perfil: PerfilActor }>(`/actores/${tipo}/${valor}`), enabled: !!valor })
  const r = useQuery({
    queryKey: ['actores-sugerir', tipo, q],
    queryFn: () => api<{ items: PerfilActor[] }>(`/actores${qs({ tipo, q, min_resultados: 0, tamanio: 8 })}`),
    enabled: q.trim().length >= 3,
  })
  const items = r.data?.items ?? []
  if (valor)
    return (
      <div className="flex items-start justify-between gap-3 rounded-md border border-linea bg-[#f6f7f6] p-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-600">{TIPO_TEXTO[tipo].singular}</div>
          <div className="line-clamp-2 font-semibold text-tinta">{sel.data?.perfil.nombre ?? '…'}</div>
          <div className="text-sm text-slate-600">
            {TIPO_TEXTO[tipo].clave} {valor}
          </div>
        </div>
        <button type="button" className="btn-fantasma btn-sm shrink-0" onClick={() => onChange(null)} aria-label={`Cambiar ${TIPO_TEXTO[tipo].singular.toLowerCase()}`}>
          <X className="size-4" aria-hidden />
          Cambiar
        </button>
      </div>
    )
  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700">
        {TIPO_TEXTO[tipo].singular}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <input
          id={id}
          role="combobox"
          aria-expanded={abierto && items.length > 0}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={abierto && items[activo] ? `${id}-${activo}` : undefined}
          className="entrada w-full pl-9"
          placeholder={tipo === 'entidad' ? 'Escriba al menos 3 letras del nombre o el código' : 'Escriba al menos 3 letras de la razón social o el RUC'}
          value={q}
          maxLength={120}
          onChange={(e) => {
            setQ(e.target.value)
            setAbierto(true)
            setActivo(0)
          }}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActivo((a) => Math.min(a + 1, items.length - 1))
            else if (e.key === 'ArrowUp') setActivo((a) => Math.max(a - 1, 0))
            else if (e.key === 'Enter' && items[activo]) {
              e.preventDefault()
              onChange(items[activo].clave)
            } else if (e.key === 'Escape') setAbierto(false)
          }}
        />
      </div>
      {abierto && q.trim().length >= 3 && (
        <ul id={`${id}-lista`} role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-md border border-linea bg-white py-1 shadow-lg">
          {r.isLoading ? (
            <li className="px-3 py-2 text-sm text-slate-600">Buscando…</li>
          ) : items.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-600">Sin coincidencias.</li>
          ) : (
            items.map((a, i) => (
              <li
                key={a.clave}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === activo}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange(a.clave)
                }}
                onMouseEnter={() => setActivo(i)}
                className={`cursor-pointer px-3 py-2 ${i === activo ? 'bg-marca-50' : ''}`}
              >
                <div className="line-clamp-1 font-semibold text-slate-900">{a.nombre}</div>
                <div className="text-xs text-slate-600">
                  {TIPO_TEXTO[tipo].clave} {a.clave} · {fmtNum(a.obras)} obras{a.departamento ? ` · ${titulo(a.departamento)}` : ''}
                </div>
              </li>
            ))
          )}
        </ul>
      )}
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
        <p className="mt-3 max-w-3xl leading-relaxed text-marca-100">
          {alertas.length === 0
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
      <EncabezadoPagina
        titulo="Evaluar una contratación"
        descripcion="Elija una entidad y una contratista para ver el historial de cada una y el de las obras que ya hicieron juntas. Útil antes de firmar un contrato, al planificar la supervisión o al revisar una denuncia."
      />
      <section className="tarjeta grid grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-2">
        <Selector tipo="entidad" valor={entidad} onChange={(v) => fijar('entidad', v)} />
        <Selector tipo="contratista" valor={contratista} onChange={(v) => fijar('contratista', v)} />
      </section>
      {!entidad || !contratista ? (
        <div className="tarjeta">
          <Vacio
            titulo="Elija las dos partes"
            texto="También puede llegar aquí desde el perfil de una entidad o de una contratista, con el botón «Ver la pareja»."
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
