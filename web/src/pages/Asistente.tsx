import { Asistente } from '../components/Asistente'
import { EncabezadoPagina, Seccion } from '../components/ui'

const SUGERENCIAS = [
  '¿Qué debe hacer el supervisor si la valorización acumulada es menor al 80 % de la programada?',
  '¿En qué casos el contratista puede pedir una ampliación de plazo?',
  '¿Cuándo se puede resolver un contrato de obra por atraso?',
  '¿Qué penalidad se aplica por retraso injustificado?',
]

export default function AsistentePagina() {
  return (
    <div className="space-y-5">
      <EncabezadoPagina
        titulo="Asistente normativo"
        descripcion="Preguntas sobre la ejecución y el control de obras públicas, respondidas con la Ley 32069, su reglamento y el reglamento de la Ley 30225, citando el artículo exacto."
      />
      <Seccion titulo="Consultar la normativa">
        <Asistente sugerencias={SUGERENCIAS} />
      </Seccion>
    </div>
  )
}
