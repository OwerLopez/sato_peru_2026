import { describe, expect, it } from 'vitest'
import { ventanaAlerta } from './ventana'

describe('ventana de alerta', () => {
  it('conserva el último día y vence al día siguiente', () => {
    expect(ventanaAlerta('2026-08-31', 60, '2026-10-30')).toEqual({ hasta: '2026-10-30', vigente: true })
    expect(ventanaAlerta('2026-08-31', 60, '2026-10-31')).toEqual({ hasta: '2026-10-30', vigente: false })
  })
  it('exige fecha y horizonte válidos y no activa cortes futuros', () => {
    expect(ventanaAlerta('2026-02-31', 60, '2026-02-01')).toBeNull()
    expect(ventanaAlerta('2026-08-31', null, '2026-09-01')).toBeNull()
    expect(ventanaAlerta('2026-08-31', 60, '2026-08-30')?.vigente).toBe(false)
  })
})
