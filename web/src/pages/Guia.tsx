import { Check, ChevronRight, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ilustracion, type NombreIlustracion } from '../components/Ilustraciones'
import { EncabezadoPagina } from '../components/ui'
import { GLOSARIO } from '../glosario'

// Un recorrido real por SATO: cada paso se puede abrir directamente.
const PASOS: { t: string; d: string; i: NombreIlustracion; a: string }[] = [
  { t: 'Elija su zona', d: 'Arriba, en «Todo el Perú», elija un departamento.', i: 'buscar', a: '/panel' },
  { t: 'Mire el mapa', d: 'Las columnas altas son las zonas con más alertas.', i: 'obras', a: '/panel' },
  { t: 'Abra una alerta', d: 'Verá el riesgo, las razones y la evidencia oficial.', i: 'alertas', a: '/obras?nivel=ALTO' },
  { t: 'Descargue el informe', d: 'Un PDF con todo lo de la obra, listo para compartir.', i: 'datos', a: '/obras?nivel=ALTO' },
  { t: 'Pregunte a Amauta', d: 'Le explica la ley con el artículo exacto.', i: 'ley', a: '/asistente' },
  { t: 'Reciba avisos', d: 'Cada semana, por correo, las obras en riesgo alto.', i: 'correo', a: '/suscribirse' },
]

export default function Guia() {
  const [q, setQ] = useState('')
  const t = q.trim().toLowerCase()
  const terminos = Object.values(GLOSARIO)
    .filter((g) => !t || g.termino.toLowerCase().includes(t) || g.definicion.toLowerCase().includes(t))
    .sort((a, b) => a.termino.localeCompare(b.termino, 'es'))
  return (
    <div className="space-y-6">
      <EncabezadoPagina ilustracion="guia" titulo="Guía y glosario" descripcion="Cómo usar SATO en seis pasos y qué significa cada palabra." />

      <ol className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {PASOS.map((p, i) => (
          <li key={p.t}>
            <Link to={p.a} viewTransition className="tarjeta-explorar tarjeta group relative flex h-full flex-col p-4">
              <span className="num absolute top-3 left-3 grid size-7 place-items-center rounded-full bg-senal font-display text-sm font-bold text-noche">{i + 1}</span>
              <Ilustracion nombre={p.i} className="mx-auto h-20 w-28" />
              <span className="mt-2 font-display text-lg leading-tight font-semibold text-white">{p.t}</span>
              <span className="mt-1 text-sm text-slate-600">{p.d}</span>
            </Link>
          </li>
        ))}
      </ol>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="tarjeta p-5 lg:col-span-2" aria-labelledby="t-glosario">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="t-glosario" className="font-display text-xl font-semibold text-tinta">
              Glosario <span className="num text-base font-normal text-slate-500">({terminos.length})</span>
            </h2>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input className="entrada h-10 w-60 rounded-full pl-9" placeholder="Buscar una palabra" aria-label="Buscar en el glosario" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <p className="mt-1 text-sm text-slate-500">Toque una palabra para ver qué significa.</p>
          <div className="mt-4 grid gap-2 md:grid-cols-2">
            {terminos.map((g) => (
              <details key={g.termino} className="group rounded-xl border border-white/[0.08] bg-white/[0.02] open:border-senal/40 open:bg-senal/[0.05]" open={!!t && terminos.length <= 3}>
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 shrink-0 text-senal transition-transform group-open:rotate-90" aria-hidden />
                  {g.termino}
                </summary>
                <p className="px-3.5 pb-3 pl-9 text-sm leading-relaxed text-slate-700">{g.definicion}</p>
              </details>
            ))}
            {terminos.length === 0 && <p className="text-sm text-slate-500">Ninguna palabra coincide con la búsqueda.</p>}
          </div>
        </section>

        <section className="tarjeta p-5" aria-labelledby="t-limites">
          <h2 id="t-limites" className="font-display text-xl font-semibold text-tinta">
            Qué hace y qué no
          </h2>
          <ul className="mt-4 space-y-3">
            <li className="flex gap-3 rounded-xl border border-bajo/25 bg-bajo-suave/40 p-3.5">
              <Check className="mt-0.5 size-5 shrink-0 text-bajo" aria-hidden />
              <span className="text-sm text-slate-800">
                Ordena las obras por su riesgo de atraso. <Link to="/laboratorio" className="enlace">Vea cuánto acierta</Link>.
              </span>
            </li>
            <li className="flex gap-3 rounded-xl border border-alto/25 bg-alto-suave/40 p-3.5">
              <X className="mt-0.5 size-5 shrink-0 text-alto" aria-hidden />
              <span className="text-sm text-slate-800">No señala culpables ni reemplaza la visita a la obra. Una alerta es un aviso para revisar.</span>
            </li>
            <li className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <Ilustracion nombre="datos" className="h-10 w-12 shrink-0" />
              <span className="text-sm text-slate-800">
                Depende de lo que el Estado publica. <Link to="/fuentes" className="enlace">Ver las fuentes</Link>.
              </span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}
