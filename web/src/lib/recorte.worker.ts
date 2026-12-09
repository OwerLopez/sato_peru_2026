/// <reference lib="webworker" />
/*
  Web Worker: descarga la hoja de INFOBRAS, busca el bloque fotográfico, lo recorta y calcula su huella dHash, todo
  fuera del hilo principal (OffscreenCanvas + createImageBitmap). Responde { id, blob | null, esFoto, hash }.
  blob = null quiere decir «use la imagen original» (ya era una foto o no hubo un bloque usable).
*/
import { ANCHO_ANALISIS, analizarPixeles, dhash, esFotoColor } from './recorte'

interface Pedido {
  id: number
  url: string
}

function huella(bmp: ImageBitmap, sx: number, sy: number, sw: number, sh: number): string | null {
  const c = new OffscreenCanvas(9, 8).getContext('2d', { willReadFrequently: true })
  if (!c) return null
  c.drawImage(bmp, sx, sy, sw, sh, 0, 0, 9, 8)
  return dhash(c.getImageData(0, 0, 9, 8).data)
}

async function procesar({ url }: Pedido) {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const bmp = await createImageBitmap(await res.blob())
  try {
    const W = ANCHO_ANALISIS
    const H = Math.round((bmp.height * W) / bmp.width)
    const cx = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })
    if (!cx || !H) return { blob: null, esFoto: false, hash: null }
    cx.drawImage(bmp, 0, 0, W, H)
    const caja = analizarPixeles(cx.getImageData(0, 0, W, H).data, W, H)
    if (!caja) return { blob: null, esFoto: false, hash: huella(bmp, 0, 0, bmp.width, bmp.height) }
    const esFoto = esFotoColor(caja)
    if (caja.completa) return { blob: null, esFoto, hash: huella(bmp, 0, 0, bmp.width, bmp.height) }
    const k = bmp.width / W
    const x = Math.round(caja.x * k), y = Math.round(caja.y * k), w = Math.round(caja.w * k), h = Math.round(caja.h * k)
    const escala = Math.min(1, 1600 / w)
    const cv = new OffscreenCanvas(Math.round(w * escala), Math.round(h * escala))
    cv.getContext('2d')?.drawImage(bmp, x, y, w, h, 0, 0, cv.width, cv.height)
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.86 })
    return { blob, esFoto, hash: huella(bmp, x, y, w, h) }
  } finally {
    bmp.close()
  }
}

self.onmessage = async (e: MessageEvent<Pedido>) => {
  try {
    self.postMessage({ id: e.data.id, ok: true, ...(await procesar(e.data)) })
  } catch (err) {
    self.postMessage({ id: e.data.id, ok: false, error: String(err) })
  }
}
