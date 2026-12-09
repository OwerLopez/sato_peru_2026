import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { ESTATICO } from '../estatico'
import { ANCHO_ANALISIS, analizarPixeles, dhash, esFotoColor } from './recorte'

/*
  Fotos de avance que cada entidad reporta a INFOBRAS (Contraloría General de la República).
  La mayoría llegan como una hoja escaneada del «panel fotográfico» del informe mensual: fotos pegadas en un A4 con
  sellos y firmas. Para usarlas de fondo se busca, dentro de la hoja, el bloque que es fotografía a color y se recorta;
  la hoja completa se sigue mostrando en la galería, siempre con su fuente.
*/

export interface FotoInfobras {
  mes: string
  url: string
}
export interface FotosInfobras {
  fotos: FotoInfobras[]
  total: number
  ficha: string
  disponible: boolean
  fuente?: string
}

export const CREDITO_INFOBRAS = 'Contraloría General de la República · INFOBRAS'

export function useFotosInfobras(codigo: string | null | undefined) {
  return useQuery({
    queryKey: ['infobras-fotos', codigo],
    queryFn: () => api<FotosInfobras>(`/cartera/${codigo}/fotos`),
    enabled: !!codigo && /^\d+$/.test(codigo) && !ESTATICO,
    staleTime: 24 * 3600_000,
    retry: false,
  })
}

export interface Recorte {
  /** Imagen lista para mostrar (el bloque fotográfico, o la imagen completa si ya era una foto). */
  src: string
  /** true si es una fotografía a color usable de fondo; false si es un plano, una vista aérea gris o texto. */
  esFoto: boolean
  /** Huella perceptual dHash (16 hex) para detectar la misma foto reportada en meses distintos. */
  hash: string | null
}

const cache = new Map<string, Promise<Recorte | null>>()

// ---------------------------------------------------------------- en un Web Worker (fuera del hilo principal)
interface RespuestaWorker {
  id: number
  ok: boolean
  blob?: Blob | null
  esFoto?: boolean
  hash?: string | null
}
let worker: Worker | null | undefined
const pendientes = new Map<number, (r: RespuestaWorker) => void>()
let sec = 0

function obtenerWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    worker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' ? new Worker(new URL('./recorte.worker.ts', import.meta.url), { type: 'module' }) : null
  } catch {
    worker = null
  }
  if (worker) {
    worker.onmessage = (e: MessageEvent<RespuestaWorker>) => {
      pendientes.get(e.data.id)?.(e.data)
      pendientes.delete(e.data.id)
    }
    worker.onerror = () => {
      // si el worker falla al cargar, todo lo pendiente pasa al hilo principal
      worker?.terminate()
      worker = null
      for (const [id, fin] of pendientes) fin({ id, ok: false })
      pendientes.clear()
    }
  }
  return worker
}

function enWorker(w: Worker, url: string): Promise<RespuestaWorker> {
  return new Promise((ok) => {
    const id = ++sec
    pendientes.set(id, ok)
    w.postMessage({ id, url })
  })
}

// ---------------------------------------------------------------- respaldo en el hilo principal
function cargar(url: string) {
  return new Promise<HTMLImageElement>((ok, mal) => {
    const im = new Image()
    im.crossOrigin = 'anonymous' // INFOBRAS sirve las imágenes con CORS abierto: se pueden leer en un canvas
    im.decoding = 'async'
    im.onload = () => ok(im)
    im.onerror = mal
    im.src = url
  })
}

function lienzo(w: number, h: number) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  return cv
}

function huella(im: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const cx = lienzo(9, 8).getContext('2d', { willReadFrequently: true })
  if (!cx) return null
  cx.drawImage(im, x, y, w, h, 0, 0, 9, 8)
  return dhash(cx.getImageData(0, 0, 9, 8).data)
}

async function enHiloPrincipal(url: string): Promise<Recorte | null> {
  const im = await cargar(url)
  const W = ANCHO_ANALISIS
  const H = Math.round((im.naturalHeight * W) / im.naturalWidth)
  const cx = lienzo(W, H).getContext('2d', { willReadFrequently: true })
  if (!cx || !H) return { src: url, esFoto: false, hash: null }
  cx.drawImage(im, 0, 0, W, H)
  const z = analizarPixeles(cx.getImageData(0, 0, W, H).data, W, H)
  const toda = () => huella(im, 0, 0, im.naturalWidth, im.naturalHeight)
  if (!z) return { src: url, esFoto: false, hash: toda() }
  const esFoto = esFotoColor(z)
  if (z.completa) return { src: url, esFoto, hash: toda() }
  const k = im.naturalWidth / W
  const x = Math.round(z.x * k), y = Math.round(z.y * k), w = Math.round(z.w * k), h = Math.round(z.h * k)
  const escala = Math.min(1, 1600 / w)
  const cv = lienzo(Math.round(w * escala), Math.round(h * escala))
  cv.getContext('2d')?.drawImage(im, x, y, w, h, 0, 0, cv.width, cv.height)
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.86))
  return { src: blob ? URL.createObjectURL(blob) : url, esFoto, hash: huella(im, x, y, w, h) }
}

async function procesar(url: string): Promise<Recorte | null> {
  const w = obtenerWorker()
  if (w) {
    const r = await enWorker(w, url)
    if (r.ok) return { src: r.blob ? URL.createObjectURL(r.blob) : url, esFoto: !!r.esFoto, hash: r.hash ?? null }
  }
  return enHiloPrincipal(url)
}

/** Recorta (una sola vez por imagen) el bloque fotográfico de una hoja de INFOBRAS. */
export function recortar(url: string) {
  let p = cache.get(url)
  if (!p) {
    p = procesar(url).catch(() => null)
    cache.set(url, p)
  }
  return p
}

export function useRecorte(url: string | null | undefined) {
  const [r, setR] = useState<{ url: string; v: Recorte | null } | null>(null)
  useEffect(() => {
    if (!url) return
    let vivo = true
    recortar(url).then((v) => vivo && setR({ url, v }))
    return () => {
      vivo = false
    }
  }, [url])
  return url && r?.url === url ? r.v : undefined
}

/** Primera foto a color usable de fondo entre las más recientes (se revisan en orden, una a una). */
export function useFondoInfobras(codigo: string | null | undefined, maximo = 8) {
  const q = useFotosInfobras(codigo)
  const [fondo, setFondo] = useState<{ codigo: string; foto: FotoInfobras; src: string } | null>(null)
  useEffect(() => {
    const lista = q.data?.fotos.slice(0, maximo) ?? []
    if (!codigo || !lista.length) return
    let vivo = true
    ;(async () => {
      for (const f of lista) {
        const r = await recortar(f.url)
        if (!vivo) return
        if (r?.esFoto) {
          setFondo({ codigo, foto: f, src: r.src })
          return
        }
      }
    })()
    return () => {
      vivo = false
    }
  }, [q.data, codigo, maximo])
  return { datos: q.data, fondo: fondo?.codigo === codigo ? fondo : null, cargando: q.isLoading }
}

/** Recortes de varias hojas a la vez (se resuelven de a uno; el mapa crece a medida que llegan). */
export function useRecortes(urls: string[]) {
  const [listos, setListos] = useState<Map<string, Recorte | null>>(new Map())
  const clave = urls.join('|')
  useEffect(() => {
    let vivo = true
    for (const u of clave ? clave.split('|') : [])
      recortar(u).then((v) => vivo && setListos((m) => (m.has(u) ? m : new Map(m).set(u, v))))
    return () => {
      vivo = false
    }
  }, [clave])
  return listos
}
