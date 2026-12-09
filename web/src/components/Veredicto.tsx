import { useQuery } from '@tanstack/react-query'
import { FileDown, Gavel, TriangleAlert, TrendingDown } from 'lucide-react'
import { API, api, type Nivel } from '../api'
import { ESTATICO } from '../estatico'
import { COLOR_NIVEL } from '../lib/colores'
import { Cargando } from './ui'

/*
  Veredicto de una obra de la cartera nacional (sato/api/routes/veredicto.py): el riesgo del modelo unido a las señales
  de los datos oficiales (paralización, plazo vencido, fotos repetidas, historial de la entidad y del contratista),
  con las acciones que corresponden. El PDF reúne lo mismo con el detalle y compara las fotos entre sí.
*/

interface Senal {
  texto: string
  agrava: boolean
}
interface Veredicto {
  veredicto: { titular: string; tono: Nivel; senales: Senal[]; acciones: string[]; activa: boolean }
}

function useVeredicto(codigo: string | null | undefined) {
  return useQuery({
    queryKey: ['veredicto', codigo],
    // sin comparar fotos: la ficha ya las analiza en el navegador; el PDF sí las compara en el servidor
    queryFn: () => api<Veredicto>(`/cartera/${codigo}/veredicto?fotos=false`),
    enabled: !ESTATICO && !!codigo && /^\d+$/.test(codigo),
    staleTime: 3600_000,
  })
}

export function VeredictoObra({ codigo }: { codigo: string | null | undefined }) {
  const q = useVeredicto(codigo)
  if (ESTATICO || !codigo) return null
  if (q.isLoading) return <Cargando filas={3} />
  const v = q.data?.veredicto
  if (!v) return null
  const color = COLOR_NIVEL[v.tono]
  return (
    <section className="tarjeta p-5" aria-labelledby="t-veredicto" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-11 place-items-center rounded-xl" style={{ background: `${color}26`, color }}>
          <Gavel className="size-5" aria-hidden />
        </span>
        <div className="min-w-[12rem] flex-1">
          <p className="text-xs font-semibold text-slate-500">Veredicto</p>
          <h2 id="t-veredicto" className="font-display text-xl font-semibold text-tinta">
            {v.titular}
          </h2>
        </div>
        <a href={`${API}/cartera/${codigo}/informe.pdf`} download className="btn-primario w-full justify-center rounded-lg px-3 py-2 text-sm sm:w-auto">
          <FileDown className="size-4" aria-hidden /> Informe PDF
        </a>
      </div>

      {v.senales.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm text-slate-700">
          {v.senales.map((s) => (
            <li key={s.texto} className="flex gap-2">
              {s.agrava ? (
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-alto" aria-label="Agrava" />
              ) : (
                <TrendingDown className="mt-0.5 size-4 shrink-0 text-bajo" aria-label="Atenúa" />
              )}
              <span>{s.texto}</span>
            </li>
          ))}
        </ul>
      )}

      {v.activa && v.acciones.length > 0 && (
        <div className="mt-4 rounded-xl bg-white/[0.04] p-4">
          <h3 className="text-sm font-semibold text-tinta">Qué hacer</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
            {v.acciones.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ol>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Combina la probabilidad del modelo con datos oficiales mediante reglas fijas. No determina responsabilidades ni reemplaza la visita a la obra.</p>
    </section>
  )
}
