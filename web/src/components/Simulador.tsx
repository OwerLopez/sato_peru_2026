import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { FlaskConical } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, fmtNum, fmtPct, qs, titulo } from '../api'
import { useAmbito } from '../ambito'
import { Cargando, ErrorMsg } from './ui'

/*
  Simulador «¿y si…?» (sato/api/routes/simulador.py): con lo que se sabe antes de firmar —tipo de obra, lugar, monto y
  plazo, y si se eligieron, la entidad y la contratista— estima la probabilidad de terminar con retraso significativo y
  muestra cómo cambia si se mueve el plazo o el monto. Es historia de obras parecidas, validada con años no vistos.
*/

interface Opciones {
  tipos: string[]
  departamentos: string[]
  etiquetas_monto: string[]
  etiquetas_plazo: string[]
  obras: number
  tasa_pais: number
  validacion: Validacion
}
interface Validacion {
  obras: number
  desde: number
  auc_rasgos: number
  auc_con_actores: number
  brier_rasgos: number
  brier_tasa_pais: number
}
interface Escenario {
  banda: number
  etiqueta: string
  probabilidad: number
}
interface Resultado {
  probabilidad: number
  probabilidad_sin_actores: number
  tasa_pais: number
  banda_monto: number
  banda_plazo: number
  factores: { rasgo: string; valor: string; multiplicador: number; es_referencia: boolean }[]
  actores: { clave: string; nombre: string; multiplicador: number; con_resultado: number }[]
  escenarios_plazo: Escenario[]
  escenarios_monto: Escenario[]
  similares: { n: number; tasa: number | null }
  validacion: Validacion
}

const RASGO: Record<string, string> = { tipo: 'Tipo de obra', dep: 'Lugar', mb: 'Monto', pb: 'Plazo' }

/** Devuelve el valor tras una pausa sin cambios (evita una consulta por cada paso del deslizador). */
function useDiferido(valor: string, ms = 400) {
  const [v, setV] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return v
}

function Multiplicador({ x }: { x: number }) {
  const sube = x > 1.05
  const baja = x < 0.95
  return (
    <span className={`num font-display text-lg font-bold ${sube ? 'text-alto' : baja ? 'text-bajo' : 'text-slate-700'}`}>
      {sube || baja ? `×${x.toLocaleString('es-PE', { maximumFractionDigits: 2 })}` : 'igual'}
    </span>
  )
}

function Escenarios({ titulo: t, items, actual, pais }: { titulo: string; items: Escenario[]; actual: number; pais: number }) {
  return (
    <figure>
      <figcaption className="mb-2 text-sm font-semibold text-slate-900">{t}</figcaption>
      <ul className="space-y-1.5">
        {items.map((e) => (
          <li key={e.banda} className={`grid grid-cols-[8.5rem_1fr_3rem] items-center gap-2 rounded-md px-1.5 py-0.5 text-xs ${e.banda === actual ? 'bg-senal/15 ring-1 ring-senal/50' : ''}`}>
            <span className={e.banda === actual ? 'font-bold text-white' : 'text-slate-600'}>{e.etiqueta}</span>
            <span className="relative h-2.5 rounded-full bg-white/[0.06]">
              <span className="barra-crece absolute inset-y-0 left-0 rounded-full" style={{ width: `${100 * e.probabilidad}%`, background: e.probabilidad > pais ? '#ff6b5b' : '#34c38f' }} />
              <span className="absolute -inset-y-1 w-px bg-white/60" style={{ left: `${100 * pais}%` }} aria-hidden />
            </span>
            <span className="num text-right font-semibold text-slate-900">{fmtPct(e.probabilidad)}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}

export function Simulador({ entidad, contratista }: { entidad: string | null; contratista: string | null }) {
  const { departamento } = useAmbito()
  const o = useQuery({ queryKey: ['simulador-opciones'], queryFn: () => api<Opciones>('/simulador/opciones'), staleTime: Infinity })
  const [tipo, setTipo] = useState<string | null>(null)
  const [dep, setDep] = useState<string | null>(departamento)
  const [monto, setMonto] = useState(2_500_000)
  const [plazo, setPlazo] = useState(180)
  const tipoSel = tipo ?? o.data?.tipos[0] ?? null
  const depSel = dep ?? o.data?.departamentos.find((d) => d === 'LIMA') ?? o.data?.departamentos[0] ?? null
  const clave = useDiferido(JSON.stringify({ tipo_obra: tipoSel, departamento: depSel, monto, plazo_dias: plazo, entidad, contratista }))
  const p = JSON.parse(clave) as { tipo_obra: string | null; departamento: string | null; monto: number; plazo_dias: number; entidad: string | null; contratista: string | null }
  const r = useQuery({
    queryKey: ['simular', p],
    queryFn: () => api<Resultado>(`/simulador${qs(p)}`),
    enabled: !!p.tipo_obra && !!p.departamento && p.monto > 0 && p.plazo_dias > 0,
    placeholderData: keepPreviousData,
  })
  if (o.isLoading) return <Cargando filas={4} />
  if (o.error) return <ErrorMsg error={o.error} reintentar={() => o.refetch()} />
  const op = o.data!
  const d = r.data
  return (
    <section className="tarjeta overflow-hidden" aria-labelledby="t-simulador">
      <header className="flex flex-wrap items-start gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
        <span className="grid size-10 place-items-center rounded-xl bg-senal/15 text-senal">
          <FlaskConical className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="t-simulador" className="text-xl font-semibold text-tinta">
            ¿Y si…? Pruebe cómo cambia el riesgo antes de firmar
          </h2>
          <p className="text-sm text-slate-600">
            Mueva el monto o el plazo y vea qué tan seguido terminaron con retraso {fmtNum(op.obras)} obras parecidas que ya acabaron.
            {(entidad || contratista) && ' Incluye el historial de las partes elegidas arriba.'}
          </p>
        </div>
      </header>
      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,20rem)_1fr]">
        <form className="space-y-4" onSubmit={(e) => e.preventDefault()} aria-label="Datos de la obra a contratar">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-slate-900">Tipo de obra</span>
            <select className="entrada h-10 w-full" value={tipoSel ?? ''} onChange={(e) => setTipo(e.target.value)}>
              {op.tipos.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-slate-900">Departamento</span>
            <select className="entrada h-10 w-full" value={depSel ?? ''} onChange={(e) => setDep(e.target.value)}>
              {op.departamentos.map((t) => (
                <option key={t} value={t}>
                  {titulo(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 flex justify-between font-semibold text-slate-900">
              Monto <span className="num text-senal">S/ {fmtNum(monto)}</span>
            </span>
            <input
              type="range"
              className="w-full accent-[#f5b700]"
              min={0}
              max={100}
              step={1}
              value={Math.round((100 * Math.log10(monto / 50_000)) / Math.log10(200_000_000 / 50_000))}
              onChange={(e) => setMonto(Math.round((50_000 * Math.pow(200_000_000 / 50_000, Number(e.target.value) / 100)) / 1000) * 1000)}
              aria-valuetext={`S/ ${fmtNum(monto)}`}
            />
            <input type="number" min={1000} step={1000} className="entrada mt-1 h-9 w-full" value={monto} onChange={(e) => setMonto(Math.max(1000, Number(e.target.value) || 0))} aria-label="Monto en soles" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 flex justify-between font-semibold text-slate-900">
              Plazo <span className="num text-senal">{fmtNum(plazo)} días</span>
            </span>
            <input type="range" className="w-full accent-[#f5b700]" min={15} max={1095} step={15} value={plazo} onChange={(e) => setPlazo(Number(e.target.value))} aria-valuetext={`${plazo} días`} />
          </label>
        </form>

        <div className="min-w-0 space-y-5" aria-live="polite">
          {!d ? (
            r.error ? <ErrorMsg error={r.error} reintentar={() => r.refetch()} /> : <Cargando filas={5} />
          ) : (
            <>
              <div className={`flex flex-wrap items-center gap-5 transition-opacity ${r.isFetching ? 'opacity-60' : ''}`}>
                <div>
                  <span className={`num font-display text-6xl leading-none font-bold ${d.probabilidad > d.tasa_pais ? 'text-alto' : 'text-bajo'}`}>{fmtPct(d.probabilidad)}</span>
                  <span className="mt-1 block text-sm text-slate-600">de terminar con retraso significativo</span>
                </div>
                <div className="min-w-48 flex-1 text-sm text-slate-600">
                  <p>
                    El promedio del Perú es <b className="text-white">{fmtPct(d.tasa_pais)}</b>.
                    {d.similares.n >= 20 && d.similares.tasa != null && (
                      <>
                        {' '}
                        De {fmtNum(d.similares.n)} obras con los mismos rangos, {fmtPct(d.similares.tasa)} se atrasó.
                      </>
                    )}
                  </p>
                  {d.actores.length > 0 && (
                    <p className="mt-1 text-xs">Sin contar a la entidad ni a la contratista sería {fmtPct(d.probabilidad_sin_actores)}.</p>
                  )}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-900">Qué pesa en esta estimación</h3>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {d.factores.map((f) => (
                    <li key={f.rasgo} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-3 py-2">
                      <span className="min-w-0">
                        <span className="block text-xs text-slate-500">{RASGO[f.rasgo]}</span>
                        <span className="block truncate text-sm text-slate-900">{f.rasgo === 'dep' ? titulo(f.valor) : f.valor}</span>
                      </span>
                      {f.es_referencia ? <span className="text-xs text-slate-500">punto de partida</span> : <Multiplicador x={f.multiplicador} />}
                    </li>
                  ))}
                  {d.actores.map((a) => (
                    <li key={a.clave} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-3 py-2">
                      <span className="min-w-0">
                        <span className="block text-xs text-slate-500">Historial de</span>
                        <span className="block truncate text-sm text-slate-900">{titulo(a.nombre)}</span>
                      </span>
                      <Multiplicador x={a.multiplicador} />
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-xs text-slate-500">«×1,5» quiere decir que las chances de atrasarse son una vez y media las del punto de partida.</p>
              </div>

              <div className="grid gap-5 xl:grid-cols-2">
                <Escenarios titulo="¿Y si cambia el plazo?" items={d.escenarios_plazo} actual={d.banda_plazo} pais={d.tasa_pais} />
                <Escenarios titulo="¿Y si cambia el monto?" items={d.escenarios_monto} actual={d.banda_monto} pais={d.tasa_pais} />
              </div>

              <details className="text-sm text-slate-600">
                <summary className="cursor-pointer font-semibold text-marca-700">Cómo se calcula y qué tan confiable es</summary>
                <div className="mt-2 space-y-2">
                  <p>
                    Una regresión logística con lo que se sabe antes de firmar: tipo de obra, departamento, monto y plazo. Si elige entidad y contratista, su historial
                    corrige un poco la estimación. Es historia de obras parecidas; no califica la propuesta técnica ni a las personas.
                  </p>
                  <p>
                    Entrenada con obras que empezaron antes de {d.validacion.desde} y comprobada con {fmtNum(d.validacion.obras)} que empezaron después: ordena bien qué obra se
                    atrasa más que otra el {fmtPct(d.validacion.auc_rasgos)} de las veces (AUC; 50 % sería al azar) y su error cuadrático (Brier){' '}
                    {d.validacion.brier_rasgos.toLocaleString('es-PE', { maximumFractionDigits: 3 })} es menor que el de usar solo el promedio del país (
                    {d.validacion.brier_tasa_pais.toLocaleString('es-PE', { maximumFractionDigits: 3 })}).
                  </p>
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
