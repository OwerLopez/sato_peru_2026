# Análisis financiero (escenarios)

**Fecha:** 08-12-2026. Moneda: soles (S/). Tipos de cambio oficiales BCRP del 04-12-2026: **S/ 3,478 por US$** (serie
PD04640PD, venta) y **S/ 3,924 por €** (serie PD04648PD, venta).

Cada cifra está marcada como **M** (medida en este proyecto), **P** (precio publicado y verificado), **S** (supuesto por
validar). No hay ingresos reales: los ingresos son escenarios.

## 1. Costo de operar

### 1.1 Costo marginal por consulta del asistente (M + S)

| Concepto | Valor | Tipo |
|---|---:|---|
| Potencia de la GPU durante la inferencia CRAG | 86–90 W (RTX 4060 Ti, 56–60 °C) | M (`nvidia-smi` cada 2 s durante la evaluación) |
| Latencia de una consulta CRAG | ver `artifacts/rag/evaluacion_respuestas_prueba.json` (p50) | M |
| Energía por consulta de 30 s a 90 W | 0,75 Wh | M |
| Tarifa eléctrica | S/ 0,80 por kWh | **S** (no se verificó la tarifa BT5B vigente de SEAL) |
| **Costo eléctrico por consulta** | **≈ S/ 0,0006** | M × S |

Aun si la tarifa fuera el doble, el costo por consulta sigue por debajo de un milésimo de sol. El costo relevante no es la
inferencia sino la operación y las personas.

### 1.2 Infraestructura anual

| Opción | Detalle | Costo anual | Tipo |
|---|---|---:|---|
| A. Servidor en la nube para API, base y web | Hetzner CPX41 (8 vCPU, 16 GB, 240 GB): €120,49/mes sin IVA desde el 15-06-2026 | S/ 5 674 | P (página oficial de ajuste de precios de Hetzner) × tipo de cambio BCRP |
| B. Inferencia del asistente | Equipo con GPU de 8 GB ya disponible en el equipo | S/ 0 de CAPEX (costo hundido) | M |
| B. Energía del equipo 24/7 a 250 W | 2 190 kWh/año × S/ 0,80 | S/ 1 752 | S |
| Dominio, correo transaccional, respaldos externos | | S/ 1 200 | S |
| **Total infraestructura** | | **≈ S/ 8 600 / año** | P + S |

La base actual ocupa 12 GB (M) y la recarga mensual completa toma 26,8 min (M, 29-09-2026); un servidor de 16 GB de RAM es
suficiente. No se necesita Kubernetes ni GPU en la nube.

### 1.3 Personas (el costo dominante)

| Rol | Dedicación | Costo mensual | Tipo |
|---|---|---:|---|
| Ingeniero de datos / ML (operación, reentrenamiento, soporte) | 1 tiempo completo | S/ 6 000 | S |
| Responsable comercial y de implementación | 0,5 | S/ 2 500 | S |
| Contador, legal y trámites (RNP, facturación) | servicio externo | S/ 800 | S |
| **Total** | | **S/ 9 300 / mes ≈ S/ 111 600 / año** | S |

Costo fijo anual total (infraestructura + personas): **≈ S/ 120 200** (S).

## 2. Escenarios de ingresos (precios del modelo de negocio, sin clientes reales)

| Escenario | Entidad local (S/ 4 800) | Regional (S/ 18 000) | Control (S/ 36 000) | API (S/ 18 000/año) | Ingreso anual | Penetración del SAM (1 417 entidades) |
|---|---:|---:|---:|---:|---:|---:|
| Conservador | 3 | 1 | 0 | 0 | S/ 32 400 | 0,3 % |
| Base | 15 | 3 | 1 | 0 | S/ 162 000 | 1,3 % |
| Optimista | 60 | 8 | 3 | 2 | S/ 576 000 | 5,0 % |

## 3. Resultados por escenario (año de régimen)

| Escenario | Ingreso | Costo fijo | Resultado operativo | Margen bruto* |
|---|---:|---:|---:|---:|
| Conservador | S/ 32 400 | S/ 120 200 | −S/ 87 800 | 73 % |
| Base | S/ 162 000 | S/ 120 200 | +S/ 41 800 | 95 % |
| Optimista | S/ 576 000 | S/ 120 200** | +S/ 455 800 | 98 % |

\* Margen bruto = (ingreso − infraestructura) / ingreso; la inferencia local hace que el costo variable sea casi nulo.
\** En el escenario optimista harían falta más personas para implementación y soporte; el resultado está sobreestimado.

**Punto de equilibrio:** S/ 120 200 de costo fijo equivalen a **25 licencias de entidad local**, o 7 regionales, o
4 de control (o cualquier combinación con ese ingreso). Es el 1,8 % de las entidades del SAM.

## 4. Inversión inicial y recuperación

| Concepto | Monto | Tipo |
|---|---:|---|
| Desarrollo ya realizado (tesis, código abierto del equipo) | no se valoriza | — |
| Registro RNP, constitución de la empresa, trámites | S/ 2 500 | S |
| Piloto de 6 meses con una entidad (1 persona a medio tiempo + infraestructura) | S/ 22 300 | S |
| **CAPEX/arranque** | **≈ S/ 24 800** | S |

Con el escenario base, la recuperación del arranque ocurre en el primer año de régimen (resultado operativo S/ 41 800 >
S/ 24 800). Con el conservador no se recupera: el piloto debe usarse para decidir si continuar.

## 5. Indicadores que no se pueden calcular todavía

* **CAC, LTV, churn, MRR/ARR reales**: requieren clientes. Se medirán desde el primer piloto.
* **ROI para el cliente**: requiere medir si una alerta temprana evita costos (p. ej. días de atraso o adicionales evitados)
  en un piloto con grupo de comparación. Es la validación más importante para vender.

## 6. Recomendación financiera

1. Mantener la inferencia local y la arquitectura de un solo servidor: el margen bruto alto depende de ello.
2. Buscar financiamiento no reembolsable para el piloto (concursos de innovación o fondos de investigación aplicada) antes de
   constituir empresa.
3. Usar el piloto para medir disposición a pagar y el ahorro por obra; sin esa evidencia el escenario base es solo una hipótesis.
