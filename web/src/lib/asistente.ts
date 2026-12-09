// Utilidades del asistente compartidas por la página, la ficha de obra y la mascota Amauta
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'

export interface EstadoAsistente {
  disponible: boolean
  detalle?: string
  proveedor?: 'gemini' | 'local'
  cuota_diaria_por_ip?: number
  modelo?: { modelo: string; cuantizacion?: string; dispositivo?: string; proveedor?: string }
}

/** Texto honesto sobre dónde se procesa la pregunta según el proveedor configurado en el servidor. */
export function textoPrivacidad(e?: EstadoAsistente) {
  return e?.proveedor === 'gemini'
    ? 'La redacción la hace Gemini (Google): la pregunta y los fragmentos citados se envían a ese servicio. No escriba datos personales.'
    : 'Funciona con un modelo de lenguaje local: las preguntas no salen del servidor.'
}

export function useEstadoAsistente() {
  return useQuery({ queryKey: ['asistente-estado'], queryFn: () => api<EstadoAsistente>('/asistente/estado'), staleTime: 60_000 })
}
