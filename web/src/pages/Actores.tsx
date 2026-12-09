import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, fmtMillones, fmtNum, fmtPct, qs, titulo } from '../api'
import { useAmbito } from '../ambito'
import { BarraFiltros, ChipsActivos, SelectFiltro } from '../components/Filtros'
import { Cargando, EncabezadoPagina, ErrorMsg, Paginacion, Segmentado, Vacio } from '../components/ui'
import { ClasificacionBadge, ReglaTasa } from '../components/Actor'
import { CLASIFICACION, TIPO_TEXTO, type Clasificacion, type PerfilActor, type TipoActor } from '../lib/actores'
import { useFiltrosUrl } from '../lib/filtrosUrl'

const TAM = 20
const DEF = { tipo: 'entidad', q: '', clasificacion: '', orden: 'obras', activas: '', historial: '5' }
const ORDEN: Record<string, string> = {
  obras: 'Más obras ejecutadas',
  peor: 'Más retrasos (ajustado por tamaño)',
  mejor: 'Menos retrasos (ajustado por tamaño)',
  activas_alto: 'Más obras activas en riesgo alto',
  monto: 'Mayor monto ejecutado',
}
const HISTORIAL: Record<string, string> = { '5': 'Al menos 5 obras con resultado', '20': 'Al menos 20', '50': 'Al menos 50', '0': 'Todas, incluso sin historial' }
const ORDEN_CLASES: Clasificacion[] = ['PEOR', 'SIMILAR', 'MEJOR', 'INSUFICIENTE']

interface Resumen {
  tasa_nacional: number
  por_clasificacion: Partial<Record<Clasificacion, { actores: number; obras: number }>>
}

function ResumenClases({ tipo, departamento, valor, onChange }: { tipo: TipoActor; departamento: string | null; valor: string; onChange: (c: string) => void }) {
  const r = useQuery({ queryKey: ['actores-resumen', tipo, departamento], queryFn: () => api<Resumen>(`/actores/resumen${qs({ tipo, departamento })}`) })
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filtrar por comparación con el promedio nacional">
      {ORDEN_CLASES.map((c) => {
        const d = r.data?.por_clasificacion[c]
        const activo = valor === c
        return (
          <button
            key={c}
            type="button"
            aria-pressed={activo}
            onClick={() => onChange(activo ? '' : c)}
            className={`tarjeta flex flex-col items-start gap-2 p-3.5 text-left transition-colors hover:border-marca-300 ${activo ? 'border-tinta ring-2 ring-tinta' : ''}`}
          >
            <ClasificacionBadge c={c} />
            <span className="num font-display text-3xl leading-none font-semibold text-tinta">{d ? fmtNum(d.actores) : r.isLoading ? '…' : '0'}</span>
            <span className="text-sm text-slate-600">{d ? `${fmtNum(d.obras)} obras en su historial` : ' '}</span>
          </button>
        )
      })}
    </div>
  )
}

function Fila({ a }: { a: PerfilActor }) {
  return (
    <li>
      <Link to={`/actores/${a.tipo}/${a.clave}`} className="group grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-4 transition-colors hover:bg-marca-50/50 sm:px-5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="flex items-start gap-2">
            <span className="line-clamp-2 font-semibold text-slate-900 group-hover:text-marca-800">{a.nombre}</span>
          </div>
          <div className="mt-1 text-sm text-slate-600">
            {TIPO_TEXTO[a.tipo].clave} {a.clave}
            {a.departamento && <> · {titulo(a.departamento)}{a.departamentos > 1 ? ` y ${a.departamentos - 1} departamentos más` : ''}</>}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
            <span>
              <b className="num">{fmtNum(a.obras)}</b> obras
            </span>
            {a.activas > 0 && (
              <span>
                <b className="num">{fmtNum(a.activas)}</b> en ejecución
                {a.activas_riesgo_alto > 0 && <span className="font-semibold text-alto"> ({fmtNum(a.activas_riesgo_alto)} en riesgo alto)</span>}
              </span>
            )}
            {a.monto_total !== null && <span>{fmtMillones(a.monto_total)}</span>}
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-slate-600">Con retraso significativo</span>
            <span className="num font-semibold text-slate-900">
              {a.tasa === null ? '—' : fmtPct(a.tasa)} <span className="font-normal text-slate-600">de {fmtNum(a.con_resultado)}</span>
            </span>
          </div>
          <ReglaTasa p={a} />
        </div>
        <div className="flex items-center justify-between gap-2 md:flex-col md:items-end md:justify-center">
          <ClasificacionBadge c={a.clasificacion} />
          <ChevronRight className="hidden size-5 text-slate-400 group-hover:text-marca-700 md:block" aria-hidden />
        </div>
      </Link>
    </li>
  )
}

export default function Actores() {
  const { departamento } = useAmbito()
  const { valores: f, pagina, set, limpiar, activos } = useFiltrosUrl(DEF)
  const tipo = (f.tipo === 'contratista' ? 'contratista' : 'entidad') as TipoActor
  const params = {
    tipo,
    q: f.q,
    clasificacion: f.clasificacion,
    orden: f.orden,
    con_activas: f.activas === '1' ? true : undefined,
    min_resultados: f.clasificacion === 'INSUFICIENTE' ? 0 : Number(f.historial),
    departamento,
    pagina,
    tamanio: TAM,
  }
  const r = useQuery({ queryKey: ['actores', params], queryFn: () => api<{ total: number; items: PerfilActor[] }>(`/actores${qs(params)}`), placeholderData: (p) => p })
  const chips = activos
    .filter((k) => !['orden', 'tipo', 'historial'].includes(k))
    .map((k) => ({
      k,
      l: k === 'q' ? `“${f.q}”` : k === 'clasificacion' ? CLASIFICACION[f.clasificacion as Clasificacion].corto : 'Con obras en ejecución',
      quitar: () => set({ [k]: null }),
    }))
  return (
    <div className="space-y-5">
      <EncabezadoPagina
        titulo="Entidades y contratistas"
        descripcion="Historial oficial de cada entidad que contrata obras y de cada contratista que las ejecuta: cuántas terminaron con retraso significativo frente al promedio del Perú. Sirve para preparar la supervisión y para decidir con quién contratar; no califica la honestidad de nadie."
        acciones={
          <Link to="/evaluar" className="btn-primario">
            Revisar una contratación
          </Link>
        }
      />
      <Segmentado
        etiqueta="Tipo de actor"
        valor={tipo}
        onChange={(v) => set({ tipo: v === 'entidad' ? null : v, clasificacion: null })}
        opciones={[
          { v: 'entidad', l: 'Entidades contratantes' },
          { v: 'contratista', l: 'Contratistas' },
        ]}
      />
      <ResumenClases tipo={tipo} departamento={departamento} valor={f.clasificacion} onChange={(c) => set({ clasificacion: c || null })} />
      <section className="tarjeta overflow-hidden">
        <BarraFiltros busqueda={f.q} onBuscar={(q) => set({ q })} placeholder={tipo === 'entidad' ? 'Nombre o código de la entidad' : 'Razón social o RUC'}>
          <SelectFiltro etiqueta="Historial mínimo" valor={f.historial} onChange={(v) => set({ historial: v })} todos={null} opciones={Object.entries(HISTORIAL).map(([v, l]) => ({ v, l }))} />
          <SelectFiltro etiqueta="Obras en ejecución" valor={f.activas} onChange={(v) => set({ activas: v || null })} todos="Con o sin obras en ejecución" opciones={[{ v: '1', l: 'Solo con obras en ejecución' }]} />
          <SelectFiltro etiqueta="Ordenar por" valor={f.orden} onChange={(v) => set({ orden: v })} todos={null} opciones={Object.entries(ORDEN).map(([v, l]) => ({ v, l }))} />
        </BarraFiltros>
        <ChipsActivos chips={chips} onLimpiar={limpiar} />
        {r.isLoading ? (
          <div className="p-4">
            <Cargando filas={8} />
          </div>
        ) : r.error ? (
          <div className="p-4">
            <ErrorMsg error={r.error} reintentar={() => r.refetch()} />
          </div>
        ) : r.data!.items.length === 0 ? (
          <Vacio titulo={`No hay ${TIPO_TEXTO[tipo].plural.toLowerCase()} con estos filtros`} texto="Baje el historial mínimo, quite filtros o amplíe el ámbito geográfico." accion={<button className="btn" onClick={limpiar}>Quitar filtros</button>} />
        ) : (
          <>
            <ul className="divide-y divide-slate-100" aria-label={TIPO_TEXTO[tipo].plural}>
              {r.data!.items.map((a) => (
                <Fila key={a.clave} a={a} />
              ))}
            </ul>
            <Paginacion pagina={pagina} total={r.data!.total} tamanio={TAM} onChange={(p) => set({ pagina: p })} />
          </>
        )}
      </section>
      <details className="tarjeta group p-4 text-sm leading-relaxed text-slate-700 sm:p-5">
        <summary className="font-semibold text-tinta">Cómo se calcula la comparación</summary>
        <div className="mt-3 max-w-3xl space-y-2">
          <p>
            Para cada actor se cuentan sus obras de INFOBRAS con resultado conocido y cuántas terminaron con retraso significativo. La barra muestra esa proporción y su intervalo de
            confianza del 95 % (Wilson); la marca amarilla es el promedio nacional.
          </p>
          <p>
            Se dice «más retrasos que el promedio» solo si todo el intervalo queda por encima del promedio, y «menos» si queda por debajo. Con menos de 5 obras con resultado no se compara. El
            orden «ajustado por tamaño» acerca al promedio a quien tiene pocas obras, para no premiar ni castigar historiales cortos.
          </p>
          <p>
            Las contratistas se identifican por el RUC de ejecución, porque muchos consorcios comparten nombre. Las obras por administración directa no se atribuyen a ninguna contratista. Un
            historial con retrasos puede deberse a causas fuera del control del actor (expedientes, clima, financiamiento): es un insumo para supervisar, no una sanción.
          </p>
        </div>
      </details>
    </div>
  )
}
