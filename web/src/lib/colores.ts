// Paleta de los gráficos (coincide con los tokens de index.css: "sala de control de obra").
// Nivel de riesgo: colores de estado, reservados para ALTO / MEDIO / BAJO y legibles sobre la noche de plano.
export const COLOR_NIVEL = { ALTO: '#ff6b5b', MEDIO: '#ffa94d', BAJO: '#3dd598' } as const
// Series categóricas (orden fijo): cian de plano, amarillo de señal y lila. Se distinguen por luminosidad y tono en
// protanopia y deuteranopia; la tercera se usa además con trazo discontinuo o etiqueta.
export const SERIE = ['#5fa6dc', '#f5b700', '#c4a3ff'] as const
export const COLORES = {
  marca: '#5fa6dc',
  marcaOscuro: '#2f6a9c',
  marcaClaro: '#a9d7f6',
  tinta: '#eef3f7',
  senal: '#f5b700',
  gris: '#6f849a',
  grisClaro: '#2f5070',
  rejilla: '#1d3853',
  panel: '#0f2438',
  noche: '#06111d',
} as const
