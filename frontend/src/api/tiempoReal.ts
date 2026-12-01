import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { leerAcceso, rutaApi } from './cliente'
import type { PreferenciaIaShape } from './hooks'
import type { UsuarioSesion } from './tipos'
import { olvidarFoto, olvidarFotos } from './fotos'
import { consultaAfectada } from './sincronizacion'

/** Eventos autorizados por la API; las consultas HTTP siguen siendo la fuente de datos. */
export function useTiempoReal(canal: 'notificaciones' | 'ticket', ticketId?: string, habilitado = true) {
  const cache = useQueryClient()
  useEffect(() => {
    if (!habilitado || (canal === 'ticket' && !ticketId)) return
    let activo = true
    let socket: WebSocket | null = null
    let reintento: number | undefined
    let refresco: number | undefined
    let intentos = 0
    let conectoAntes = false
    let ultimaActividad = Date.now()
    let ultimoRefresco = 0
    const pendientes = new Set<string>()
    const actualizar = (dominios = ['tickets', 'notificaciones']) => {
      dominios.forEach(dominio => pendientes.add(dominio))
      if (!activo || refresco !== undefined) return
      refresco = window.setTimeout(() => {
        refresco = undefined
        if (!activo) return
        const afectados = new Set(pendientes)
        pendientes.clear()
        ultimoRefresco = Date.now()
        void cache.invalidateQueries({ predicate: consulta => consultaAfectada(consulta, afectados) })
      }, Math.max(120, 800 - (Date.now() - ultimoRefresco)))
    }
    const cerrarSocketSeguro = (ws: WebSocket | null) => {
      if (!ws) return
      ws.onmessage = null
      ws.onclose = null
      ws.onerror = null
      if (ws.readyState === WebSocket.CONNECTING) {
        // Evita el error en consola "WebSocket is closed before the connection is established"
        // cuando el usuario cambia rápidamente de pantalla durante el handshake.
        ws.onopen = () => {
          try { ws.close(1000) } catch { /* noop */ }
        }
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.onopen = null
        try { ws.close(1000) } catch { /* noop */ }
      } else {
        ws.onopen = null
      }
    }
    const conectar = () => {
      if (!activo) return
      const token = leerAcceso()
      if (!token) return
      const ruta = canal === 'ticket' ? `/ws/ticket/${encodeURIComponent(ticketId!)}` : '/ws/notificaciones'
      const url = new URL(rutaApi(ruta), window.location.origin)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(url)
      socket = ws
      ws.onopen = () => {
        if (!activo) {
          try { ws.close(1000) } catch { /* noop */ }
          return
        }
        ws.send(JSON.stringify({ tipo: 'autenticar', token }))
        const fueReconexion = conectoAntes
        conectoAntes = true
        intentos = 0
        ultimaActividad = Date.now()
        // Solo refrescar en reconexiones tras una caída; la carga inicial ya trajo datos frescos
        // y así evitamos tormentas de invalidación al cambiar rápido entre tickets/páginas.
        if (fueReconexion) {
          actualizar(canal === 'ticket' ? ['tickets'] : ['*'])
        }
      }
      ws.onmessage = mensaje => {
        if (!activo) return
        ultimaActividad = Date.now()
        try {
          const evento = JSON.parse(mensaje.data)
          if (evento.tipo === 'latido') return
          if (evento.tipo === 'sincronizacion') {
            if (canal === 'notificaciones') olvidarFotos()
            actualizar(canal === 'ticket' ? ['tickets'] : ['*'])
            return
          }
          if (evento.tipo === 'datos_actualizados') {
            if (evento.fotos_todas) olvidarFotos()
            else if (Array.isArray(evento.fotos)) evento.fotos.filter((id: unknown) => typeof id === 'string').forEach((id: string) => olvidarFoto(id))
            actualizar(Array.isArray(evento.dominios) ? evento.dominios.filter((dominio: unknown) => typeof dominio === 'string') : ['*'])
            return
          }
          if (evento.tipo === 'ia_actualizada' || evento.tipo === 'ia_preferencia') {
            cache.setQueryData<PreferenciaIaShape>(['preferencia-ia'], anterior => {
              anterior ??= { recomendaciones_ia: cache.getQueryData<UsuarioSesion>(['sesion'])?.recomendaciones_ia ?? false, ia_global_activa: false, recomendaciones_globales: false, recomendaciones_personales: false, recomendaciones_visibles: false, aprendizaje_activo: false, proveedor_disponible: false, modelo: null }
              const global = evento.tipo === 'ia_actualizada' ? Boolean(evento.global_activa) : anterior.ia_global_activa
              const recomendaciones = evento.tipo === 'ia_actualizada' ? global && Boolean(evento.recomendaciones_activas) : anterior.recomendaciones_globales
              const personales = evento.tipo === 'ia_preferencia' ? Boolean(evento.recomendaciones_ia) : anterior.recomendaciones_ia
              return { ...anterior, ia_global_activa: global, recomendaciones_globales: recomendaciones, recomendaciones_ia: personales, recomendaciones_personales: personales, recomendaciones_visibles: global && recomendaciones && personales }
            })
            if (evento.tipo === 'ia_preferencia') cache.setQueryData<UsuarioSesion | null>(['sesion'], anterior => anterior ? { ...anterior, recomendaciones_ia: Boolean(evento.recomendaciones_ia) } : anterior)
            void cache.cancelQueries({ queryKey: ['sugerencia-reporte'] })
            void cache.invalidateQueries({ queryKey: ['preferencia-ia'] })
            void cache.invalidateQueries({ queryKey: ['sesion'] })
            void cache.invalidateQueries({ queryKey: ['sugerencia-reporte'], refetchType: 'none' })
          }
        } catch { /* Un evento desconocido no impide refrescar el reporte. */ }
        actualizar(canal === 'ticket' ? ['tickets'] : ['tickets', 'notificaciones'])
      }
      ws.onclose = evento => {
        if (!activo || !leerAcceso()) return
        if ([1000, 1008, 4400, 4401, 4403].includes(evento.code)) return
        // Si nunca llegó a conectar (p. ej. token vencido o proxy bloqueando), evita spam infinito en consola.
        if (!conectoAntes && intentos >= 2) return
        reintento = window.setTimeout(conectar, Math.min(30_000, 1500 * 2 ** intentos++))
      }
      ws.onerror = () => { /* El cierre reconecta; las consultas periódicas cubren una interrupción. */ }
    }
    // Evita abrir una conexión que StrictMode cierre antes de establecerse.
    reintento = window.setTimeout(conectar, 0)
    const alVolver = () => {
      if (document.visibilityState === 'visible') {
        if (socket?.readyState !== WebSocket.OPEN) {
          olvidarFotos()
          actualizar(canal === 'ticket' ? ['tickets'] : ['*'])
        }
      }
    }
    const respaldo = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (socket?.readyState === WebSocket.OPEN && Date.now() - ultimaActividad > 60_000) cerrarSocketSeguro(socket)
      if (!socket || socket.readyState !== WebSocket.OPEN) actualizar(canal === 'ticket' ? ['tickets'] : ['*'])
    }, 15_000)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      activo = false
      window.clearTimeout(reintento)
      window.clearTimeout(refresco)
      window.clearInterval(respaldo)
      document.removeEventListener('visibilitychange', alVolver)
      cerrarSocketSeguro(socket)
      socket = null
    }
  }, [cache, canal, ticketId, habilitado])
}
