import { fmtPct } from '../api'
import { CLASIFICACION, type Clasificacion, type PerfilActor } from '../lib/actores'

export function ClasificacionBadge({ c, largo }: { c: Clasificacion; largo?: boolean }) {
  const d = CLASIFICACION[c]
  const I = d.icono
  return (
    <span className={`inline-flex items-center gap-1 rounded-full py-0.5 pr-2 pl-1.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset ${d.clase}`}>
      <I className="size-3.5" aria-hidden />
      {largo ? d.texto : d.corto}
    </span>
  )
}

/**
 * Regla de comparación: escala de 0 a 100 % con la tasa nacional marcada en amarillo de señal (como una cota en un plano),
 * el intervalo de confianza del actor como barra y su tasa como punto. Se lee sin color: la cota lleva etiqueta.
 */
export function ReglaTasa({ p, grande }: { p: Pick<PerfilActor, 'tasa' | 'ic_inf' | 'ic_sup' | 'tasa_nacional' | 'clasificacion' | 'con_resultado' | 'retrasos'>; grande?: boolean }) {
  if (p.tasa === null || p.ic_inf === null || p.ic_sup === null) return <span className="text-sm text-slate-500">Sin obras con resultado conocido</span>
  const pct = (x: number) => `${Math.max(0, Math.min(100, 100 * x))}%`
  const color = p.clasificacion === 'PEOR' ? 'bg-alto' : p.clasificacion === 'MEJOR' ? 'bg-bajo' : 'bg-slate-500'
  const etiqueta = `Tasa de retraso significativo ${fmtPct(p.tasa)} (${p.retrasos} de ${p.con_resultado} obras), intervalo de 95 % entre ${fmtPct(p.ic_inf)} y ${fmtPct(p.ic_sup)}; promedio nacional ${fmtPct(p.tasa_nacional)}`
  return (
    <div className={grande ? 'pt-6 pb-1' : 'pt-4'} role="img" aria-label={etiqueta}>
      <div className={`relative ${grande ? 'h-3' : 'h-2'} rounded-sm bg-concreto`}>
        <span className={`absolute inset-y-0 rounded-sm opacity-35 ${color}`} style={{ left: pct(p.ic_inf), width: `calc(${pct(p.ic_sup)} - ${pct(p.ic_inf)})` }} />
        <span
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-panel ${color} ${grande ? 'size-4' : 'size-3'}`}
          style={{ left: pct(p.tasa) }}
        />
        <span className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-senal" style={{ left: pct(p.tasa_nacional) }} />
        <span
          className={`absolute -translate-x-1/2 text-[0.7rem] font-semibold whitespace-nowrap text-senal-oscuro ${grande ? '-top-6' : '-top-4.5'}`}
          style={{ left: pct(p.tasa_nacional) }}
          aria-hidden
        >
          Perú {fmtPct(p.tasa_nacional)}
        </span>
      </div>
      {grande && (
        <div className="mt-1.5 flex justify-between text-xs text-slate-500" aria-hidden>
          <span>0 %</span>
          <span>50 %</span>
          <span>100 %</span>
        </div>
      )}
    </div>
  )
}
