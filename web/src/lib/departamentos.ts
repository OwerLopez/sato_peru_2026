// Centro aproximado de cada departamento del Perú (longitud, latitud), para ubicar las columnas del mapa 3D.
// Las claves son los nombres que publica la API (mayúsculas, sin tildes).
export const CENTRO_DEPARTAMENTO: Record<string, [number, number]> = {
  AMAZONAS: [-78.05, -5.08],
  ANCASH: [-77.7, -9.4],
  APURIMAC: [-72.9, -14.05],
  AREQUIPA: [-72.5, -15.85],
  AYACUCHO: [-74.0, -13.65],
  CAJAMARCA: [-78.7, -6.45],
  CALLAO: [-77.13, -12.05],
  CUSCO: [-72.1, -13.25],
  HUANCAVELICA: [-75.0, -12.9],
  HUANUCO: [-75.95, -9.55],
  ICA: [-75.55, -14.3],
  JUNIN: [-74.9, -11.55],
  'LA LIBERTAD': [-78.4, -7.95],
  LAMBAYEQUE: [-79.75, -6.4],
  LIMA: [-76.65, -11.85],
  LORETO: [-74.5, -4.2],
  'MADRE DE DIOS': [-70.6, -11.95],
  MOQUEGUA: [-70.85, -16.9],
  PASCO: [-75.3, -10.4],
  PIURA: [-80.35, -5.15],
  PUNO: [-70.1, -14.9],
  'SAN MARTIN': [-76.75, -7.2],
  TACNA: [-70.35, -17.65],
  TUMBES: [-80.45, -3.75],
  UCAYALI: [-73.4, -9.6],
}

/** Normaliza un nombre de departamento (sin tildes, en mayúsculas) para buscar su centro. */
export const claveDepartamento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim()

export const centroDe = (s: string | null | undefined) => (s ? CENTRO_DEPARTAMENTO[claveDepartamento(s)] : undefined)
