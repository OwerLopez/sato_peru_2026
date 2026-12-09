/*
  Fotografías reales de obras y lugares de Arequipa que aparecen en los datos de SATO.
  Todas vienen de Wikimedia Commons con licencia libre (dominio público o Creative Commons);
  cada una conserva su autor, su licencia y el enlace a su página de origen, que se muestran junto a la foto.
  `obras` son códigos INFOBRAS de la cartera a los que la foto corresponde (la obra misma o el lugar donde se ejecuta).
*/

export interface Foto {
  archivo: string
  titulo: string
  lugar: string
  /** Qué muestra exactamente la foto: la obra, o el lugar donde se ejecuta. */
  muestra: 'obra' | 'lugar'
  obras: string[]
  autor: string
  licencia: string
  origen: string
  /** Encuadre (object-position) cuando lo importante no está al centro. */
  encuadre?: string
}

const COMMONS = 'https://commons.wikimedia.org/wiki/File:'

export const FOTOS: Foto[] = [
  {
    archivo: 'goyeneche',
    titulo: 'Hospital Goyeneche',
    lugar: 'Cercado de Arequipa',
    muestra: 'obra',
    obras: ['73718'],
    autor: 'Autor desconocido (postal antigua)',
    licencia: 'Dominio público',
    origen: `${COMMONS}Hospital_Goyeneche_de_Arequipa.JPG`,
  },
  {
    archivo: 'chilina',
    titulo: 'Puente Chilina, vía troncal interconectora',
    lugar: 'Yanahuara y Alto Selva Alegre',
    muestra: 'obra',
    obras: ['27068'],
    autor: 'Ciudades',
    licencia: 'CC BY-SA 4.0',
    origen: `${COMMONS}Puente_Chilina_en_la_ciudad_de_Arequipa.jpg`,
    encuadre: '50% 82%',
  },
  {
    archivo: 'chilina-obra',
    titulo: 'Puente Chilina de noche',
    lugar: 'Río Chili, Arequipa',
    muestra: 'obra',
    obras: ['27068'],
    autor: 'Kmiovich',
    licencia: 'CC BY-SA 4.0',
    origen: `${COMMONS}Puente-chilina1.jpg`,
  },
  {
    archivo: 'uchumayo',
    titulo: 'Variante de Uchumayo',
    lugar: 'Sachaca, Yanahuara y Cerro Colorado',
    muestra: 'obra',
    obras: ['81228', '65264'],
    autor: 'ArequipaPlay',
    licencia: 'CC BY 2.5',
    origen: `${COMMONS}Variante_de_Uchumayo.jpg`,
  },
  {
    archivo: 'puente-quinones',
    titulo: 'Puente José Quiñones',
    lugar: 'Ciudad de Arequipa',
    muestra: 'obra',
    obras: [],
    autor: 'AgainErick',
    licencia: 'CC BY-SA 3.0',
    origen: `${COMMONS}Puente_Quiñones_Arequipa_2007.jpg`,
  },
  {
    archivo: 'majes',
    titulo: 'Pampas de Majes vistas desde el satélite',
    lugar: 'Majes, Caylloma',
    muestra: 'lugar',
    obras: ['151408'],
    autor: 'INPE (Brasil)',
    licencia: 'CC BY-SA 2.0',
    origen: `${COMMONS}Irrigation_project_at_Majes,_Peru.jpg`,
  },
  {
    archivo: 'matarani',
    titulo: 'Puerto de Matarani',
    lugar: 'Islay',
    muestra: 'lugar',
    obras: ['7300', '34921'],
    autor: 'Diegusposesiusdiminutius',
    licencia: 'CC BY-SA 3.0',
    origen: `${COMMONS}Puertodematarani.JPG`,
  },
  {
    archivo: 'mollendo',
    titulo: 'Mollendo, tramo costero',
    lugar: 'Islay',
    muestra: 'lugar',
    obras: ['34921'],
    autor: 'Dynamax',
    licencia: 'CC BY-SA 3.0',
    origen: `${COMMONS}Mollendo.jpg`,
  },
  {
    archivo: 'camana',
    titulo: 'Valle de Camaná',
    lugar: 'Camaná',
    muestra: 'lugar',
    obras: ['7300'],
    autor: 'Frans-Banja Mulder',
    licencia: 'CC BY 3.0',
    origen: `${COMMONS}Camana_-_panoramio.jpg`,
  },
  {
    archivo: 'chivay',
    titulo: 'Chivay y el valle del Colca',
    lugar: 'Caylloma',
    muestra: 'lugar',
    obras: ['59304', '141104', '116300'],
    autor: 'maik-online.de',
    licencia: 'CC BY 3.0',
    origen: `${COMMONS}Chivay,_Colca.jpg`,
  },
  {
    archivo: 'tren-la-joya',
    titulo: 'Corredor Matarani – La Joya',
    lugar: 'La Joya',
    muestra: 'lugar',
    obras: ['79728'],
    autor: 'David Gubler',
    licencia: 'CC BY-SA 4.0',
    origen: `${COMMONS}PeruRail_EMD_GT42AC_801_and_814_between_Matarani_and_La_Joya.jpg`,
  },
  {
    archivo: 'puente-arequipa',
    titulo: 'Puente sobre el río Chili',
    lugar: 'Ciudad de Arequipa',
    muestra: 'lugar',
    obras: [],
    autor: 'John Seb Barber',
    licencia: 'CC BY 2.0',
    origen: `${COMMONS}Puente_Arequipa_DSCF6633_(14420388573).jpg`,
  },
]

/** Ruta pública de la imagen (respeta la base del despliegue). */
export const urlFoto = (f: Foto) => `${import.meta.env.BASE_URL}img/arequipa/${f.archivo}.webp`

/** Fotos que corresponden a una obra de la cartera, la obra misma primero. */
export const fotosDeObra = (codigo: string | undefined) =>
  codigo ? FOTOS.filter((f) => f.obras.includes(codigo)).sort((a, b) => (a.muestra === 'obra' ? -1 : 0) - (b.muestra === 'obra' ? -1 : 0)) : []

/** Obras de Arequipa con foto, en el orden en que se presentan. */
export const OBRAS_CON_FOTO = [...new Set(FOTOS.flatMap((f) => f.obras))]
