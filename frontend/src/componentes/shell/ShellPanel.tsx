/**
 * Shell del panel TI.
 *
 * Marco institucional de estilo ERP: barra lateral y cabecera sólidas con divisores
 * de 1px sobre lienzo técnico neutro. Tres estados en escritorio: expandida (iconos
 * y texto), contraída (solo iconos con tooltip y submenús flotantes) y oculta.
 * En móvil/tableta funciona como cajón con fondo atenuado.
 *
 * El menú sale de los permisos: lo que el backend no autoriza, no se ve.
 */

import {
  BarChart3,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  FileSpreadsheet,
  Gauge,
  LogOut,
  Menu,
  Monitor,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react'
import * as Tooltip from '@radix-ui/react-tooltip'
import * as Popover from '@radix-ui/react-popover'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { cn } from '../../lib/cn'
import { useTiempoReal } from '../../api/tiempoReal'
import { useSesion } from '../../estado/useSesion'
import { Button } from '../base/Button'
import { InsigniaRol } from '../base/Estructura'
import { AvatarCuenta } from '../dominio/AvatarCuenta'
import { PopoverSimple } from '../base/Sobreposiciones'
import { BotonTema } from '../base/BotonTema'
import { LogoMesa } from '../base/LogoMesa'
import { CampanaNotificaciones } from '../dominio/CampanaNotificaciones'
import { AnuncioGlobalModal } from '../dominio/AnuncioGlobalModal'
import { ChatbotTI } from '../dominio/ChatbotTI'
import './NavegacionTI.css'

type Entrada = {
  clave: string
  texto: string
  ruta: string
  icono: typeof Gauge
  permiso?: string
  contador?: number
  separadorAntes?: boolean
  hijos?: Entrada[]
}

type ModoBarra = 'expandida' | 'contraida' | 'oculta'

const CLAVE_BARRA = 'ma.barra'

/** El menú, en el orden en que se recorre trabajando. */
function menuDelPanel(permisos: string[], esAdmin: boolean, contadores: Record<string, number> = {}): Entrada[] {
  const puede = (permiso?: string) => !permiso || esAdmin || permisos.includes(permiso)
  const equipos = [
    { clave: 'inventario', texto: 'Inventario', ruta: '/panel/equipos', icono: Monitor, permiso: 'equipos.ver' },
    { clave: 'calidad', texto: 'Calidad', ruta: '/panel/equipos/calidad', icono: FileSpreadsheet, permiso: 'equipos.ver' },
    { clave: 'importar', texto: 'Importar', ruta: '/panel/equipos/importar', icono: FileSpreadsheet, permiso: 'equipos.importar' },
    { clave: 'anual', texto: 'Inventario anual', ruta: '/panel/inventario-anual', icono: CalendarClock, permiso: 'equipos.campanas' },
  ].filter((entrada) => puede(entrada.permiso))
  const otros = [
    { clave: 'conocimiento', texto: 'Base de conocimiento', ruta: '/panel/conocimiento', icono: BookOpen, permiso: 'kb.ver' },
    { clave: 'auditoria', texto: 'Auditoría', ruta: '/panel/auditoria', icono: ShieldCheck, permiso: 'auditoria.ver' },
    { clave: 'configuracion', texto: 'Configuración', ruta: '/panel/configuracion', icono: Settings, permiso: 'configuracion.ver' },
  ].filter((entrada) => puede(entrada.permiso))
  const entradas: Entrada[] = [
    { clave: 'resumen', texto: 'Resumen', ruta: '/panel', icono: Gauge },
    { clave: 'tickets', texto: 'Tickets', ruta: '/panel/tickets', icono: ClipboardList, permiso: 'tickets.operar' },
    ...(equipos.length ? [{ clave: 'equipos', texto: 'Equipos', ruta: '/panel/equipos', icono: Monitor, hijos: equipos }] : []),
    { clave: 'organizacion', texto: 'Zonas y oficinas', ruta: '/panel/organizacion', icono: Network, permiso: 'org.ver' },
    { clave: 'usuarios', texto: 'Usuarios', ruta: '/panel/usuarios', icono: Users, permiso: 'usuarios.ver' },
    { clave: 'equipo-ti', texto: 'Equipo TI', ruta: '/panel/equipo-ti', icono: Users, permiso: 'horarios.ver' },
    { clave: 'analisis', texto: 'Análisis IA', ruta: '/panel/analisis', icono: BarChart3, permiso: 'analitica.ver' },
    { clave: 'reportes', texto: 'Reportes', ruta: '/panel/reportes', icono: FileSpreadsheet, permiso: 'reportes.ver' },
    ...(otros.length ? [{ clave: 'mas', texto: 'Más', ruta: otros[0].ruta, icono: BookOpen, hijos: otros }] : []),
  ]

  return entradas
    .filter((entrada) => puede(entrada.permiso))
    .map((entrada) => ({ ...entrada, contador: contadores[entrada.clave] }))
}

function leerModoGuardado(): ModoBarra {
  try {
    const guardado = localStorage.getItem(CLAVE_BARRA)
    return guardado === 'contraida' || guardado === 'oculta' ? guardado : 'expandida'
  } catch {
    return 'expandida'
  }
}

export function ShellPanel({ children }: { children: ReactNode }) {
  const sesion = useSesion()
  useTiempoReal('notificaciones')
  const navegar = useNavigate()
  const ubicacion = useLocation()

  const [modo, setModo] = useState<ModoBarra>(() => leerModoGuardado())
  const [cajonAbierto, setCajonAbierto] = useState(false)
  const [cuentaAbierta, setCuentaAbierta] = useState(false)
  const navRef = useRef<HTMLElement>(null)

  const guardarModo = (siguiente: ModoBarra) => {
    setModo(siguiente)
    try {
      localStorage.setItem(CLAVE_BARRA, siguiente)
    } catch {
      // Sin almacenamiento local el estado solo dura la sesión
    }
  }

  // Al cambiar de ruta en móvil el cajón se cierra: si no, tapa la pantalla nueva
  useEffect(() => setCajonAbierto(false), [ubicacion.pathname])

  // Escape cierra el cajón; Ctrl+B alterna entre expandida y contraída
  useEffect(() => {
    const alTeclado = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setCajonAbierto(false)
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'b') {
        evento.preventDefault()
        setModo((actual) => (actual === 'expandida' ? 'contraida' : 'expandida'))
      }
    }
    window.addEventListener('keydown', alTeclado)
    return () => window.removeEventListener('keydown', alTeclado)
  }, [])

  // Foco atrapado dentro del cajón en móvil mientras está abierto
  useEffect(() => {
    if (!cajonAbierto) return
    const nav = navRef.current
    if (!nav) return
    const enfocables = () =>
      Array.from(nav.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')).filter((el) => el.offsetParent !== null)
    const alTabulador = (evento: KeyboardEvent) => {
      const lista = enfocables()
      if (lista.length === 0) return
      const primero = lista[0]
      const ultimo = lista[lista.length - 1]
      if (evento.shiftKey && document.activeElement === primero) {
        evento.preventDefault()
        ultimo.focus()
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault()
        primero.focus()
      }
    }
    nav.addEventListener('keydown', alTabulador)
    return () => nav.removeEventListener('keydown', alTabulador)
  }, [cajonAbierto])

  const menu = menuDelPanel(sesion.permisos, sesion.esAdmin)

  /** Cierra el menú de la cuenta y va a la ruta: si no, el menú sigue abierto encima. */
  const irA = (ruta: string) => {
    setCuentaAbierta(false)
    navegar(ruta)
  }

  const salir = async () => {
    await sesion.salir()
    navegar('/acceder')
  }

  const contraida = modo === 'contraida'
  const oculta = modo === 'oculta'

  return (
    <div className="min-h-dvh bg-background">
      {/* ══ Cajón de navegación (móvil/tableta) ═════════════════ */}
      {cajonAbierto ? (
        <div
          className="fixed inset-0 z-30 lg:hidden"
          style={{ backgroundColor: 'var(--sombra-atenuacion)' }}
          onClick={() => setCajonAbierto(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* La barra se oculta por completo en escritorio cuando el modo es "oculta";
          en móvil el cajón sigue disponible con el botón de menú. */}
      <nav
        ref={navRef}
        aria-label="Navegación del panel"
        className={cn(
          'ti-navegacion fixed inset-y-0 left-0 z-40 flex flex-col transition-[width,transform] duration-[var(--transition-ui-slow)]',
          'w-56',
          contraida ? 'lg:w-14' : 'lg:w-56',
          oculta && 'lg:hidden',
          cajonAbierto ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className={cn('flex h-12 shrink-0 items-center gap-2.5 px-3', contraida && 'lg:justify-center lg:px-0')}>
          <span className="inline-flex size-7 shrink-0 items-center justify-center overflow-hidden">
            <LogoMesa />
          </span>
          {!contraida ? (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-bold tracking-tight text-nav-foreground">Mesa de Ayuda TI</p>
              <p className="truncate text-[11px] text-nav-muted">{sesion.nombreInstitucion}</p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setCajonAbierto(false)}
            className="rounded-[var(--radius-badge)] p-1 text-nav-muted hover:bg-nav-foreground/10 hover:text-nav-foreground lg:hidden"
            aria-label="Cerrar el menú"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <ul className="sin-barra flex-1 overflow-y-auto">
          {menu.map((entrada) => (
            <EntradaMenu key={entrada.clave} entrada={entrada} contraida={contraida} />
          ))}
        </ul>

        {/* Colapsar: en móvil no aplica, la barra ya es un cajón */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => guardarModo(contraida ? 'expandida' : 'contraida')}
            className={cn(
              'hidden w-full items-center gap-2 lg:flex',
              contraida && 'justify-center px-0',
            )}
            aria-label={contraida ? 'Ampliar el menú' : 'Reducir el menú a iconos'}
            aria-pressed={contraida}
            aria-expanded={!contraida}
          >
            <PanelLeftClose size={18} aria-hidden="true" className={cn('shrink-0 transition-transform', contraida && 'rotate-180')} />
            {!contraida ? <span>Contraer barra</span> : null}
          </button>
        </div>
      </nav>

      {/* ══ Columna principal ═════════════════════════════════════ */}
      <div
        className={cn(
          'flex min-h-dvh flex-col transition-[padding] duration-[var(--transition-ui-slow)]',
          oculta ? 'lg:pl-0' : contraida ? 'lg:pl-14' : 'lg:pl-56',
        )}
      >
        <header className="ti-barra-superior sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2.5 px-3 sm:px-4 lg:px-5">
          <Button
            variante="fantasma"
            soloIcono
            tamano="sm"
            className="lg:hidden text-nav-foreground hover:bg-nav-foreground/10"
            onClick={() => setCajonAbierto(true)}
            aria-label="Abrir el menú"
          >
            <Menu size={18} aria-hidden="true" />
          </Button>
          {oculta ? (
            <Button
              variante="fantasma"
              soloIcono
              tamano="sm"
              className="hidden lg:inline-flex text-nav-foreground hover:bg-nav-foreground/10"
              onClick={() => guardarModo('expandida')}
              aria-label="Mostrar el menú"
              aria-expanded={false}
            >
              <PanelLeftOpen size={18} aria-hidden="true" />
            </Button>
          ) : null}

          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{sesion.nombreInstitucion}</h1>

          <div className="flex items-center gap-1.5">
            <CampanaNotificaciones />
            <AnuncioGlobalModal />

            <BotonTema compacto />

            <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-nav-foreground/15 sm:block" />

            <PopoverSimple
              alineado="end"
              ancho="w-72"
              disparador={
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-[var(--radius-control)] px-2 py-1 transition-colors hover:bg-nav-foreground/10"
                  aria-label="Abrir el menú de la cuenta"
                >
                  <AvatarCuenta tamano="sm" />
                  <span className="hidden min-w-0 text-left leading-tight sm:block">
                    <span className="block max-w-40 truncate text-xs font-semibold text-nav-foreground">{sesion.usuario?.nombre}</span>
                    <span className="block truncate text-[11px] text-nav-muted">
                      {sesion.usuario?.administrador_principal ? 'Administrador principal' : textoRol(sesion.rol)}
                    </span>
                  </span>
                </button>
              }
              contenido={
                <div className="flex flex-col gap-2">
                  {/* Cabecera compacta de identidad sin cortes de línea */}
                  <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-surface-2/60 p-3">
                    <AvatarCuenta tamano="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">{sesion.usuario?.nombre}</p>
                      <p className="truncate text-xs text-muted-foreground">{sesion.usuario?.email}</p>
                      <div className="mt-1.5 [&_span]:whitespace-nowrap [&_span]:px-2 [&_span]:py-0.5 [&_span]:text-[10.5px]">
                        <InsigniaRol rol={sesion.rol} principal={sesion.usuario?.administrador_principal} />
                      </div>
                    </div>
                  </div>

                  {/* Opciones de la cuenta */}
                  <ul className="flex flex-col gap-0.5">
                    <OpcionMenu icono={<User size={15} aria-hidden="true" />} texto="Mi perfil" onClick={() => irA('/panel/perfil')} />
                    {sesion.puede('tickets.operar') ? (
                      <OpcionMenu
                        icono={<ClipboardList size={15} aria-hidden="true" />}
                        texto="Mis asignaciones"
                        onClick={() => irA('/panel/tickets?vista=mios')}
                      />
                    ) : null}
                    {sesion.puede('configuracion.ver') ? (
                      <OpcionMenu
                        icono={<Settings size={15} aria-hidden="true" />}
                        texto="Configuración"
                        onClick={() => irA('/panel/configuracion')}
                      />
                    ) : null}
                    {sesion.puede('usuarios.ver') ? (
                      <OpcionMenu icono={<Users size={15} aria-hidden="true" />} texto="Usuarios" onClick={() => irA('/panel/usuarios')} />
                    ) : null}
                  </ul>

                  <div className="border-t border-border/70 pt-1.5">
                    <button
                      type="button"
                      onClick={() => void salir()}
                      className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-[13px] font-semibold text-destructive-strong transition-colors hover:bg-destructive-soft"
                    >
                      <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-destructive-soft text-destructive-strong transition-colors group-hover:bg-destructive/15">
                        <LogOut size={14} />
                      </span>
                      Cerrar sesión
                    </button>
                  </div>
                </div>
              }
              abierto={cuentaAbierta}
              alCambiar={setCuentaAbierta}
            />
          </div>
        </header>

        <main className="min-w-0 flex-1 px-3 py-3 sm:px-4 sm:py-4 lg:px-5 lg:py-4">
          <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-3.5">{children}</div>
        </main>
        <ChatbotTI />
      </div>
    </div>
  )
}

/** Una entrada del menú: enlace (o grupo con submenú flotante al contraer). */
function EntradaMenu({ entrada, contraida }: { entrada: Entrada; contraida: boolean }) {
  const activo = useActivo(entrada)
  const { pathname } = useLocation()
  const grupoId = useId()
  const [extendido, setExtendido] = useState(true)
  const [submenuAbierto, setSubmenuAbierto] = useState(false)
  const esGrupo = Boolean(entrada.hijos?.length)
  const plegable = (entrada.hijos?.length ?? 0) >= 3

  useEffect(() => {
    if (activo) setExtendido(true)
  }, [pathname, activo])

  const controlGrupo = plegable ? (
    <button
      type="button"
      className="ti-nav-toggle"
      aria-label={`${extendido ? 'Contraer' : 'Extender'} ${entrada.texto}`}
      aria-expanded={extendido}
      aria-controls={grupoId}
      onClick={() => setExtendido((valor) => !valor)}
    >
      <ChevronDown size={16} className={extendido ? '' : '-rotate-90'} aria-hidden="true" />
    </button>
  ) : null

  // Grupo contraído en escritorio: icono + submenú flotante.
  // En móvil la barra siempre es un cajón expandido.
  if (contraida && esGrupo) {
    return (
      <>
        <li className="relative hidden lg:block">
          <Tooltip.Provider delayDuration={150}>
            <Tooltip.Root>
              <Popover.Root open={submenuAbierto} onOpenChange={setSubmenuAbierto}>
                <Tooltip.Trigger asChild>
                  <Popover.Trigger asChild>
                    <button
                      type="button"
                      aria-label={entrada.texto}
                      data-activo={activo || undefined}
                      className="flex w-full items-center justify-center px-0"
                    >
                      <entrada.icono size={20} data-modulo={entrada.clave} className="ti-nav-icono shrink-0" aria-hidden="true" />
                      {entrada.contador ? (
                        <span className="cifra absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-[var(--radius-badge)] bg-destructive px-1 text-[10px] font-bold text-primary-foreground">
                          {entrada.contador}
                        </span>
                      ) : null}
                    </button>
                  </Popover.Trigger>
                </Tooltip.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    side="right"
                    sideOffset={6}
                    aria-label={`Opciones de ${entrada.texto}`}
                    className="ti-nav-flotante z-50 min-w-48 rounded-[var(--radius-panel)] p-1.5"
                  >
                    <p className="mb-1 border-b border-border px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                      {entrada.texto}
                    </p>
                    {entrada.hijos!.map((hijo) => (
                      <NavLink
                        key={hijo.clave}
                        to={hijo.ruta}
                        onClick={() => setSubmenuAbierto(false)}
                        end
                        className={({ isActive }) =>
                          cn(
                            'block rounded-[var(--radius-badge)] px-2.5 py-1.5 text-[13px]',
                            isActive
                              ? 'border-l-2 border-primary bg-primary-soft font-semibold text-primary-strong'
                              : 'text-foreground hover:bg-muted',
                          )
                        }
                      >
                        {hijo.texto}
                      </NavLink>
                    ))}
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="right"
                  sideOffset={8}
                  className="z-50 rounded-[var(--radius-badge)] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground shadow-popover"
                >
                  {entrada.texto}
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          </Tooltip.Provider>
        </li>
        <li className="relative lg:hidden">
          <NavLink
            to={entrada.ruta}
            aria-label={entrada.texto}
            data-activo={activo || undefined}
            className="flex items-center gap-2.5 px-2.5 pr-9"
          >
            <entrada.icono size={20} data-modulo={entrada.clave} className="ti-nav-icono shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{entrada.texto}</span>
          </NavLink>
          {controlGrupo}
          {extendido || !plegable ? <GrupoExpandido entrada={entrada} id={grupoId} /> : null}
        </li>
      </>
    )
  }

  const enlace = (
    <NavLink
      to={entrada.ruta}
      aria-label={entrada.texto}
      data-activo={activo || undefined}
      end={entrada.ruta === '/panel'}
      className={cn(
        'flex items-center gap-2.5 px-2.5',
        contraida && 'lg:justify-center lg:px-0',
        plegable && 'pr-9',
      )}
    >
      <entrada.icono size={20} data-modulo={entrada.clave} className="ti-nav-icono shrink-0" aria-hidden="true" />
      <span className={cn('min-w-0 flex-1 truncate', contraida && 'lg:hidden')}>{entrada.texto}</span>
      {entrada.contador ? (
        <span className="cifra shrink-0 rounded-[var(--radius-badge)] bg-destructive px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground lg:hidden">
          {entrada.contador}
        </span>
      ) : null}
      {contraida && entrada.contador ? (
        <span className="cifra absolute top-1 right-1 hidden min-w-4 items-center justify-center rounded-[var(--radius-badge)] bg-destructive px-1 text-[10px] font-bold text-primary-foreground lg:flex">
          {entrada.contador}
        </span>
      ) : null}
    </NavLink>
  )

  return (
    <li className={cn('relative', entrada.separadorAntes && 'mt-2 border-t border-nav-foreground/10 pt-2')}>
      {contraida && !esGrupo ? (
        <Tooltip.Provider delayDuration={200}>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>{enlace}</Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                side="right"
                sideOffset={8}
                className="z-50 rounded-[var(--radius-badge)] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground shadow-popover"
              >
                {entrada.texto}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      ) : (
        enlace
      )}
      {!contraida ? controlGrupo : null}
      {!contraida && esGrupo && (extendido || !plegable) ? <GrupoExpandido entrada={entrada} id={grupoId} /> : null}
    </li>
  )
}

/** La lista de hijos de un grupo, en su forma expandida. */
function GrupoExpandido({ entrada, soloMovil, id }: { entrada: Entrada; soloMovil?: boolean; id?: string }) {
  return (
    <ul id={id} className={cn(soloMovil && 'lg:hidden')}>
      {entrada.hijos!.map((hijo) => (
        <li key={hijo.clave}>
          <NavLink to={hijo.ruta} end>
            {hijo.texto}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

/**
 * `true` si la entrada o alguno de sus hijos es la ruta activa.
 */
function useActivo(entrada: Entrada): boolean {
  const { pathname } = useLocation()
  if (entrada.ruta === '/panel') return pathname === '/panel'
  if (entrada.hijos?.length) return entrada.hijos.some((hijo) => pathname.startsWith(hijo.ruta.split('?')[0]))
  return pathname === entrada.ruta.split('?')[0] || pathname.startsWith(`${entrada.ruta.split('?')[0]}/`)
}

function textoRol(rol: string | null): string {
  if (rol === 'administrador') return 'Administrador'
  if (rol === 'tecnico') return 'Equipo TI'
  if (rol === 'usuario') return 'Usuario'
  return ''
}

/** Una opción del menú de la cuenta: icono, texto y acción al pulsarla. */
function OpcionMenu({
  icono,
  texto,
  onClick,
}: {
  icono: ReactNode
  texto: string
  onClick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="group flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-[13px] font-semibold text-foreground transition-colors hover:bg-surface-2/80"
      >
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted-foreground transition-colors group-hover:bg-primary-soft group-hover:text-primary-strong">
          {icono}
        </span>
        {texto}
      </button>
    </li>
  )
}
