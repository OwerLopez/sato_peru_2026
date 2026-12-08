// Paleta de los gráficos (coincide con los tokens de index.css: "plano y señal").
// Nivel de riesgo: colores de estado, reservados para ALTO / MEDIO / BAJO.
export const COLOR_NIVEL = { ALTO: '#b42318', MEDIO: '#c4570f', BAJO: '#0e8a55' } as const
// Series categóricas (orden fijo): azul plano, tinta y ocre de señal oscurecido. Las tres parejas se distinguen en
// protanopia y deuteranopia por luminosidad; la tercera se usa con trazo discontinuo o etiqueta.
export const SERIE = ['#2c6ba6', '#0f2a44', '#b8860b'] as const
export const COLORES = {
  marca: '#1f5f99',
  marcaOscuro: '#153f68',
  marcaClaro: '#b3cce4',
  tinta: '#0f2a44',
  senal: '#f5b700',
  gris: '#8a978f',
  grisClaro: '#cdd3cf',
  rejilla: '#e3e7e4',
} as const
