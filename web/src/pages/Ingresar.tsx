import { ArrowLeft, ArrowRight, Eye, LogIn, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { Ilustracion } from '../components/Ilustraciones'
import { FOTOS, urlFoto } from '../lib/fotos'

/*
  Paso entre la portada y el centro de control. Dos caminos claros: mirar sin cuenta (los datos son públicos)
  o ingresar como analista para registrar revisiones de alertas.
*/

const FOTO = FOTOS.find((f) => f.archivo === 'puente-quinones')!

export default function Ingresar() {
  const { login, usuario } = useAuth()
  const nav = useNavigate()
  const [analista, setAnalista] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  useEffect(() => {
    document.title = 'Ingresar · SATO'
  }, [])

  return (
    <main id="contenido" className="grid min-h-[100dvh] lg:grid-cols-[1.1fr_1fr]">
      {/* foto real de una obra de Arequipa */}
      <div className="relative hidden overflow-hidden lg:block">
        <img src={urlFoto(FOTO)} alt={`${FOTO.titulo}, ${FOTO.lugar}`} style={{ objectPosition: FOTO.encuadre }} className="ken-burns absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-noche/30 via-noche/40 to-fondo" aria-hidden />
        <div className="absolute inset-0 bg-gradient-to-t from-noche via-transparent to-noche/60" aria-hidden />
        <div className="cinta cinta-movil absolute inset-x-0 top-0 h-1.5" aria-hidden />
        <div className="absolute bottom-10 left-10 max-w-md">
          <p className="font-display text-4xl leading-tight font-bold text-white">Cada obra pública es de todos.</p>
          <p className="mt-2 text-lg text-slate-700">Vigilarla a tiempo también.</p>
          <a href={FOTO.origen} target="_blank" rel="noreferrer" className="mt-6 block text-xs text-slate-500 hover:underline">
            Foto: {FOTO.titulo} · {FOTO.autor} · {FOTO.licencia}
          </a>
        </div>
      </div>

      <div className="relative flex flex-col px-5 py-6 sm:px-10">
        <Link to="/" viewTransition className="btn-fantasma -ml-2 w-fit">
          <ArrowLeft className="size-4" aria-hidden /> Volver al inicio
        </Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <Ilustracion nombre="ingreso" className="entrada-1 h-28 w-36" />
          <h1 className="entrada-2 mt-4 font-display text-4xl font-bold text-white">¿Cómo quiere entrar?</h1>
          <p className="entrada-3 mt-2 text-slate-700">Los datos son públicos: puede mirar todo sin cuenta.</p>

          {usuario ? (
            <div className="entrada-4 mt-8 tarjeta p-5">
              <p className="text-slate-700">
                Ya ingresó como <b className="text-white">{usuario.nombre}</b>.
              </p>
              <Link to="/panel" viewTransition className="btn-primario mt-4 h-12 w-full rounded-full">
                Ir al centro de control <ArrowRight className="size-5" aria-hidden />
              </Link>
            </div>
          ) : (
            <div className="entrada-4 mt-8 space-y-4">
              <Link
                to="/panel"
                viewTransition
                className="group flex items-center gap-4 rounded-2xl border border-senal/50 bg-senal/10 p-5 transition-colors hover:bg-senal/15 focus-visible:bg-senal/15"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-senal text-noche">
                  <Eye className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-xl font-semibold text-white">Entrar sin cuenta</span>
                  <span className="block text-sm text-slate-700">Ver el mapa, las alertas y todas las obras.</span>
                </span>
                <ArrowRight className="size-5 text-senal transition-transform group-hover:translate-x-1" aria-hidden />
              </Link>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03]">
                <button
                  type="button"
                  onClick={() => setAnalista(!analista)}
                  aria-expanded={analista}
                  aria-controls="form-analista"
                  className="flex w-full items-center gap-4 p-5 text-left"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-marca-50 text-marca-700">
                    <ShieldCheck className="size-6" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-xl font-semibold text-white">Soy analista</span>
                    <span className="block text-sm text-slate-700">Para registrar la revisión de una alerta.</span>
                  </span>
                  <ArrowRight className={`size-5 text-slate-500 transition-transform ${analista ? 'rotate-90' : ''}`} aria-hidden />
                </button>
                {analista && (
                  <form
                    id="form-analista"
                    className="space-y-4 border-t border-white/10 p-5"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      setError(null)
                      setCargando(true)
                      try {
                        await login(email, password)
                        nav('/panel', { viewTransition: true })
                      } catch (err) {
                        setError((err as Error).message === 'Debe ingresar para realizar esta acción.' ? 'Correo o contraseña incorrectos.' : (err as Error).message)
                      } finally {
                        setCargando(false)
                      }
                    }}
                  >
                    <label className="block">
                      <span className="font-semibold text-slate-800">Correo</span>
                      <input className="entrada mt-1.5 w-full" type="email" inputMode="email" spellCheck={false} aria-invalid={!!error} autoComplete="username" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-800">Contraseña</span>
                      <input className="entrada mt-1.5 w-full" type="password" aria-invalid={!!error} autoComplete="current-password" required maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
                    </label>
                    {error && (
                      <p className="rounded-lg bg-alto-suave px-3 py-2 text-sm text-red-800" role="alert">
                        {error}
                      </p>
                    )}
                    <button className="btn-primario h-11 w-full rounded-full" disabled={cargando}>
                      <LogIn className="size-4" aria-hidden />
                      {cargando ? 'Ingresando…' : 'Ingresar'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
