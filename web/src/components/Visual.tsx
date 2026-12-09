import type { ReactNode } from 'react'
import { fmtFecha } from '../api'

/*
  Piezas visuales compartidas para leer una obra de un vistazo: un medidor tipo velocímetro, una cuadrícula de 100
  obras, barras de avance programado contra real y una línea de tiempo. Todas llevan su texto para lectores de pantalla.
*/

/** Medidor semicircular. `posicion` va de 0 (izquierda) a 1 (derecha). */
export function Medidor({ posicion, color, valor, unidad, etiqueta }: { posicion: number; color: string; valor: ReactNode; unidad?: ReactNode; etiqueta: string }) {
  const p = Math.min(1, Math.max(0, posicion))
  const ang = Math.PI * (1 - p)
  const r = 80
  const x = 100 + r * Math.cos(ang)
  const y = 100 - r * Math.sin(ang)
  return (
    <div className="relative mx-auto w-full max-w-[15rem]" role="img" aria-label={etiqueta}>
      <svg viewBox="0 0 200 116" className="w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id="medidor-arco" x1="0" x2="1">
            <stop offset="0%" stopColor="#3dd598" />
            <stop offset="55%" stopColor="#ffa94d" />
            <stop offset="100%" stopColor="#ff6b5b" />
          </linearGradient>
        </defs>
        <path d="M20 100a80 80 0 0 1 160 0" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="16" strokeLinecap="round" />
        <path d="M20 100a80 80 0 0 1 160 0" fill="none" stroke="url(#medidor-arco)" strokeWidth="16" strokeLinecap="round" pathLength={100} strokeDasharray={`${p * 100} 100`} className="medidor-arco" />
        {Array.from({ length: 11 }, (_, i) => {
          const a = Math.PI * (1 - i / 10)
          return <line key={i} x1={100 + 64 * Math.cos(a)} y1={100 - 64 * Math.sin(a)} x2={100 + 58 * Math.cos(a)} y2={100 - 58 * Math.sin(a)} stroke="rgba(255,255,255,0.25)" strokeWidth="1.5" />
        })}
        <line x1="100" y1="100" x2={x} y2={y} stroke={color} strokeWidth="4" strokeLinecap="round" className="medidor-aguja" style={{ transformOrigin: '100px 100px' }} />
        <circle cx="100" cy="100" r="8" fill={color} />
        <circle cx="100" cy="100" r="3" fill="#081726" />
      </svg>
      <div className="-mt-3 text-center">
        <div className="font-display text-4xl leading-none font-bold" style={{ color }}>
          {valor}
        </div>
        {unidad && <div className="mt-1 text-sm text-slate-600">{unidad}</div>}
      </div>
    </div>
  )
}

/** Cien cuadros: `de` de ellos pintados. Sirve para decir "X de cada 100" sin leer números. */
export function Cuadricula100({ de, color, etiqueta, className = '' }: { de: number; color: string; etiqueta: string; className?: string }) {
  return (
    <div className={`grid grid-cols-20 gap-[3px] ${className}`} role="img" aria-label={etiqueta}>
      {Array.from({ length: 100 }, (_, i) => (
        <span key={i} className="aspect-square rounded-[2px]" style={{ background: i < de ? color : 'rgba(255,255,255,0.08)' }} />
      ))}
    </div>
  )
}

/** Avance físico: lo que debía llevar contra lo que lleva. Valores entre 0 y 1 (o 0 y 100). */
export function Avance({ programado, real }: { programado: number | null | undefined; real: number | null | undefined }) {
  if (programado === null || programado === undefined || real === null || real === undefined) return null
  const norm = (v: number) => (v > 1.5 ? v / 100 : v)
  const pr = Math.min(1, norm(programado))
  const re = Math.min(1, norm(real))
  const brecha = pr - re
  const filas = [
    { l: 'Debía llevar', v: pr, c: 'bg-marca-400' },
    { l: 'Lleva', v: re, c: brecha > 0.1 ? 'bg-alto' : brecha > 0.03 ? 'bg-medio' : 'bg-bajo' },
  ]
  return (
    <div className="space-y-2.5">
      {filas.map((f) => (
        <div key={f.l}>
          <div className="flex justify-between text-sm">
            <span className="text-slate-600">{f.l}</span>
            <span className="num font-semibold text-slate-900">{Math.round(100 * f.v)} %</span>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-full bg-white/[0.07]">
            <div className={`barra-crece h-full rounded-full ${f.c}`} style={{ width: `${100 * f.v}%` }} />
          </div>
        </div>
      ))}
      {brecha > 0.03 && <p className="text-sm font-semibold text-alto">Va {Math.round(100 * brecha)} puntos por detrás de lo previsto.</p>}
    </div>
  )
}

/** Línea de tiempo simple entre dos fechas, con la fecha de hoy marcada. */
export function LineaTiempo({ desde, hasta, etiquetaDesde, etiquetaHasta, hoy = new Date() }: { desde: string; hasta: string; etiquetaDesde: string; etiquetaHasta: string; hoy?: Date }) {
  const a = new Date(desde).getTime()
  const b = new Date(hasta).getTime()
  if (!(b > a)) return null
  const p = Math.min(1, Math.max(0, (hoy.getTime() - a) / (b - a)))
  return (
    <div>
      <div className="relative h-3 rounded-full bg-white/[0.07]">
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-senal/60 to-senal" style={{ width: `${100 * p}%` }} />
        <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-noche bg-senal" style={{ left: `${100 * p}%` }} aria-hidden />
      </div>
      <div className="mt-2 flex justify-between text-xs text-slate-600">
        <span>
          <b className="block text-slate-900">{etiquetaDesde}</b>
          {fmtFecha(desde)}
        </span>
        <span className="text-right">
          <b className="block text-slate-900">{etiquetaHasta}</b>
          {fmtFecha(hasta)}
        </span>
      </div>
    </div>
  )
}

/** Etiqueta en forma de píldora para el cartel de una obra (lugar, sector, estado). */
export function Ficha({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-sm text-slate-800 backdrop-blur">
      <span className="text-senal" aria-hidden>
        {icono}
      </span>
      {children}
    </span>
  )
}

/** Cifra corta del cartel de una obra (monto, plazo, fechas). */
export function Cifra({ icono, l, v }: { icono: ReactNode; l: string; v: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-noche/50 px-3 py-2.5 backdrop-blur">
      <dt className="flex items-center gap-1.5 text-xs text-slate-600">
        <span className="text-slate-500" aria-hidden>
          {icono}
        </span>
        {l}
      </dt>
      <dd className="num mt-1 font-display text-lg leading-tight font-semibold text-white">{v}</dd>
    </div>
  )
}
