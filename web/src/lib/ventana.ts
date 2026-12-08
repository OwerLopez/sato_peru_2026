const fechaLima = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' })

export function ventanaAlerta(corte: string | null | undefined, horizonte: number | null | undefined, hoy = fechaLima.format(new Date())) {
  if (!corte || !horizonte || !Number.isSafeInteger(horizonte) || horizonte < 1 || horizonte > 3650) return null
  const fin = new Date(corte + 'T00:00:00Z')
  if (!Number.isFinite(fin.getTime()) || fin.toISOString().slice(0, 10) !== corte) return null
  fin.setUTCDate(fin.getUTCDate() + horizonte)
  const hasta = fin.toISOString().slice(0, 10)
  return { hasta, vigente: hoy >= corte && hoy <= hasta }
}
