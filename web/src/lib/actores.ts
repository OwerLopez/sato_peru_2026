import { CircleCheck, CircleDashed, CircleMinus, TriangleAlert } from 'lucide-react'

export type TipoActor = 'entidad' | 'contratista'
export type Clasificacion = 'MEJOR' | 'SIMILAR' | 'PEOR' | 'INSUFICIENTE'

export interface PerfilActor {
  tipo: TipoActor
  clave: string
  nombre: string
  nombres_distintos: number
  departamento: string | null
  departamentos: number
  obras: number
  activas: number
  activas_riesgo_alto: number
  con_resultado: number
  retrasos: number
  tasa: number | null
  tasa_ajustada: number
  ic_inf: number | null
  ic_sup: number | null
  tasa_nacional: number
  sobreplazo_mediano: number | null
  paralizadas: number
  monto_total: number | null
  primer_inicio: string | null
  ultimo_inicio: string | null
  clasificacion: Clasificacion
}

export const TIPO_TEXTO: Record<TipoActor, { singular: string; plural: string; clave: string }> = {
  entidad: { singular: 'Entidad contratante', plural: 'Entidades contratantes', clave: 'Código de entidad' },
  contratista: { singular: 'Contratista', plural: 'Contratistas', clave: 'RUC' },
}

export const CLASIFICACION: Record<Clasificacion, { texto: string; corto: string; clase: string; icono: typeof CircleCheck }> = {
  MEJOR: { texto: 'Menos retrasos que el promedio nacional', corto: 'Mejor que el promedio', clase: 'bg-bajo-suave text-bajo ring-bajo/25', icono: CircleCheck },
  SIMILAR: { texto: 'Similar al promedio nacional', corto: 'Similar al promedio', clase: 'bg-slate-100 text-slate-700 ring-slate-300', icono: CircleMinus },
  PEOR: { texto: 'Más retrasos que el promedio nacional', corto: 'Peor que el promedio', clase: 'bg-alto-suave text-alto ring-alto/25', icono: TriangleAlert },
  INSUFICIENTE: { texto: 'Historial insuficiente para comparar (menos de 5 obras con resultado)', corto: 'Historial insuficiente', clase: 'bg-white text-slate-600 ring-slate-300', icono: CircleDashed },
}
