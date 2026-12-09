import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Analista, preguntarDatos } from '../components/Analista'
import { Asistente } from '../components/Asistente'
import { Cargando, EncabezadoPagina, Seccion } from '../components/ui'
import { ESTATICO } from '../estatico'

const SUGERENCIAS = [
  '¿Qué debe hacer el supervisor si la valorización acumulada es menor al 80 % de la programada?',
  '¿En qué casos el contratista puede pedir una ampliación de plazo?',
  '¿Cuándo se puede resolver un contrato de obra por atraso?',
  '¿Qué penalidad se aplica por retraso injustificado?',
]

export default function AsistentePagina() {
  const [params] = useSearchParams()
  const inicial = params.get('pregunta')?.slice(0, 300) || undefined
  // la pregunta que llega del centro de control va a los datos si Amauta analista la entiende; si no, a la normativa
  const ruta = useQuery({ queryKey: ['analista-ruta', inicial], queryFn: () => preguntarDatos(inicial!), enabled: !!inicial && !ESTATICO, staleTime: Infinity })
  const aDatos = !!ruta.data?.entendida
  const decidido = !inicial || ESTATICO || !ruta.isLoading
  return (
    <div className="space-y-5">
      <EncabezadoPagina
        ilustracion="ley"
        titulo="Preguntar a Amauta"
        descripcion="Pregunte con sus palabras: por las obras, con cifras de los datos oficiales; o por la ley, con el artículo que lo dice."
      />
      {!ESTATICO && (
        <Seccion titulo="Preguntar sobre las obras" subtitulo="Cuántas hay, cuáles revisar, cuánto dinero está en juego, quién se atrasa más.">
          {decidido ? <Analista inicial={aDatos ? inicial : undefined} /> : <Cargando filas={2} />}
        </Seccion>
      )}
      <Seccion titulo="Consultar la normativa" subtitulo="Ley 32069 y su reglamento, con cita de cada artículo.">
        {decidido ? <Asistente sugerencias={SUGERENCIAS} inicial={aDatos ? undefined : inicial} /> : <Cargando filas={2} />}
      </Seccion>
    </div>
  )
}
