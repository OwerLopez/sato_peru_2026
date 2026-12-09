import { useSearchParams } from 'react-router-dom'
import { Asistente } from '../components/Asistente'
import { EncabezadoPagina, Seccion } from '../components/ui'

const SUGERENCIAS = [
  '¿Qué debe hacer el supervisor si la valorización acumulada es menor al 80 % de la programada?',
  '¿En qué casos el contratista puede pedir una ampliación de plazo?',
  '¿Cuándo se puede resolver un contrato de obra por atraso?',
  '¿Qué penalidad se aplica por retraso injustificado?',
]

export default function AsistentePagina() {
  const [params] = useSearchParams()
  const inicial = params.get('pregunta')?.slice(0, 500) || undefined
  return (
    <div className="space-y-5">
      <EncabezadoPagina ilustracion="ley"
        titulo="Preguntar a Amauta"
        descripcion="Pregunte con sus palabras. Amauta responde con la Ley 32069 y le muestra el artículo."
      />
      <Seccion titulo="Consultar la normativa">
        <Asistente sugerencias={SUGERENCIAS} inicial={inicial} />
      </Seccion>
    </div>
  )
}
