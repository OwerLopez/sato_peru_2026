import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { api, qs, type Nivel } from '../api'
import type { ObraPunto } from '../components/Peru3D'

/** Verdadero en pantallas anchas (1280 px o más), donde el mapa 3D pasa a ser el fondo de la página. */
export function useEsAncho() {
  const consulta = '(min-width: 1280px)'
  const [ancho, setAncho] = useState(() => window.matchMedia(consulta).matches)
  useEffect(() => {
    const m = window.matchMedia(consulta)
    const f = () => setAncho(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return ancho
}

/** Obras con coordenadas de ambas fuentes (cuaderno digital e INFOBRAS), listas para el mapa. */
export function usePuntos(departamento: string | null) {
  const p = { departamento }
  const mc = useQuery({
    queryKey: ['mapa-c', departamento],
    queryFn: () => api<{ cuaderno_id: string; denominacion: string; latitud: number; longitud: number; nivel: Nivel; score: number }[]>(`/obras/mapa${qs(p)}`),
  })
  const mk = useQuery({
    queryKey: ['mapa-k', departamento],
    queryFn: () => api<{ codigo_infobras: string; nombre: string; latitud: number; longitud: number; nivel: Nivel; score: number }[]>(`/cartera/mapa${qs(p)}`),
  })
  return useMemo<ObraPunto[]>(
    () => [
      ...(mk.data ?? []).map((x) => ({ id: x.codigo_infobras, nombre: x.nombre, lat: x.latitud, lon: x.longitud, nivel: x.nivel, score: x.score, tipo: 'cartera' as const })),
      ...(mc.data ?? []).map((x) => ({ id: x.cuaderno_id, nombre: x.denominacion, lat: x.latitud, lon: x.longitud, nivel: x.nivel, score: x.score, tipo: 'cuaderno' as const })),
    ],
    [mc.data, mk.data],
  )
}

/** Activa el modo en que el mapa es el fondo y lo oscurece a medida que se baja por la página. */
export function useModoMapa(activo: boolean) {
  useEffect(() => {
    if (!activo) return
    document.body.classList.add('modo-mapa')
    const velo = () => document.documentElement.style.setProperty('--velo', String(Math.min(0.9, window.scrollY / (window.innerHeight * 0.55))))
    velo()
    window.addEventListener('scroll', velo, { passive: true })
    return () => {
      document.body.classList.remove('modo-mapa')
      window.removeEventListener('scroll', velo)
      document.documentElement.style.removeProperty('--velo')
    }
  }, [activo])
}
