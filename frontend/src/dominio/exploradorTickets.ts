import type { SugerenciaTicket } from '../api/tipos'
import { ESTADOS, PRIORIDADES } from './estados'

export type Opcion = { valor: string; etiqueta: string; detalle?: string }
export type Criterio = { clave: string; etiqueta: string; grupos?: SugerenciaTicket['grupo'][]; opciones?: Opcion[]; multiple?: boolean; fechas?: [string, string] }

const lista = (valores: Record<string, string>) => Object.entries(valores).map(([valor, etiqueta]) => ({ valor, etiqueta }))
export const ORIGENES_EXPLORADOR = lista({
  usuario: 'Portal · Reporte propio o de oficina', usuario_por_companero: 'Portal · Reporte para un compañero',
  tecnico: 'Registro de técnico', administrador: 'Registro de administrador', automatico: 'Registro automático',
})
export const SLA_EXPLORADOR = lista({ en_tiempo: 'En tiempo', riesgo: 'En riesgo', vencido: 'Vencido', incumplido: 'Incumplido al cerrar' })

export const CRITERIOS_TICKETS: Criterio[] = [
  { clave: 'oficina_id', etiqueta: 'Oficina', grupos: ['oficinas'], multiple: true },
  { clave: 'zona_id', etiqueta: 'Zona', grupos: ['zonas'], multiple: true },
  { clave: 'activo_id', etiqueta: 'Equipo o componente', grupos: ['equipos', 'componentes'], multiple: true },
  { clave: 'conjunto_id', etiqueta: 'Conjunto', grupos: ['conjuntos'], multiple: true },
  { clave: 'historial_usuario_id', etiqueta: 'Historial de persona', grupos: ['personas'] },
  { clave: 'relacion_historial', etiqueta: 'Relación con la persona', opciones: lista({
    todos: 'Todos los relacionados', creados: 'Creados por esta persona', afectado: 'Incidencias personales',
    terceros: 'Reportes para otros o la oficina', asignados: 'Asignados para atender',
  }) },
  { clave: 'afectado_id', etiqueta: 'Persona afectada', grupos: ['personas'], multiple: true },
  { clave: 'reportante_id', etiqueta: 'Persona que reportó', grupos: ['personas'], multiple: true },
  { clave: 'tecnico_id', etiqueta: 'Técnico asignado', grupos: ['personas'], multiple: true },
  { clave: 'participante_id', etiqueta: 'Participó en atención', grupos: ['personas'], multiple: true },
  { clave: 'solucion_por_id', etiqueta: 'Registró la solución', grupos: ['personas'], multiple: true },
  { clave: 'cerrado_por_id', etiqueta: 'Cerrado por', grupos: ['personas'], multiple: true },
  { clave: 'estado', etiqueta: 'Estado', opciones: Object.values(ESTADOS).map(({ clave, texto }) => ({ valor: clave, etiqueta: texto })), multiple: true },
  { clave: 'prioridad', etiqueta: 'Prioridad', opciones: Object.values(PRIORIDADES).map(({ clave, texto }) => ({ valor: clave, etiqueta: texto })), multiple: true },
  { clave: 'categoria', etiqueta: 'Categoría', multiple: true },
  { clave: 'tipo_activo', etiqueta: 'Tipo de equipo' },
  { clave: 'codigo_patrimonial', etiqueta: 'Código patrimonial' },
  { clave: 'vinculacion', etiqueta: 'Vinculación de equipo', opciones: lista({ compartido: 'Equipo compartido de oficina', sin_identificar: 'Sin equipo identificado' }) },
  { clave: 'reporte_para', etiqueta: 'A quién se reportó', opciones: lista({ propio: 'Reporte propio', companero: 'Para un compañero', oficina: 'Incidencia general de oficina' }), multiple: true },
  { clave: 'sistema_afectado', etiqueta: 'Programa específico' },
  { clave: 'origen', etiqueta: 'Origen del reporte', opciones: ORIGENES_EXPLORADOR, multiple: true },
  { clave: 'alcance', etiqueta: 'Alcance', opciones: lista({ equipo: 'Equipo', conjunto: 'Conjunto', programa: 'Programa o sistema', servicio: 'Servicio', pendiente: 'Por identificar' }), multiple: true },
  { clave: 'sin_asignar', etiqueta: 'Asignación', opciones: lista({ 1: 'Sin asignar' }) },
  { clave: 'sla', etiqueta: 'SLA', opciones: SLA_EXPLORADOR },
  { clave: 'falla_fisica_confirmada', etiqueta: 'Falla física confirmada', opciones: lista({ 1: 'Confirmada' }) },
  { clave: 'diagnostico', etiqueta: 'Diagnóstico', opciones: lista({ pendiente: 'Causa pendiente', con_causa: 'Causa identificada', sin_falla: 'Sin falla física confirmada' }) },
  { clave: 'creacion', etiqueta: 'Fecha de creación', fechas: ['creado_desde', 'creado_hasta'] },
  { clave: 'cierre', etiqueta: 'Fecha de cierre', fechas: ['cierre_desde', 'cierre_hasta'] },
  { clave: 'con_valoracion', etiqueta: 'Con valoración', opciones: lista({ 1: 'Valorados' }) },
  { clave: 'valoracion', etiqueta: 'Calificación', opciones: lista({ sin: 'Sin valoración', 1: '1 estrella', 2: '2 estrellas', 3: '3 estrellas', 4: '4 estrellas', 5: '5 estrellas' }) },
]

export const CRITERIO_POR_CLAVE = Object.fromEntries(CRITERIOS_TICKETS.map(item => [item.clave, item]))
export const REFERENCIAS_EXPLORADOR = CRITERIOS_TICKETS.filter(filtro => filtro.grupos).map(filtro => filtro.clave)
export const GRUPOS_BUSQUEDA = {
  conjuntos: 'Conjuntos', equipos: 'Equipos', componentes: 'Componentes', personas: 'Personas',
  oficinas: 'Oficinas', zonas: 'Zonas', tickets: 'Tickets y coincidencias de texto',
}

export function normalizarBusqueda(texto: string) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export function fechaCalendario(desplazamiento = 0) {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts()
  const parte = (clave: string) => Number(partes.find(item => item.type === clave)?.value)
  return new Date(Date.UTC(parte('year'), parte('month') - 1, parte('day') + desplazamiento)).toISOString().slice(0, 10)
}

export type RegresoExplorador = { url: string; posicion: number }
export const claveScrollTickets = (clave: string) => `tickets.posicion.${clave}`
