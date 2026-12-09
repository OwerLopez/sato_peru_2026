import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { ESTATICO } from '../estatico'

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
}

const cache = new Map<string, Promise<Recorte | null>>()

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

/** Busca el bloque fotográfico más grande de la hoja (zona densa en color o en tonos medios, no papel ni texto). */
function analizar(im: HTMLImageElement): { x: number; y: number; w: number; h: number; color: number } | null {
  const W = 240
  const H = Math.round((im.naturalHeight * W) / im.naturalWidth)
  if (!H) return null
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const cx = cv.getContext('2d', { willReadFrequently: true })
  if (!cx) return null
  cx.drawImage(im, 0, 0, W, H)
  const d = cx.getImageData(0, 0, W, H).data
  const foto = new Uint8Array(W * H)
  const sat = new Float32Array(W * H)
  let blanco = 0
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat[i] = mx ? (mx - mn) / mx : 0
    foto[i] = lum < 205 || sat[i] > 0.2 ? 1 : 0
    if (lum > 235) blanco++
  }
  // si casi no hay papel blanco, la imagen ya es una fotografía
  if (blanco / (W * H) < 0.06) {
    let s = 0
    for (let i = 0; i < W * H; i++) s += sat[i]
    return { x: 0, y: 0, w: im.naturalWidth, h: im.naturalHeight, color: s / (W * H) }
  }
  // densidad en una ventana de 7 × 7 con imagen integral
  const I = new Float32Array((W + 1) * (H + 1))
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) I[(y + 1) * (W + 1) + x + 1] = foto[y * W + x] + I[y * (W + 1) + x + 1] + I[(y + 1) * (W + 1) + x] - I[y * (W + 1) + x]
  const densa = new Uint8Array(W * H)
  const r = 3
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1), x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1)
      const s = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]
      densa[y * W + x] = s / ((y1 - y0) * (x1 - x0)) > 0.82 ? 1 : 0
    }
  // componente conexa más grande
  const visto = new Uint8Array(W * H)
  const cola = new Int32Array(W * H)
  let mejor: { n: number; x0: number; y0: number; x1: number; y1: number; s: number } | null = null
  for (let i0 = 0; i0 < W * H; i0++) {
    if (!densa[i0] || visto[i0]) continue
    let ini = 0, fin = 0, n = 0, s = 0
    let x0 = W, y0 = H, x1 = 0, y1 = 0
    cola[fin++] = i0
    visto[i0] = 1
    while (ini < fin) {
      const i = cola[ini++]
      const x = i % W, y = (i / W) | 0
      n++
      s += sat[i]
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (j < 0 || j >= W * H || visto[j] || !densa[j]) continue
        if ((j === i - 1 && x === 0) || (j === i + 1 && x === W - 1)) continue
        visto[j] = 1
        cola[fin++] = j
      }
    }
    if (!mejor || n > mejor.n) mejor = { n, x0, y0, x1, y1, s }
  }
  if (!mejor) return null
  const bw = mejor.x1 - mejor.x0 + 1
  const bh = mejor.y1 - mejor.y0 + 1
  const util = mejor.n >= 0.05 * W * H && bw / bh > 0.4 && bw / bh < 2.8 && mejor.n / (bw * bh) > 0.6
  if (!util) return null
  const k = im.naturalWidth / W
  return {
    x: Math.round((mejor.x0 + 2) * k),
    y: Math.round((mejor.y0 + 2) * k),
    w: Math.round((bw - 3) * k),
    h: Math.round((bh - 3) * k),
    color: mejor.s / mejor.n,
  }
}

async function procesar(url: string): Promise<Recorte | null> {
  const im = await cargar(url)
  const z = analizar(im)
  if (!z) return { src: url, esFoto: false }
  const esFoto = z.color > 0.12 // los escaneos en gris (planos, vistas aéreas) no sirven de fondo
  if (z.x === 0 && z.y === 0 && z.w === im.naturalWidth) return { src: url, esFoto }
  const escala = Math.min(1, 1600 / z.w)
  const cv = document.createElement('canvas')
  cv.width = Math.round(z.w * escala)
  cv.height = Math.round(z.h * escala)
  cv.getContext('2d')?.drawImage(im, z.x, z.y, z.w, z.h, 0, 0, cv.width, cv.height)
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.86))
  return { src: blob ? URL.createObjectURL(blob) : url, esFoto }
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
