/*
  Análisis de píxeles de las hojas de avance de INFOBRAS, sin DOM: lo usan el Web Worker (recorte.worker.ts) y, si el
  navegador no tiene OffscreenCanvas, el hilo principal. Funciones puras, probadas en recorte.test.ts.
*/

export interface Caja {
  x: number
  y: number
  w: number
  h: number
  /** saturación media del bloque: los escaneos en gris (planos, vistas aéreas) dan valores bajos */
  color: number
  /** true si la imagen entera ya es una fotografía (casi sin papel blanco) */
  completa: boolean
}

/** Ancho al que se reduce la hoja para buscar el bloque fotográfico. */
export const ANCHO_ANALISIS = 240

/**
 * Busca el bloque fotográfico más grande en una imagen RGBA de ancho W y alto H (zona densa en color o tonos medios,
 * no papel ni texto). Devuelve la caja en las coordenadas de esa imagen, o null si no hay un bloque usable.
 */
export function analizarPixeles(d: Uint8ClampedArray, W: number, H: number): Caja | null {
  if (!W || !H) return null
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
  if (blanco / (W * H) < 0.06) {
    let s = 0
    for (let i = 0; i < W * H; i++) s += sat[i]
    return { x: 0, y: 0, w: W, h: H, color: s / (W * H), completa: true }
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
      const vecinos = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]
      for (const j of vecinos) {
        if (j < 0 || !densa[j] || visto[j]) continue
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
  return { x: mejor.x0 + 2, y: mejor.y0 + 2, w: bw - 3, h: bh - 3, color: mejor.s / mejor.n, completa: false }
}

/** Los escaneos con poca saturación no sirven de fondo. */
export const esFotoColor = (c: Caja) => c.color > 0.12

/**
 * Huella perceptual dHash de 64 bits a partir de una imagen RGBA de 9 × 8: compara cada píxel con su vecino de la
 * derecha. Dos fotos iguales (aunque cambie el tamaño o la compresión) dan huellas a pocos bits de distancia.
 */
export function dhash(d: Uint8ClampedArray): string {
  if (d.length < 9 * 8 * 4) throw new Error('dhash espera una imagen de 9 × 8')
  const g = new Float32Array(72)
  for (let i = 0; i < 72; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  let hex = ''
  for (let y = 0; y < 8; y++) {
    let byte = 0
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (g[y * 9 + x] > g[y * 9 + x + 1] ? 1 : 0)
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

/** Bits distintos entre dos huellas hexadecimales del mismo largo. */
export function hamming(a: string, b: string): number {
  let n = 0
  for (let i = 0; i < a.length; i += 2) {
    let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16)
    while (x) {
      n += x & 1
      x >>= 1
    }
  }
  return n
}

/** Hasta este número de bits distintos (de 64) se considera la misma foto. */
export const UMBRAL_REPETIDA = 6

/**
 * Fotos que se repiten en meses distintos: para cada índice, el primer mes anterior (en la lista dada, de más nueva a
 * más antigua, el siguiente índice) con una huella casi igual. Una huella muy plana (hoja casi vacía) no se compara.
 */
export function repetidas(items: { mes: string; hash: string | null | undefined }[]): Map<number, string> {
  const out = new Map<number, string>()
  const plano = (h: string) => /^(0+|f+)$/.test(h)
  items.forEach((a, i) => {
    if (!a.hash || plano(a.hash)) return
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]
      if (b.hash && b.mes !== a.mes && !plano(b.hash) && hamming(a.hash, b.hash) <= UMBRAL_REPETIDA) {
        out.set(i, b.mes)
        return
      }
    }
  })
  return out
}
