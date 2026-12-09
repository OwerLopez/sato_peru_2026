import { Camera, ChevronLeft, ChevronRight, Copy, ExternalLink, ImageOff, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useMemo, useState } from 'react'
import { urlFoto, type Foto } from '../lib/fotos'
import { CREDITO_INFOBRAS, useFondoInfobras, useFotosInfobras, useRecortes, type FotoInfobras, type Recorte } from '../lib/infobras'
import { repetidas } from '../lib/recorte'

/*
  Fotos de cada obra en su ficha:
  - de fondo del cartel, la foto de avance más reciente que la entidad reportó a INFOBRAS (recortada de la hoja del
    panel fotográfico); si no hay ninguna a color, una foto libre de Wikimedia Commons del lugar, si existe;
  - abajo, la galería completa de INFOBRAS, plegable, con la hoja original y su fuente.
*/

export function FondoObra({ codigo, libres }: { codigo: string | null | undefined; libres: Foto[] }) {
  const { fondo, datos } = useFondoInfobras(codigo)
  const libre = libres[0]
  if (!fondo && !libre) return null
  return (
    <>
      {fondo ? (
        <img key={fondo.src} src={fondo.src} alt="" className="ken-burns foto-entra absolute inset-0 h-full w-full object-cover opacity-90" />
      ) : (
        <img src={urlFoto(libre)} alt="" style={{ objectPosition: libre.encuadre }} className="ken-burns absolute inset-0 h-full w-full object-cover opacity-40" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-noche via-noche/75 to-noche/5" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-noche/90 to-transparent" aria-hidden />
      {fondo && datos ? (
        <a
          href={datos.ficha}
          target="_blank"
          rel="noreferrer"
          className="absolute right-3 bottom-3 z-10 inline-flex max-w-[80%] items-center gap-1.5 rounded-full bg-noche/75 px-3 py-1 text-[0.7rem] text-slate-700 backdrop-blur hover:text-white"
        >
          <Camera className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            Foto de avance, {fondo.foto.mes} · {CREDITO_INFOBRAS}
          </span>
        </a>
      ) : libre ? (
        <a href={libre.origen} target="_blank" rel="noreferrer" className="absolute right-3 bottom-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-noche/75 px-3 py-1 text-[0.7rem] text-slate-700 backdrop-blur hover:text-white">
          <Camera className="size-3.5" aria-hidden />
          {libre.muestra === 'lugar' ? 'Lugar de la obra' : libre.titulo} · {libre.autor} · {libre.licencia}
        </a>
      ) : null}
    </>
  )
}

function Miniatura({ f, r, repiteDe, alAbrir }: { f: FotoInfobras; r: Recorte | null | undefined; repiteDe?: string; alAbrir: () => void }) {
  return (
    <button type="button" onClick={alAbrir} className="group relative aspect-[4/3] w-52 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] text-left sm:w-60" aria-label={`Ver la foto de avance de ${f.mes}`}>
      {r === undefined ? (
        <span className="esqueleto absolute inset-0" aria-hidden />
      ) : r === null ? (
        <span className="absolute inset-0 grid place-items-center text-slate-500">
          <ImageOff className="size-6" aria-hidden />
        </span>
      ) : (
        <img src={r.src} alt="" loading="lazy" className={`absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-105 ${r.esFoto ? 'object-cover' : 'bg-white object-contain'}`} />
      )}
      {repiteDe && (
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-alto px-2 py-0.5 text-[0.7rem] font-bold text-white shadow">
          <Copy className="size-3" aria-hidden /> Igual a {repiteDe}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-noche/90 to-transparent px-3 pt-6 pb-2 text-xs font-semibold text-white">{f.mes}</span>
    </button>
  )
}

/** Galería de avance de INFOBRAS, plegable; abre cada hoja original en grande con su fuente. */
export function GaleriaInfobras({ codigo, libres = [] }: { codigo: string | null | undefined; libres?: Foto[] }) {
  const q = useFotosInfobras(codigo)
  const [abierta, setAbierta] = useState<number | null>(null)
  const fotos = useMemo(() => q.data?.fotos ?? [], [q.data])
  const recortes = useRecortes(fotos.map((f) => f.url))
  // la misma foto reportada en meses distintos: puede indicar que no hubo avance o que se reutilizó el panel
  const iguales = useMemo(() => repetidas(fotos.map((f) => ({ mes: f.mes, hash: recortes.get(f.url)?.hash }))), [fotos, recortes])
  if (!fotos.length && !libres.length) return null
  const actual = abierta === null ? null : fotos[abierta]
  return (
    <details open className="tarjeta group overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-5 [&::-webkit-details-marker]:hidden">
        <span className="grid size-10 place-items-center rounded-xl bg-senal/15 text-senal">
          <Camera className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-semibold text-tinta">Fotos de la obra</span>
          <span className="block text-sm text-slate-500">
            {fotos.length ? `${q.data?.total} fotos de avance reportadas a INFOBRAS` : 'Fotos con licencia libre del lugar'}
          </span>
        </span>
        <ChevronRight className="size-5 text-slate-500 transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      {iguales.size > 0 && (
        <p role="status" className="mx-5 mb-3 flex items-start gap-2 rounded-lg border border-alto/40 bg-alto/10 px-3 py-2 text-sm text-slate-800">
          <Copy className="mt-0.5 size-4 shrink-0 text-alto" aria-hidden />
          <span>
            <b className="text-white">
              {iguales.size} {iguales.size === 1 ? 'foto se repite' : 'fotos se repiten'} en meses distintos.
            </b>{' '}
            Puede ser que la obra no avanzó o que se volvió a enviar la misma foto: conviene pedir fotos fechadas o visitar la obra.
          </span>
        </p>
      )}
      <div className="carril flex gap-3 overflow-x-auto px-5 pb-4">
        {fotos.map((f, i) => (
          <Miniatura key={f.url} f={f} r={recortes.has(f.url) ? recortes.get(f.url) : undefined} repiteDe={iguales.get(i)} alAbrir={() => setAbierta(i)} />
        ))}
        {libres.map((f) => (
          <a key={f.archivo} href={f.origen} target="_blank" rel="noreferrer" className="group relative aspect-[4/3] w-52 shrink-0 overflow-hidden rounded-xl border border-white/10 sm:w-60">
            <img src={urlFoto(f)} alt={`${f.titulo}, ${f.lugar}`} loading="lazy" style={{ objectPosition: f.encuadre }} className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-noche/90 to-transparent px-3 pt-6 pb-2 text-xs text-white">
              <b className="block">{f.titulo}</b>
              {f.autor} · {f.licencia}
            </span>
          </a>
        ))}
      </div>
      {fotos.length > 0 && q.data && (
        <p className="border-t border-white/[0.07] px-5 py-3 text-xs text-slate-500">
          Fuente:{' '}
          <a href={q.data.ficha} target="_blank" rel="noreferrer" className="text-marca-700 hover:underline">
            {CREDITO_INFOBRAS}, galería de avance de obras <ExternalLink className="inline size-3" aria-hidden />
          </a>
          . Fotos que la entidad reporta cada mes; se muestra el bloque fotográfico de cada hoja.
        </p>
      )}
      <Dialog.Root open={actual !== null} onOpenChange={(v) => !v && setAbierta(null)}>
        <Dialog.Portal>
          <Dialog.Overlay style={{ zIndex: 'var(--z-capa)' }} className="fixed inset-0 bg-noche/85 backdrop-blur-sm" />
          <Dialog.Content style={{ zIndex: 'var(--z-dialogo)' }} className="fixed inset-4 flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-fondo shadow-2xl sm:inset-10">
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
              <Dialog.Title className="flex-1 font-display text-lg font-semibold text-white">Foto de avance · {actual?.mes}</Dialog.Title>
              <Dialog.Description className="sr-only">Hoja original publicada en INFOBRAS por la entidad</Dialog.Description>
              <button type="button" className="btn-fantasma size-10 p-0" disabled={!abierta} onClick={() => setAbierta((i) => (i ? i - 1 : i))} aria-label="Foto más reciente">
                <ChevronLeft className="size-5" />
              </button>
              <button type="button" className="btn-fantasma size-10 p-0" disabled={abierta === fotos.length - 1} onClick={() => setAbierta((i) => (i !== null && i < fotos.length - 1 ? i + 1 : i))} aria-label="Foto anterior">
                <ChevronRight className="size-5" />
              </button>
              <Dialog.Close className="btn-fantasma size-10 p-0" aria-label="Cerrar">
                <X className="size-5" />
              </Dialog.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-white">{actual && <img src={actual.url} alt={`Hoja del panel fotográfico de ${actual.mes}`} className="mx-auto h-full w-auto max-w-full object-contain" />}</div>
            {q.data && (
              <a href={q.data.ficha} target="_blank" rel="noreferrer" className="border-t border-white/10 px-4 py-2.5 text-xs text-slate-600 hover:text-white">
                Fuente: {CREDITO_INFOBRAS} · ver la ficha oficial de la obra <ExternalLink className="inline size-3" aria-hidden />
              </a>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </details>
  )
}
