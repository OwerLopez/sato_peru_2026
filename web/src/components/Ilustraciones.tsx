import type { ReactNode } from 'react'

/*
  Ilustraciones de SATO: escenas de obra pública dibujadas en el mismo trazo (líneas cian de plano, volúmenes en azul
  noche y el amarillo de señalización como acento). Son decorativas: siempre van junto a un texto que dice lo mismo.
*/

const L = '#8cc8f2'
const F = '#152f48'
const F2 = '#1d4a73'
const S = '#f5b700'
const R = '#ff6b5b'
const W = '#eef3f7'
const G = '#3dd598'

export type NombreIlustracion = 'alertas' | 'obras' | 'actores' | 'contrato' | 'ley' | 'acierto' | 'datos' | 'sistema' | 'guia' | 'comparar' | 'buscar' | 'correo' | 'ingreso'

function Base({ children }: { children: ReactNode }) {
  return (
    <>
      <defs>
        <radialGradient id="ilu-halo" cx="50%" cy="55%" r="55%">
          <stop offset="0%" stopColor="#5fa6dc" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#5fa6dc" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="66" rx="74" ry="52" fill="url(#ilu-halo)" />
      <path d="M14 104h132" stroke={L} strokeOpacity=".35" strokeWidth="1.5" strokeLinecap="round" />
      {children}
    </>
  )
}

const ESCENAS: Record<NombreIlustracion, ReactNode> = {
  alertas: (
    <Base>
      {/* cuaderno de obra */}
      <rect x="44" y="30" width="58" height="72" rx="6" fill={F} stroke={L} strokeWidth="2" />
      <rect x="62" y="25" width="22" height="10" rx="3" fill={F2} stroke={L} strokeWidth="2" />
      <path d="M54 50h38M54 60h38M54 70h26M54 80h32" stroke={L} strokeOpacity=".7" strokeWidth="2.4" strokeLinecap="round" />
      {/* señal de alerta */}
      <g className="anim-flotar">
        <path d="M110 46l20 34h-40z" fill={S} stroke="#7a5900" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M110 58v11" stroke="#06111d" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="110" cy="74.5" r="1.9" fill="#06111d" />
      </g>
      {/* casco */}
      <path d="M22 98c0-12 8-20 18-20s18 8 18 20z" fill={S} />
      <path d="M18 99h44" stroke="#d97706" strokeWidth="4" strokeLinecap="round" />
      <path d="M40 78v20" stroke="#d97706" strokeWidth="2.5" />
      <circle className="anim-baliza" cx="128" cy="30" r="4" fill={R} />
    </Base>
  ),
  obras: (
    <Base>
      {/* edificio en construcción */}
      <rect x="86" y="50" width="44" height="54" fill={F} stroke={L} strokeWidth="2" />
      <path d="M86 64h44M86 78h44M86 92h44M101 50v54M115 50v54" stroke={L} strokeOpacity=".45" strokeWidth="1.5" />
      <rect x="104" y="80" width="9" height="10" fill={S} opacity=".85" />
      {/* grúa */}
      <path d="M48 104V22" stroke={S} strokeWidth="4" />
      <path d="M44 104l4-82 4 82" stroke={S} strokeWidth="1.2" fill="none" />
      <g className="anim-grua">
        <path d="M48 24h74" stroke={S} strokeWidth="4" strokeLinecap="round" />
        <path d="M30 24h18" stroke={S} strokeWidth="4" strokeLinecap="round" />
        <rect x="26" y="26" width="10" height="8" fill={F2} stroke={L} />
        <path d="M108 26v22" stroke={L} strokeWidth="1.3" />
        <rect x="101" y="48" width="14" height="8" rx="1.5" fill={F2} stroke={L} strokeWidth="1.5" />
      </g>
      <path d="M40 22l8-8 8 8" stroke={S} strokeWidth="2" fill="none" />
      {/* conos */}
      <path d="M22 104l5-14 5 14z" fill="#ff8a3d" />
      <path d="M24 97h6" stroke={W} strokeWidth="1.6" />
      <path d="M140 104l4-11 4 11z" fill="#ff8a3d" />
    </Base>
  ),
  actores: (
    <Base>
      {/* edificio público */}
      <path d="M38 46l42-20 42 20z" fill={F2} stroke={L} strokeWidth="2" strokeLinejoin="round" />
      <rect x="40" y="46" width="80" height="6" fill={F} stroke={L} strokeWidth="1.5" />
      {[48, 64, 80, 96, 112].map((x) => (
        <rect key={x} x={x - 3.5} y="54" width="7" height="40" fill={F} stroke={L} strokeWidth="1.5" />
      ))}
      <rect x="34" y="94" width="92" height="10" fill={F2} stroke={L} strokeWidth="1.5" />
      <path d="M80 26V12" stroke={L} strokeWidth="1.5" />
      <path d="M80 12h12v4h-12" fill={R} />
      <path d="M80 16h12v4h-12" fill={W} />
      {/* trabajador */}
      <g className="anim-flotar">
        <circle cx="140" cy="74" r="7" fill="#c98a5e" />
        <path d="M131 72a9 9 0 0 1 18 0z" fill={S} />
        <path d="M128 104c0-14 5-20 12-20s12 6 12 20z" fill="#f59e0b" />
        <path d="M130 94h20" stroke={W} strokeWidth="2" />
      </g>
    </Base>
  ),
  contrato: (
    <Base>
      <rect x="40" y="22" width="60" height="78" rx="5" fill={F} stroke={L} strokeWidth="2" transform="rotate(-6 70 60)" />
      <rect x="56" y="26" width="60" height="78" rx="5" fill={F2} stroke={L} strokeWidth="2" />
      <path d="M66 42h40M66 52h40M66 62h28" stroke={L} strokeOpacity=".7" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M68 86c6-8 10 4 16-4s8 6 14-2" stroke={S} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <g className="anim-flotar">
        <circle cx="122" cy="84" r="14" fill={G} />
        <path d="M115 84l5 5 9-10" stroke="#06111d" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M118 30l16 16-26 26-8 2 2-8z" fill={S} stroke="#7a5900" strokeWidth="1.2" />
    </Base>
  ),
  ley: (
    <Base>
      {/* libro */}
      <path d="M26 100V64q20-6 32 2v38q-12-8-32-4z" fill={F2} stroke={L} strokeWidth="1.8" />
      <path d="M90 100V64q-20-6-32 2v38q12-8 32-4z" fill={F} stroke={L} strokeWidth="1.8" />
      {/* balanza */}
      <g className="anim-flotar">
        <path d="M118 30v66M104 98h28" stroke={S} strokeWidth="3.2" strokeLinecap="round" />
        <path d="M96 38h44" stroke={S} strokeWidth="3" strokeLinecap="round" />
        <path d="M96 38l-8 18h16zM140 38l-8 18h16z" fill="none" stroke={L} strokeWidth="1.4" />
        <path d="M86 56a10 4 0 0 0 20 0zM130 56a10 4 0 0 0 20 0z" fill={S} />
        <circle cx="118" cy="28" r="4" fill={S} />
      </g>
    </Base>
  ),
  acierto: (
    <Base>
      <circle cx="62" cy="62" r="36" fill={F} stroke={L} strokeWidth="2" />
      <circle cx="62" cy="62" r="24" fill="none" stroke={L} strokeOpacity=".7" strokeWidth="2" />
      <circle cx="62" cy="62" r="12" fill={R} />
      <circle cx="62" cy="62" r="4" fill={W} />
      <g className="anim-flotar">
        <path d="M64 60l40-30" stroke={S} strokeWidth="3" strokeLinecap="round" />
        <path d="M104 30l2-10M104 30l10 0" stroke={S} strokeWidth="3" strokeLinecap="round" />
      </g>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={108 + i * 10} y={96 - (i + 1) * 11} width="7" height={(i + 1) * 11} rx="1.5" fill={i === 3 ? S : F2} stroke={L} strokeWidth="1.2" />
      ))}
    </Base>
  ),
  datos: (
    <Base>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <ellipse cx="44" cy={36 + i * 22} rx="22" ry="7" fill={i === 0 ? F2 : F} stroke={L} strokeWidth="1.8" />
          <path d={`M22 ${36 + i * 22}v14a22 7 0 0 0 44 0v-14`} fill={F} stroke={L} strokeWidth="1.8" />
        </g>
      ))}
      <path className="anim-flujo" d="M70 50c20 0 20 20 40 20" stroke={S} strokeWidth="2" fill="none" />
      <path className="anim-flujo" d="M70 80c16 0 22-10 40-10" stroke={L} strokeWidth="2" fill="none" />
      <rect x="108" y="48" width="38" height="44" rx="5" fill={F2} stroke={L} strokeWidth="2" />
      <path d="M116 82l8-10 7 6 8-14" stroke={S} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Base>
  ),
  sistema: (
    <Base>
      <rect x="30" y="24" width="100" height="66" rx="7" fill={F} stroke={L} strokeWidth="2" />
      <path d="M70 90l-6 12h32l-6-12" fill={F2} stroke={L} strokeWidth="1.6" />
      <path d="M50 70a30 30 0 0 1 60 0" stroke={F2} strokeWidth="8" fill="none" />
      <path d="M50 70a30 30 0 0 1 42-27" stroke={G} strokeWidth="8" fill="none" />
      <g className="anim-grua" style={{ transformOrigin: '80px 70px', transformBox: 'view-box' }}>
        <path d="M80 70l16-18" stroke={S} strokeWidth="3" strokeLinecap="round" />
      </g>
      <circle cx="80" cy="70" r="4" fill={S} />
      <circle className="anim-baliza" cx="120" cy="34" r="3.5" fill={G} />
    </Base>
  ),
  guia: (
    <Base>
      <path d="M30 34l30-10 30 10 30-10v66l-30 10-30-10-30 10z" fill={F} stroke={L} strokeWidth="2" strokeLinejoin="round" />
      <path d="M60 24v66M90 34v66" stroke={L} strokeOpacity=".5" strokeWidth="1.5" />
      <path className="anim-flujo" d="M40 80c12-20 28 4 40-14s22-10 30-28" stroke={S} strokeWidth="2.2" fill="none" />
      <g className="anim-flotar">
        <path d="M110 30c-7 0-12 5-12 12 0 9 12 20 12 20s12-11 12-20c0-7-5-12-12-12z" fill={R} />
        <circle cx="110" cy="42" r="4.5" fill={W} />
      </g>
      <circle cx="136" cy="88" r="12" fill={F2} stroke={L} strokeWidth="1.8" />
      <path d="M136 79l3 9-3 9-3-9z" fill={S} />
    </Base>
  ),
  comparar: (
    <Base>
      {[
        [34, 40, F2],
        [56, 62, S],
        [78, 30, F2],
        [100, 74, R],
        [122, 50, F2],
      ].map(([x, h, c]) => (
        <rect key={x as number} x={x as number} y={104 - (h as number)} width="16" height={h as number} rx="2.5" fill={c as string} stroke={L} strokeWidth="1.4" />
      ))}
      <path d="M26 46h112" stroke={W} strokeOpacity=".5" strokeWidth="1.5" strokeDasharray="5 4" />
    </Base>
  ),
  buscar: (
    <Base>
      <rect x="26" y="26" width="90" height="70" rx="6" fill={F} stroke={L} strokeWidth="2" />
      <path d="M26 50h90M26 74h90M56 26v70M86 26v70" stroke={L} strokeOpacity=".3" strokeWidth="1.3" />
      <circle cx="46" cy="40" r="3.5" fill={R} />
      <circle cx="98" cy="62" r="3.5" fill={S} />
      <circle cx="70" cy="86" r="3.5" fill={G} />
      <g className="anim-flotar">
        <circle cx="104" cy="60" r="20" fill="rgba(140,200,242,0.12)" stroke={S} strokeWidth="4" />
        <path d="M118 74l18 18" stroke={S} strokeWidth="6" strokeLinecap="round" />
      </g>
    </Base>
  ),
  correo: (
    <Base>
      <rect x="28" y="40" width="88" height="58" rx="6" fill={F} stroke={L} strokeWidth="2" />
      <path d="M28 44l44 30 44-30" stroke={L} strokeWidth="2" fill="none" strokeLinejoin="round" />
      <g className="anim-flotar">
        <path d="M128 30a14 14 0 0 0-14 14v12l-5 7h38l-5-7v-12a14 14 0 0 0-14-14z" fill={S} />
        <circle cx="128" cy="67" r="4" fill={S} />
        <circle className="anim-baliza" cx="140" cy="30" r="5" fill={R} />
      </g>
    </Base>
  ),
  ingreso: (
    <Base>
      <rect x="44" y="50" width="56" height="50" rx="6" fill={F} stroke={L} strokeWidth="2" />
      <path d="M56 50V38a16 16 0 0 1 32 0v12" stroke={S} strokeWidth="5" fill="none" />
      <circle cx="72" cy="72" r="6" fill={S} />
      <path d="M72 76v10" stroke={S} strokeWidth="4" strokeLinecap="round" />
      <g className="anim-flotar">
        <path d="M110 92c0-12 8-20 18-20s18 8 18 20z" fill={S} />
        <path d="M106 93h44" stroke="#d97706" strokeWidth="4" strokeLinecap="round" />
      </g>
    </Base>
  ),
}

export function Ilustracion({ nombre, className = '' }: { nombre: NombreIlustracion; className?: string }) {
  return (
    <svg viewBox="0 0 160 120" className={`ilustracion ${className}`} aria-hidden focusable="false">
      {ESCENAS[nombre]}
    </svg>
  )
}
