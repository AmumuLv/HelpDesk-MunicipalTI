/**
 * Tablero de rutas con cascarón persistente (`<Outlet />`).
 *
 * El Shell (barra superior, menú lateral o barra inferior móvil y WebSocket)
 * permanece montado al navegar entre secciones: cero parpadeos ni pantallas en
 * blanco al cambiar de pestaña.
 */

import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'

import { ErrorState, NoPermission, SkeletonPanel } from './componentes/base/Estructura'
import { ShellPanel } from './componentes/shell/ShellPanel'
import { ShellPortal } from './componentes/shell/ShellPortal'
import { ProveedorAvisos } from './estado/Avisos'
import { useSesion } from './estado/useSesion'
import { Acceso } from './paginas/Acceso'
import { Instalacion } from './paginas/Instalacion'
import { Ayuda } from './paginas/portal/Ayuda'
import { Inicio } from './paginas/portal/Inicio'
import { MisEquipos } from './paginas/portal/MisEquipos'
import { MisTickets } from './paginas/portal/MisTickets'
import { Perfil } from './paginas/portal/Perfil'
import { Reportar } from './paginas/portal/Reportar'

const cargarResumen = () => import('./paginas/panel/Resumen')
const cargarBandeja = () => import('./paginas/panel/Bandeja')
const cargarEquipos = () => import('./paginas/panel/Equipos')
const cargarEquipoTi = () => import('./paginas/panel/EquipoTi')
const cargarAnalisis = () => import('./paginas/panel/Analisis')
const cargarReportes = () => import('./paginas/panel/Reportes')
const cargarConocimiento = () => import('./paginas/panel/Conocimiento')
const cargarAuditoria = () => import('./paginas/panel/Auditoria')
const cargarConfiguracion = () => import('./paginas/panel/Configuracion')

const Resumen = lazy(() => cargarResumen().then((m) => ({ default: m.Resumen })))
const Bandeja = lazy(() => cargarBandeja().then((m) => ({ default: m.Bandeja })))
const RegistrarTicketManual = lazy(() =>
  import('./paginas/panel/RegistrarTicketManual').then((m) => ({ default: m.RegistrarTicketManual })),
)
const TicketDetalle = lazy(() => import('./paginas/panel/TicketDetalle').then((m) => ({ default: m.TicketDetalle })))
const Equipos = lazy(() => cargarEquipos().then((m) => ({ default: m.Equipos })))
const FichaEquipo = lazy(() => import('./paginas/panel/FichaEquipo').then((m) => ({ default: m.FichaEquipo })))
const CalidadInventario = lazy(() => import('./paginas/panel/CalidadInventario').then((m) => ({ default: m.CalidadInventario })))
const ImportarInventario = lazy(() => import('./paginas/panel/ImportarInventario').then((m) => ({ default: m.ImportarInventario })))
const InventarioAnual = lazy(() => import('./paginas/panel/InventarioAnual').then((m) => ({ default: m.InventarioAnual })))
const Organizacion = lazy(() => import('./paginas/panel/Organizacion').then((m) => ({ default: m.Organizacion })))
const PerfilZona = lazy(() => import('./paginas/panel/PerfilOrganizacion').then((m) => ({ default: m.PerfilZona })))
const PerfilOficina = lazy(() => import('./paginas/panel/PerfilOrganizacion').then((m) => ({ default: m.PerfilOficina })))
const Usuarios = lazy(() => import('./paginas/panel/Usuarios').then((m) => ({ default: m.Usuarios })))
const PerfilUsuario = lazy(() => import('./paginas/panel/PerfilUsuario').then((m) => ({ default: m.PerfilUsuario })))
const EquipoTi = lazy(() => cargarEquipoTi().then((m) => ({ default: m.EquipoTi })))
const PerfilTecnico = lazy(() => import('./paginas/panel/PerfilTecnico').then((m) => ({ default: m.PerfilTecnico })))
const Analisis = lazy(() => cargarAnalisis().then((m) => ({ default: m.Analisis })))
const Reportes = lazy(() => cargarReportes().then((m) => ({ default: m.Reportes })))
const Conocimiento = lazy(() => cargarConocimiento().then((m) => ({ default: m.Conocimiento })))
const Auditoria = lazy(() => cargarAuditoria().then((m) => ({ default: m.Auditoria })))
const Configuracion = lazy(() => cargarConfiguracion().then((m) => ({ default: m.Configuracion })))

const TicketUsuario = lazy(() => import('./paginas/portal/TicketUsuario').then((m) => ({ default: m.TicketUsuario })))
const Articulo = lazy(() => import('./paginas/portal/Articulo').then((m) => ({ default: m.Articulo })))
const Galeria = lazy(() => import('./paginas/Galeria').then((m) => ({ default: m.Galeria })))

function EnlaceHistoricoTickets({ asignaciones = false }: { asignaciones?: boolean }) {
  const { search, hash, state } = useLocation()
  const parametros = new URLSearchParams(search)
  const vista = asignaciones ? 'mios' : parametros.get('tab') === 'criticos' ? 'criticos' : 'cerrados'
  parametros.delete('tab')
  parametros.set('vista', vista)
  if (asignaciones) {
    parametros.delete('tecnico_id')
    parametros.delete('sin_asignar')
  }
  return <Navigate replace to={{ pathname: '/panel/tickets', search: `?${parametros}`, hash }} state={state} />
}

/** Carga diferida con la silueta del contenido, para que no salte el layout. */
function Cargando() {
  return (
    <div className="flex flex-col gap-4">
      <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      <SkeletonPanel filas={5} />
    </div>
  )
}

class ErrorDeCarga extends Error {}

function RutaDeError({ children }: { children: React.ReactNode }) {
  return (
    <LimiteDeError>
      <Suspense fallback={<Cargando />}>{children}</Suspense>
    </LimiteDeError>
  )
}

/** Captura el fallo de un módulo lazy y muestra la pantalla de reintento. */
function LimiteDeError({ children }: { children: React.ReactNode }) {
  const [fallo, setFallo] = useState(false)
  useEffect(() => {
    const alFallar = (evento: PromiseRejectionEvent) => {
      if (evento.reason instanceof ErrorDeCarga || String(evento.reason).includes('ChunkLoad')) {
        setFallo(true)
        evento.preventDefault()
      }
    }
    window.addEventListener('unhandledrejection', alFallar)
    return () => window.removeEventListener('unhandledrejection', alFallar)
  }, [])

  if (fallo) {
    return <ErrorState mensaje="No pudimos cargar esta sección." alReintentar={() => window.location.reload()} />
  }
  return <>{children}</>
}

/** Exige sesión iniciada y mantiene el Shell montado sin parpadeos al cambiar de pestaña. */
function LayoutAutenticado() {
  const sesion = useSesion()
  const ubicacion = useLocation()

  // Al cambiar de página el cascarón sigue montado: sin esto se conserva el
  // desplazamiento anterior y la nueva página aparece a media altura.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [ubicacion.pathname])

  // Precarga silenciosa de las pestañas principales del panel TI para cambios instantáneos.
  useEffect(() => {
    if (!sesion.esTecnico) return
    const timer = window.setTimeout(() => {
      void Promise.allSettled([
        cargarResumen(),
        cargarBandeja(),
        cargarEquipos(),
        cargarEquipoTi(),
        cargarAnalisis(),
        cargarReportes(),
        cargarConocimiento(),
        cargarAuditoria(),
        cargarConfiguracion(),
      ])
    }, 600)
    return () => window.clearTimeout(timer)
  }, [sesion.esTecnico])

  if (sesion.cargando) return <Cargando />
  if (!sesion.usuario) {
    return (
      <Navigate
        to={ubicacion.pathname.startsWith('/panel') ? '/acceder/ti' : '/acceder'}
        state={{ desde: ubicacion.pathname + ubicacion.search }}
        replace
      />
    )
  }

  const contenido = (
    <RutaDeError>
      <Outlet />
    </RutaDeError>
  )

  return sesion.esTecnico ? <ShellPanel>{contenido}</ShellPanel> : <ShellPortal>{contenido}</ShellPortal>
}

/** Exige el panel TI: un usuario normal no entra, aunque escriba la URL. */
function SoloEquipoTi({ children }: { children: React.ReactNode }) {
  const sesion = useSesion()
  if (!sesion.esTecnico) {
    return <NoPermission queIntentas="el panel del equipo TI" />
  }
  return <>{children}</>
}

/** Exige un permiso concreto: el enlace ya no está, pero la URL puede escribirse. */
function ExigePermiso({ permiso, children }: { permiso: string; children: React.ReactNode }) {
  const sesion = useSesion()
  if (!sesion.puede(permiso)) {
    return <NoPermission queIntentas="esta sección" permiso={permiso} />
  }
  return <>{children}</>
}

/** Raíz del sistema: cada rol entra por donde le toca trabajar. */
function RaizPorRol() {
  const sesion = useSesion()
  return sesion.esTecnico ? <Resumen /> : <Inicio />
}

export function Rutas() {
  const sesion = useSesion()

  if (sesion.cargando) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="w-full max-w-md">
          <SkeletonPanel filas={3} />
        </div>
      </div>
    )
  }

  return (
    <Routes>
      {/* Público */}
      <Route path="/acceder" element={sesion.usuario ? <Navigate to="/" replace /> : <Acceso />} />
      <Route path="/acceder/usuarios" element={sesion.usuario ? <Navigate to="/" replace /> : <Acceso acceso="usuario" />} />
      <Route path="/acceder/ti" element={sesion.usuario ? <Navigate to="/panel" replace /> : <Acceso acceso="ti" />} />
      <Route path="/instalacion" element={<Instalacion />} />

      {/* Todas las rutas autenticadas comparten el mismo Shell persistente */}
      <Route element={<LayoutAutenticado />}>
        <Route path="/" element={<RaizPorRol />} />
        <Route path="/reportar" element={<Reportar />} />
        <Route path="/mis-tickets" element={<MisTickets />} />
        <Route path="/mis-tickets/:id" element={<TicketUsuario />} />
        <Route path="/mis-equipos" element={<MisEquipos />} />
        <Route path="/ayuda" element={<Ayuda />} />
        <Route path="/ayuda/:id" element={<Articulo />} />
        <Route path="/perfil" element={<Perfil />} />

        {/* Panel del equipo TI */}
        <Route path="/panel" element={<SoloEquipoTi><Resumen /></SoloEquipoTi>} />
        <Route path="/panel/mis-equipos" element={<SoloEquipoTi><MisEquipos /></SoloEquipoTi>} />
        <Route path="/panel/ayuda" element={<SoloEquipoTi><Ayuda /></SoloEquipoTi>} />
        <Route path="/panel/ayuda/:id" element={<SoloEquipoTi><Articulo /></SoloEquipoTi>} />
        <Route path="/panel/perfil" element={<SoloEquipoTi><Perfil /></SoloEquipoTi>} />
        <Route path="/panel/tickets" element={<SoloEquipoTi><ExigePermiso permiso="tickets.operar"><Bandeja /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/mis-asignaciones" element={<SoloEquipoTi><ExigePermiso permiso="tickets.operar"><EnlaceHistoricoTickets asignaciones /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/cerrados" element={<SoloEquipoTi><ExigePermiso permiso="tickets.operar"><EnlaceHistoricoTickets /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/tickets/nuevo" element={<SoloEquipoTi><ExigePermiso permiso="tickets.crear"><RegistrarTicketManual /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/tickets/:id" element={<SoloEquipoTi><ExigePermiso permiso="tickets.operar"><TicketDetalle /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipos" element={<SoloEquipoTi><ExigePermiso permiso="equipos.ver"><Equipos /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipos/nuevo" element={<SoloEquipoTi><ExigePermiso permiso="equipos.crear"><Equipos /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipos/:id" element={<SoloEquipoTi><ExigePermiso permiso="equipos.ver"><FichaEquipo /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipos/calidad" element={<SoloEquipoTi><ExigePermiso permiso="equipos.ver"><CalidadInventario /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipos/importar" element={<SoloEquipoTi><ExigePermiso permiso="equipos.importar"><ImportarInventario /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/inventario-anual" element={<SoloEquipoTi><ExigePermiso permiso="equipos.campanas"><InventarioAnual /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/organizacion" element={<SoloEquipoTi><ExigePermiso permiso="org.ver"><Organizacion /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/zonas/:id" element={<SoloEquipoTi><ExigePermiso permiso="org.ver"><PerfilZona /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/oficinas/:id" element={<SoloEquipoTi><ExigePermiso permiso="org.ver"><PerfilOficina /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/usuarios" element={<SoloEquipoTi><ExigePermiso permiso="usuarios.ver"><Usuarios /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/usuarios/:id" element={<SoloEquipoTi><ExigePermiso permiso="usuarios.ver"><PerfilUsuario /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipo-ti" element={<SoloEquipoTi><ExigePermiso permiso="horarios.ver"><EquipoTi /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/equipo-ti/:id" element={<SoloEquipoTi><ExigePermiso permiso="horarios.ver"><PerfilTecnico /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/analisis" element={<SoloEquipoTi><ExigePermiso permiso="analitica.ver"><Analisis /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/reportes" element={<SoloEquipoTi><ExigePermiso permiso="reportes.ver"><Reportes /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/conocimiento" element={<SoloEquipoTi><ExigePermiso permiso="kb.ver"><Conocimiento /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/auditoria" element={<SoloEquipoTi><ExigePermiso permiso="auditoria.ver"><Auditoria /></ExigePermiso></SoloEquipoTi>} />
        <Route path="/panel/configuracion" element={<SoloEquipoTi><ExigePermiso permiso="configuracion.ver"><Configuracion /></ExigePermiso></SoloEquipoTi>} />
      </Route>

      {import.meta.env.DEV ? (
        <Route
          path="/dev/componentes"
          element={
            <ProveedorAvisos>
              <RutaDeError>
                <Galeria />
              </RutaDeError>
            </ProveedorAvisos>
          }
        />
      ) : null}

      {/* Cualquier ruta desconocida vuelve al inicio del rol */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
