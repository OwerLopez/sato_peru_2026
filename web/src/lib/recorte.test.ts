import { describe, expect, it } from 'vitest'
import { analizarPixeles, dhash, esFotoColor, hamming, repetidas, UMBRAL_REPETIDA } from './recorte'

/** Imagen RGBA de prueba: fondo de papel blanco con un rectángulo de «foto» a color. */
function hoja(W: number, H: number, rect?: { x: number; y: number; w: number; h: number }, color = [40, 140, 60]) {
  const d = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      const dentro = rect && x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h
      const [r, g, b] = dentro ? color : [250, 250, 250]
      d[i] = r
      d[i + 1] = g
      d[i + 2] = b
      d[i + 3] = 255
    }
  return d
}

describe('analizarPixeles', () => {
  it('encuentra el bloque fotográfico pegado en la hoja', () => {
    const c = analizarPixeles(hoja(240, 340, { x: 30, y: 60, w: 180, h: 130 }), 240, 340)
    expect(c).not.toBeNull()
    expect(c!.completa).toBe(false)
    expect(Math.abs(c!.x - 30)).toBeLessThanOrEqual(6)
    expect(Math.abs(c!.y - 60)).toBeLessThanOrEqual(6)
    expect(Math.abs(c!.w - 180)).toBeLessThanOrEqual(10)
    expect(Math.abs(c!.h - 130)).toBeLessThanOrEqual(10)
    expect(esFotoColor(c!)).toBe(true)
  })

  it('una foto sin papel se usa completa', () => {
    const c = analizarPixeles(hoja(240, 180, { x: 0, y: 0, w: 240, h: 180 }), 240, 180)
    expect(c?.completa).toBe(true)
  })

  it('una hoja en blanco o de solo texto no tiene bloque', () => {
    expect(analizarPixeles(hoja(240, 340), 240, 340)).toBeNull()
  })

  it('un escaneo en gris no sirve de fondo', () => {
    const c = analizarPixeles(hoja(240, 340, { x: 30, y: 60, w: 180, h: 130 }, [110, 110, 110]), 240, 340)
    expect(c && esFotoColor(c)).toBe(false)
  })
})

describe('dHash y repetidas', () => {
  const degradado = (inv = false) => {
    const d = new Uint8ClampedArray(9 * 8 * 4)
    for (let i = 0; i < 72; i++) {
      const v = ((i % 9) * 28 + Math.floor(i / 9) * 5) % 256
      d.fill(inv ? 255 - v : v, i * 4, i * 4 + 3)
      d[i * 4 + 3] = 255
    }
    return d
  }

  it('la huella tiene 64 bits y es estable', () => {
    expect(dhash(degradado())).toHaveLength(16)
    expect(dhash(degradado())).toBe(dhash(degradado()))
  })

  it('una imagen invertida queda lejos', () => {
    expect(hamming(dhash(degradado()), dhash(degradado(true)))).toBeGreaterThan(UMBRAL_REPETIDA)
  })

  it('hamming cuenta bits distintos', () => {
    expect(hamming('00', 'ff')).toBe(8)
    expect(hamming('0f0f', '0f0e')).toBe(1)
  })

  it('marca la foto repetida con el mes en que apareció antes', () => {
    const m = repetidas([
      { mes: 'MAR 2026', hash: 'a1b2c3d4e5f60718' },
      { mes: 'FEB 2026', hash: '0f1e2d3c4b5a6978' },
      { mes: 'ENE 2026', hash: 'a1b2c3d4e5f60719' },
    ])
    expect(m.get(0)).toBe('ENE 2026')
    expect(m.has(1)).toBe(false)
  })

  it('no compara hojas vacías ni fotos del mismo mes', () => {
    const m = repetidas([
      { mes: 'MAR 2026', hash: '0000000000000000' },
      { mes: 'FEB 2026', hash: '0000000000000000' },
      { mes: 'ENE 2026', hash: 'a1b2c3d4e5f60718' },
      { mes: 'ENE 2026', hash: 'a1b2c3d4e5f60718' },
    ])
    expect(m.size).toBe(0)
  })
})
