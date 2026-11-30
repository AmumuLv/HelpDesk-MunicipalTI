export const ENTIDADES_AUDITORIA: Record<string, string> = {
  usuario: 'Cuenta de usuario',
  zona: 'Zona',
  oficina: 'Oficina',
  activo: 'Equipo',
  equipo: 'Equipo',
  conjunto: 'Computadora',
  ticket: 'Ticket',
  articulo: 'Artículo',
  respuesta_rapida: 'Respuesta rápida',
  configuracion: 'Configuración',
  permiso: 'Permisos',
  permisos: 'Permisos',
  tecnico: 'Técnico TI',
  campana: 'Inventario anual',
  exportacion: 'Reporte',
  importacion: 'Importación',
  sesion: 'Sesión',
  seguridad: 'Seguridad',
  horario: 'Horario',
  ausencia: 'Ausencia',
  catalogo: 'Catálogo',
  feriado: 'Feriado',
  ia: 'Asistente IA',
}

const CAMPOS: Record<string, string> = {
  titulo: 'Título',
  cuerpo: 'Contenido',
  categoria: 'Categoría',
  resumen: 'Resumen',
  activo: 'Estado activo',
  nombre: 'Nombre',
  correo: 'Correo',
  rol: 'Rol',
  permisos: 'Permisos',
  estado: 'Estado',
  prioridad: 'Prioridad',
  pasos: 'Pasos',
  antes: 'Anterior',
  despues: 'Nuevo',
  visibilidad: 'Visibilidad',
  asunto: 'Asunto',
  descripcion: 'Descripción',
  origen: 'Origen del registro',
  codigo: 'Código',
  codigo_patrimonial: 'Código patrimonial',
  nombre_equipo: 'Nombre del equipo',
  tipo: 'Tipo',
  marca: 'Marca',
  modelo: 'Modelo',
  zona_nombre: 'Zona',
  oficina_nombre: 'Oficina',
  tecnico_nombre: 'Técnico asignado',
  responsable_nombre: 'Responsable',
  afectado_nombre: 'Persona afectada',
  reportante_nombre: 'Reportado por',
  tipo_problema: 'Tipo de problema',
  diagnostico_causa: 'Diagnóstico',
  solucion: 'Solución',
  capacidad_diaria: 'Capacidad diaria',
  disponibilidad: 'Disponibilidad',
  creados: 'Registros creados',
  actualizados: 'Registros actualizados',
  omitidos: 'Registros omitidos',
  errores: 'Errores detectados',
  total: 'Total procesado',
  archivo: 'Archivo',
  motivo: 'Motivo',
  formato: 'Formato',
  resultado: 'Resultado',
}

const VALORES_LEGIBLES: Record<string, string> = {
  equipo_ti: 'Solo equipo TI',
  todos: 'Todos los usuarios',
  nuevo: 'Nuevo',
  en_progreso: 'En progreso',
  en_espera: 'En espera',
  cerrado: 'Cerrado',
  critica: 'Crítica',
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
  administrador: 'Administrador',
  tecnico: 'Técnico TI',
  usuario: 'Usuario',
  manual: 'Registro manual',
  portal: 'Portal de ayuda',
  operativo: 'Operativo',
  en_reparacion: 'En reparación',
  de_baja: 'De baja',
  exito: 'Completado',
  ok: 'Completado',
  error: 'Con error',
  fallido: 'Fallido',
  denegado: 'Denegado',
  bloqueado: 'Bloqueado',
  excel: 'Excel',
  pdf: 'PDF',
  csv: 'CSV',
}

const CAMPOS_INTERNOS = new Set([
  'actualizado_en',
  'creado_en',
  '_id',
  'id',
  'version',
  'lote_id',
  'solicitud_id',
  'entidad_id',
  'ip',
  'user_agent',
])

const ACENTOS_COMUNES: [RegExp, string][] = [
  [/\bEdicion\b/g, 'Edición'],
  [/\bedicion\b/g, 'edición'],
  [/\bCreacion\b/g, 'Creación'],
  [/\bcreacion\b/g, 'creación'],
  [/\bEliminacion\b/g, 'Eliminación'],
  [/\beliminacion\b/g, 'eliminación'],
  [/\bImportacion\b/g, 'Importación'],
  [/\bimportacion\b/g, 'importación'],
  [/\bExportacion\b/g, 'Exportación'],
  [/\bexportacion\b/g, 'exportación'],
  [/\bConfiguracion\b/g, 'Configuración'],
  [/\bconfiguracion\b/g, 'configuración'],
  [/\bActualizacion\b/g, 'Actualización'],
  [/\bactualizacion\b/g, 'actualización'],
  [/\bArticulo\b/g, 'Artículo'],
  [/\barticulo\b/g, 'artículo'],
  [/\bTecnico\b/g, 'Técnico'],
  [/\btecnico\b/g, 'técnico'],
  [/\bSesion\b/g, 'Sesión'],
  [/\bsesion\b/g, 'sesión'],
  [/\bContrasena\b/g, 'Contraseña'],
  [/\bcontrasena\b/g, 'contraseña'],
  [/\bCodigo\b/g, 'Código'],
  [/\bcodigo\b/g, 'código'],
  [/\bPagina\b/g, 'Página'],
  [/\bInformacion\b/g, 'Información'],
  [/\bVerificacion\b/g, 'Verificación'],
  [/\bAsignacion\b/g, 'Asignación'],
]

/** Convierte textos de auditoría con códigos internos o sin tildes en lenguaje natural claro. */
export function limpiarTextoAuditoria(texto?: string | null): string {
  if (!texto) return ''
  let limpio = texto.trim()
  // Reemplaza códigos de lote tipo IMP-20261129231348-e61fc89d por una frase legible con fecha
  limpio = limpio.replace(
    /\bIMP-(\d{4})(\d{2})(\d{2})\d{6}-[a-f0-9]+\b/gi,
    (_, anio: string, mes: string, dia: string) => `Importación del ${dia}/${mes}/${anio}`,
  )
  limpio = limpio.replace(
    /\bEXP-(\d{4})(\d{2})(\d{2})\d{6}-[a-f0-9]+\b/gi,
    (_, anio: string, mes: string, dia: string) => `Reporte del ${dia}/${mes}/${anio}`,
  )
  // Oculta identificadores técnicos hexadecimales de 24 caracteres (MongoDB ObjectId)
  limpio = limpio.replace(/\s*\(?[a-f0-9]{24}\)?/gi, '')
  for (const [patron, reemplazo] of ACENTOS_COMUNES) {
    limpio = limpio.replace(patron, reemplazo)
  }
  return limpio.replace(/\s{2,}/g, ' ').trim()
}

function aplanar(datos: Record<string, unknown> | null | undefined, prefijo = ''): Record<string, unknown> {
  const valores: Record<string, unknown> = {}
  const entradas = Object.entries(datos ?? {})
  const claves = new Set(entradas.map(([k]) => k))
  for (const [clave, valor] of entradas) {
    if (CAMPOS_INTERNOS.has(clave)) continue
    // Si existe la versión legible *_nombre, ocultamos el *_id técnico
    if (clave.endsWith('_id')) {
      const base = clave.slice(0, -3)
      if (claves.has(`${base}_nombre`) || claves.has(base)) continue
      if (typeof valor === 'string' && /^[a-f0-9]{24}$/i.test(valor)) continue
    }
    const etiqueta = CAMPOS[clave] ?? clave.replaceAll('_', ' ')
    const ruta = prefijo ? `${prefijo} · ${etiqueta}` : etiqueta
    if (/password|contrasena|contraseña|token|secret|hash|pin/i.test(clave)) {
      valores[ruta] = 'Dato protegido'
    } else if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
      Object.assign(valores, aplanar(valor as Record<string, unknown>, ruta))
    } else {
      valores[ruta] = valor
    }
  }
  return valores
}

function formatearValorLegible(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return 'Sin dato'
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No'
  if (typeof valor === 'number') return valor.toLocaleString('es-PE')
  if (Array.isArray(valor)) {
    const items = valor.map(formatearValorLegible).filter(Boolean)
    return items.length ? items.join(' · ') : 'Sin elementos'
  }
  if (typeof valor === 'object') {
    const plano = Object.values(aplanar(valor as Record<string, unknown>)).map(formatearValorLegible).filter(Boolean)
    return plano.length ? plano.join(' · ') : 'Sin detalle'
  }
  const s = String(valor).trim()
  if (/^[a-f0-9]{24}$/i.test(s)) return 'Registro vinculado'
  const fechaIso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/)
  if (fechaIso) {
    const [, y, m, d, hh, mm] = fechaIso
    return hh && mm ? `${d}/${m}/${y} ${hh}:${mm}` : `${d}/${m}/${y}`
  }
  const claveLower = s.toLowerCase()
  if (VALORES_LEGIBLES[claveLower]) return VALORES_LEGIBLES[claveLower]
  return limpiarTextoAuditoria(s)
}

export function cambiosAuditoria(antes: Record<string, unknown> | null | undefined, despues: Record<string, unknown> | null | undefined) {
  const anterior = aplanar(antes)
  const nuevo = aplanar(despues)
  return [...new Set([...Object.keys(anterior), ...Object.keys(nuevo)])]
    .filter((clave) => JSON.stringify(anterior[clave]) !== JSON.stringify(nuevo[clave]))
    .map((clave) => ({
      campo: clave,
      antes: formatearValorLegible(anterior[clave]),
      despues: formatearValorLegible(nuevo[clave]),
    }))
}
