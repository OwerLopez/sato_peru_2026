import maplibregl, { type GeoJSONSource, type Map as Mapa } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtNum, fmtPct, nombreObra, titulo, type Nivel } from '../api'
import { CENTRO_DEPARTAMENTO, centroDe, claveDepartamento } from '../lib/departamentos'
import { COLOR_NIVEL } from '../lib/colores'

/*
  El Perú en 3D: relieve real de los Andes (modelo de elevación abierto de Mapterhorn), una columna por departamento cuya
  altura es el número de obras en riesgo alto, y cada obra como un punto que se puede abrir.
  En pantallas anchas es el fondo de toda la portada; en el teléfono, un bloque dentro de la página.
*/

export interface ObraPunto {
  id: string
  nombre: string
  lat: number
  lon: number
  nivel: Nivel | null
  score: number | null
  tipo: 'cuaderno' | 'cartera'
}
export interface DatoDepartamento {
  ambito: string
  evaluadas: number
  alto: number
}

const VISTA_PAIS = { center: [-74.6, -9.6] as [number, number], zoom: 4.75, pitch: 52, bearing: -14 }
const ESTILO = 'https://tiles.openfreemap.org/styles/dark'
// relieve abierto de Mapterhorn, pedido solo sobre el Perú (el proveedor no publica teselas de mar)
const RELIEVE = {
  type: 'raster-dem' as const,
  tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
  encoding: 'terrarium' as const,
  tileSize: 512,
  maxzoom: 12,
  bounds: [-81.4, -18.4, -68.6, -0.03] as [number, number, number, number],
  attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>',
}

// límites de los 25 departamentos (Natural Earth, dominio público), simplificados para la web
const URL_DEPTOS = `${import.meta.env.BASE_URL}geo/peru-departamentos.geojson`
type Geo = { type: 'FeatureCollection'; features: { properties: { nombre: string }; geometry: { type: string; coordinates: unknown } }[] }

function limites(geo: Geo | null, clave: string): [number, number, number, number] | null {
  const f = geo?.features.find((x) => x.properties.nombre === clave)
  if (!f) return null
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90
  const recorrer = (c: unknown): void => {
    if (Array.isArray(c) && typeof c[0] === 'number') {
      const [x, y] = c as [number, number]
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
    } else if (Array.isArray(c)) c.forEach(recorrer)
  }
  recorrer(f.geometry.coordinates)
  return [x0, y0, x1, y1]
}

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function cuadrado([lon, lat]: [number, number], r: number) {
  return [
    [
      [lon - r, lat - r],
      [lon + r, lat - r],
      [lon + r, lat + r],
      [lon - r, lat + r],
      [lon - r, lat - r],
    ],
  ]
}

function columnas(datos: DatoDepartamento[]) {
  return {
    type: 'FeatureCollection' as const,
    features: datos
      .map((d) => ({ d, c: CENTRO_DEPARTAMENTO[claveDepartamento(d.ambito)] }))
      .filter((x) => x.c)
      .map(({ d, c }) => ({
        type: 'Feature' as const,
        properties: { nombre: d.ambito, alto: d.alto, evaluadas: d.evaluadas, prop: d.evaluadas ? d.alto / d.evaluadas : 0, altura: 25000 + d.alto * 14000 },
        geometry: { type: 'Polygon' as const, coordinates: cuadrado(c, 0.22) },
      })),
  }
}

function puntosGeo(puntos: ObraPunto[]) {
  return {
    type: 'FeatureCollection' as const,
    features: puntos.map((p) => ({
      type: 'Feature' as const,
      properties: { id: p.id, tipo: p.tipo, nombre: p.nombre, nivel: p.nivel ?? 'BAJO', score: p.score ?? 0 },
      geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
    })),
  }
}

/** Espacio libre entre los paneles flotantes: ahí debe quedar el Perú. */
function padding(fondo: boolean) {
  if (!fondo) return { top: 20, bottom: 20, left: 20, right: 20 }
  const w = window.innerWidth
  const h = window.innerHeight
  const izq = document.querySelector('aside[aria-label="Resumen"]')?.getBoundingClientRect().right ?? w * 0.42
  const der = document.querySelector('aside[aria-label="Análisis"]')?.getBoundingClientRect().left ?? w * 0.76
  const abajo = document.querySelector('nav[aria-label="Explorar SATO"]')?.getBoundingClientRect().top ?? h - 200
  return { top: 80, bottom: Math.max(40, h - abajo + 10), left: Math.max(20, izq + 10), right: Math.max(20, w - der + 10) }
}

/** Zoom que hace caber al país (unos 14° de ancho y 18° de alto) en el espacio libre. */
type Margen = { top: number; bottom: number; left: number; right: number }

function zoomPais(p: Margen, base: number) {
  const el = document.querySelector('.maplibregl-map')
  const ancho = (el?.clientWidth ?? window.innerWidth) - p.left - p.right
  const alto = (el?.clientHeight ?? window.innerHeight) - p.top - p.bottom
  if (ancho < 80 || alto < 80) return base
  // con la cámara inclinada el alto se acorta: se le da un 60 % más de margen
  const z = Math.log2(Math.min(ancho / 14, (alto * 1.6) / 18) * (360 / 512))
  return Math.max(3.6, Math.min(base + 0.6, z))
}

export default function Peru3D({
  fondo,
  puntos,
  departamentos,
  departamento,
  alElegirDepartamento,
  alAbrirObra,
  hueco,
  paseo = false,
}: {
  fondo: boolean
  /** Margen libre propio (p. ej. en la portada, el texto ocupa la izquierda). Por omisión, el espacio entre los paneles. */
  hueco?: () => Margen
  /** Giro lento y continuo de la cámara mientras nadie toca el mapa. */
  paseo?: boolean
  puntos: ObraPunto[]
  departamentos: DatoDepartamento[]
  departamento: string | null
  alElegirDepartamento: (d: string) => void
  alAbrirObra: (p: { tipo: 'cuaderno' | 'cartera'; id: string }) => void
}) {
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<Mapa | null>(null)
  const [listo, setListo] = useState(false)
  const [falla, setFalla] = useState(false)
  const marcadores = useRef<maplibregl.Marker[]>([])
  const geo = useRef<Geo | null>(null)
  const [geoListo, setGeoListo] = useState(false)
  const etiqueta = useRef<maplibregl.Marker | null>(null)
  const cb = useRef({ alElegirDepartamento, alAbrirObra })
  cb.current = { alElegirDepartamento, alAbrirObra }
  const huecoRef = useRef(hueco)
  huecoRef.current = hueco
  const pad = useCallback(() => huecoRef.current?.() ?? padding(fondo), [fondo])

  // crear el mapa una sola vez
  useEffect(() => {
    if (!caja.current) return
    let m: Mapa
    try {
      m = new maplibregl.Map({
        container: caja.current,
        style: ESTILO,
        center: [-74, -9],
        zoom: sinMovimiento() ? VISTA_PAIS.zoom : 3.2,
        pitch: sinMovimiento() ? VISTA_PAIS.pitch : 0,
        bearing: sinMovimiento() ? VISTA_PAIS.bearing : 0,
        maxPitch: 75,
        attributionControl: { compact: true },
        cooperativeGestures: !fondo,
        dragRotate: true,
      })
    } catch {
      setFalla(true)
      return
    }
    mapa.current = m
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    m.on('error', () => undefined)
    m.on('load', () => {
      m.addSource('relieve', RELIEVE)
      m.addSource('sombra', RELIEVE)
      const primeraEtiqueta = m.getStyle().layers.find((l) => l.type === 'symbol')?.id
      m.addLayer(
        { id: 'sombra', type: 'hillshade', source: 'sombra', paint: { 'hillshade-shadow-color': '#020a12', 'hillshade-highlight-color': '#3a6d96', 'hillshade-accent-color': '#0c2a44', 'hillshade-exaggeration': 0.55 } },
        primeraEtiqueta,
      )
      m.setTerrain({ source: 'relieve', exaggeration: 1.5 })
      m.setSky({ 'sky-color': '#0b2236', 'horizon-color': '#173a5a', 'fog-color': '#081726', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.4 })

      m.addSource('deptos', { type: 'geojson', data: URL_DEPTOS, promoteId: 'nombre' })
      // el resto del país se oscurece cuando se elige un departamento
      m.addLayer({ id: 'deptos-velo', type: 'fill', source: 'deptos', paint: { 'fill-color': '#020a12', 'fill-opacity': 0, 'fill-opacity-transition': { duration: 900 } } })
      // al pasar el cursor, el departamento se ilumina
      m.addLayer({
        id: 'deptos-hover',
        type: 'fill',
        source: 'deptos',
        paint: { 'fill-color': '#f5b700', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.14, 0] },
      })
      m.addLayer({ id: 'deptos-borde', type: 'line', source: 'deptos', paint: { 'line-color': '#9fc3e0', 'line-opacity': 0.28, 'line-width': 0.8 } })
      // el departamento elegido: un bloque que se levanta con su silueta real
      m.addLayer({
        id: 'depto-bloque',
        type: 'fill-extrusion',
        source: 'deptos',
        filter: ['==', ['get', 'nombre'], ''],
        paint: {
          'fill-extrusion-color': '#f5b700',
          'fill-extrusion-height': 0,
          'fill-extrusion-height-transition': { duration: 1800, delay: 500 },
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.32,
          'fill-extrusion-vertical-gradient': true,
        },
      })
      m.addLayer({ id: 'depto-halo', type: 'line', source: 'deptos', filter: ['==', ['get', 'nombre'], ''], paint: { 'line-color': '#f5b700', 'line-width': 9, 'line-blur': 8, 'line-opacity': 0.45 } })
      m.addLayer({ id: 'depto-linea', type: 'line', source: 'deptos', filter: ['==', ['get', 'nombre'], ''], paint: { 'line-color': '#ffd24d', 'line-width': 2.4 } })
      fetch(URL_DEPTOS)
        .then((r) => r.json())
        .then((g: Geo) => {
          geo.current = g
          setGeoListo(true)
        })
        .catch(() => undefined)
      let hover: string | number | undefined
      m.on('mousemove', 'deptos-hover', (e) => {
        const id = e.features?.[0]?.id
        if (id === hover) return
        if (hover !== undefined) m.setFeatureState({ source: 'deptos', id: hover }, { hover: false })
        hover = id
        if (id !== undefined) m.setFeatureState({ source: 'deptos', id }, { hover: true })
      })
      m.on('mouseleave', 'deptos-hover', () => {
        if (hover !== undefined) m.setFeatureState({ source: 'deptos', id: hover }, { hover: false })
        hover = undefined
      })
      m.on('click', 'deptos-hover', (e) => {
        if (m.queryRenderedFeatures(e.point, { layers: ['obras', 'columnas'] }).length) return
        const n = e.features?.[0]?.properties?.nombre as string | undefined
        if (n) cb.current.alElegirDepartamento(n)
      })

      m.addSource('columnas', { type: 'geojson', data: columnas([]) })
      m.addLayer({
        id: 'columnas',
        type: 'fill-extrusion',
        source: 'columnas',
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'prop'], 0, '#5fa6dc', 0.06, '#f5b700', 0.14, '#ff6b5b'],
          'fill-extrusion-height': ['get', 'altura'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.88,
          'fill-extrusion-vertical-gradient': true,
        },
      })
      m.addSource('obras', { type: 'geojson', data: puntosGeo([]) })
      m.addLayer({
        id: 'obras-halo',
        type: 'circle',
        source: 'obras',
        filter: ['==', ['get', 'nivel'], 'ALTO'],
        paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 6, 9, 14], 'circle-color': COLOR_NIVEL.ALTO, 'circle-opacity': 0.18, 'circle-pitch-alignment': 'map', 'circle-blur': 0.6 },
      })
      m.addLayer({
        id: 'obras',
        type: 'circle',
        source: 'obras',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, ['match', ['get', 'nivel'], 'ALTO', 3.2, 2.2], 9, ['match', ['get', 'nivel'], 'ALTO', 7, 5]],
          'circle-color': ['match', ['get', 'nivel'], 'ALTO', COLOR_NIVEL.ALTO, 'MEDIO', COLOR_NIVEL.MEDIO, COLOR_NIVEL.BAJO],
          'circle-stroke-color': '#06111d',
          'circle-stroke-width': 0.8,
          'circle-pitch-alignment': 'map',
        },
      })

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'popup-obra', maxWidth: '280px' })
      m.on('mouseenter', 'obras', (e) => {
        m.getCanvas().style.cursor = 'pointer'
        const f = e.features?.[0]
        if (!f) return
        const p = f.properties as { nombre: string; nivel: Nivel; score: number; tipo: string }
        const el = document.createElement('div')
        const t = document.createElement('b')
        t.textContent = nombreObra(p.nombre).slice(0, 100)
        const s = document.createElement('div')
        s.textContent = `${p.tipo === 'cuaderno' ? 'Podría atrasarse en 60 días' : 'Podría terminar con retraso'} · ${fmtPct(Number(p.score))}`
        const a = document.createElement('div')
        a.className = 'popup-accion'
        a.textContent = 'Clic para abrir la ficha'
        el.append(t, s, a)
        popup.setLngLat(e.lngLat).setDOMContent(el).addTo(m)
      })
      m.on('mouseleave', 'obras', () => {
        m.getCanvas().style.cursor = ''
        popup.remove()
      })
      m.on('click', 'obras', (e) => {
        const p = e.features?.[0]?.properties as { id: string; tipo: 'cuaderno' | 'cartera' } | undefined
        if (p) cb.current.alAbrirObra({ tipo: p.tipo, id: p.id })
      })
      m.on('mouseenter', 'columnas', () => (m.getCanvas().style.cursor = 'pointer'))
      m.on('mouseleave', 'columnas', () => (m.getCanvas().style.cursor = ''))
      m.on('click', 'columnas', (e) => {
        if (m.queryRenderedFeatures(e.point, { layers: ['obras'] }).length) return
        const n = e.features?.[0]?.properties?.nombre as string | undefined
        if (n) cb.current.alElegirDepartamento(n)
      })
      setListo(true)
      // el único movimiento orquestado de la portada: el vuelo de entrada sobre los Andes
      if (!sinMovimiento()) m.flyTo({ ...VISTA_PAIS, zoom: zoomPais(pad(), VISTA_PAIS.zoom), padding: pad(), duration: 3200, essential: false, curve: 1.2 })
      else m.jumpTo({ ...VISTA_PAIS, zoom: zoomPais(pad(), VISTA_PAIS.zoom), padding: pad() })
    })
    return () => {
      marcadores.current.forEach((x) => x.remove())
      m.remove()
      mapa.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // datos de obras
  useEffect(() => {
    const m = mapa.current
    if (!listo || !m) return
    ;(m.getSource('obras') as GeoJSONSource | undefined)?.setData(puntosGeo(puntos))
  }, [puntos, listo])

  // columnas y etiquetas por departamento (solo en la vista nacional)
  useEffect(() => {
    const m = mapa.current
    if (!listo || !m) return
    const visibles = departamento ? [] : departamentos
    ;(m.getSource('columnas') as GeoJSONSource | undefined)?.setData(columnas(visibles))
    marcadores.current.forEach((x) => x.remove())
    marcadores.current = [...visibles]
      .filter((d) => d.alto > 0 && centroDe(d.ambito))
      .sort((a, b) => b.alto - a.alto)
      .slice(0, 9)
      .map((d) => {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'marca-depto'
        el.setAttribute('aria-label', `${titulo(d.ambito)}: ${fmtNum(d.alto)} obras en riesgo alto. Ver este departamento`)
        const n = document.createElement('span')
        n.className = 'marca-depto-num'
        n.textContent = fmtNum(d.alto)
        const t = document.createElement('span')
        t.textContent = titulo(d.ambito)
        el.append(n, t)
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          cb.current.alElegirDepartamento(d.ambito)
        })
        return new maplibregl.Marker({ element: el, anchor: 'top', offset: [0, 6] }).setLngLat(centroDe(d.ambito)!).addTo(m)
      })
  }, [departamentos, departamento, listo])

  // al cambiar de zona: el departamento se levanta como bloque, el resto se oscurece y la cámara vuela y lo rodea
  const primera = useRef(true)
  useEffect(() => {
    const m = mapa.current
    if (!listo || !m) return
    const clave = departamento ? claveDepartamento(departamento) : ''
    const quieto = sinMovimiento()
    const filtro: maplibregl.FilterSpecification = ['==', ['get', 'nombre'], clave]
    for (const id of ['depto-bloque', 'depto-halo', 'depto-linea']) if (m.getLayer(id)) m.setFilter(id, filtro)
    if (m.getLayer('deptos-velo')) m.setPaintProperty('deptos-velo', 'fill-opacity', clave ? ['case', ['==', ['get', 'nombre'], clave], 0, 0.62] : 0)
    if (m.getLayer('depto-bloque')) {
      m.setPaintProperty('depto-bloque', 'fill-extrusion-height', 0)
      if (clave) window.setTimeout(() => m.getLayer('depto-bloque') && m.setPaintProperty('depto-bloque', 'fill-extrusion-height', 14000), 30)
    }
    if (m.getLayer('deptos-hover')) m.setLayoutProperty('deptos-hover', 'visibility', clave ? 'none' : 'visible')
    etiqueta.current?.remove()
    etiqueta.current = null
    const c = centroDe(departamento)
    if (clave && c) {
      // el marcador mueve su elemento con transform: la animación va en un hijo para no pisarlo
      const el = document.createElement('div')
      const t = document.createElement('span')
      t.className = 'marca-bloque'
      t.textContent = titulo(departamento!)
      el.append(t)
      etiqueta.current = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(c).addTo(m)
    }
    if (primera.current) {
      primera.current = false
      if (!departamento) return
    }
    const caja = clave ? limites(geo.current, clave) : null
    let orbita = 0
    const rodear = () => {
      if (quieto || !clave) return
      orbita = window.setTimeout(() => !m.isMoving() && m.easeTo({ bearing: m.getBearing() + 28, duration: 12000, easing: (t) => t }), 300)
    }
    if (caja) {
      m.once('moveend', rodear)
      m.fitBounds(caja, { padding: pad(), pitch: 55, bearing: -18, duration: quieto ? 0 : 2800, curve: 1.5, maxZoom: 8.5, linear: false, essential: true })
    } else {
      const destino = c ? { center: c, zoom: 6.6, pitch: 58, bearing: -20 } : { ...VISTA_PAIS, zoom: zoomPais(pad(), VISTA_PAIS.zoom) }
      m.flyTo({ ...destino, padding: pad(), duration: quieto ? 0 : 2200, essential: true })
    }
    return () => {
      window.clearTimeout(orbita)
      m.off('moveend', rodear)
    }
  }, [departamento, listo, fondo, pad, geoListo])

  // al abrir o cerrar un panel lateral, el país se reacomoda en el espacio que queda libre
  useEffect(() => {
    const m = mapa.current
    if (!listo || !m || !fondo) return
    let t = 0
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        const caja = departamento ? limites(geo.current, claveDepartamento(departamento)) : null
        if (caja) m.fitBounds(caja, { padding: pad(), pitch: m.getPitch(), bearing: m.getBearing(), maxZoom: 8.5, duration: sinMovimiento() ? 0 : 700 })
        else m.easeTo({ padding: pad(), ...(centroDe(departamento) ? {} : { zoom: zoomPais(pad(), VISTA_PAIS.zoom) }), duration: sinMovimiento() ? 0 : 700 })
      }, 120)
    })
    document.querySelectorAll('aside[aria-label="Resumen"], aside[aria-label="Análisis"]').forEach((a) => ro.observe(a))
    return () => {
      ro.disconnect()
      window.clearTimeout(t)
    }
  }, [listo, fondo, departamento, pad])

  // paseo de cámara: gira despacio alrededor de los Andes hasta que la persona toca el mapa
  useEffect(() => {
    const m = mapa.current
    if (!listo || !m || !paseo || sinMovimiento()) return
    let activo = true
    let id = 0
    let previo = 0
    const parar = () => (activo = false)
    m.on('mousedown', parar)
    m.on('touchstart', parar)
    m.on('wheel', parar)
    const paso = (t: number) => {
      if (!activo) return
      if (previo && !m.isMoving() && !document.hidden) m.setBearing(m.getBearing() + (t - previo) * 0.0016)
      previo = t
      id = requestAnimationFrame(paso)
    }
    const inicio = window.setTimeout(() => (id = requestAnimationFrame(paso)), 3600)
    return () => {
      activo = false
      window.clearTimeout(inicio)
      cancelAnimationFrame(id)
      m.off('mousedown', parar)
      m.off('touchstart', parar)
      m.off('wheel', parar)
    }
  }, [listo, paseo])

  const contenido = (
    <div className={fondo ? 'fixed inset-0 z-0' : 'relative h-full w-full overflow-hidden rounded-2xl border border-white/10'} aria-hidden={fondo ? undefined : undefined}>
      <div ref={caja} className="h-full w-full" role="region" aria-label="Mapa 3D del Perú con las obras en riesgo" />
      {fondo && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(6,17,29,0.75)_100%)]" aria-hidden />}
      {fondo && <div className="velo-mapa pointer-events-none absolute inset-0 bg-fondo" aria-hidden />}
      {!listo && !falla && <div className="esqueleto pointer-events-none absolute inset-0 rounded-none opacity-40" aria-hidden />}
      {falla && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-slate-600">
          Su navegador no puede mostrar el mapa 3D. Puede revisar las obras en la lista de alertas.
        </div>
      )}
    </div>
  )
  return fondo ? createPortal(contenido, document.body) : contenido
}
