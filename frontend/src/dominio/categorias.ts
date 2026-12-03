import {
  AppWindow,
  Cpu,
  Gauge,
  HelpCircle,
  KeyRound,
  Mail,
  Network,
  Package,
  PowerOff,
  Printer,
  RotateCcw,
  ShieldCheck,
  Tag,
  Wifi,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type FamiliaCategoriaId = 'equipos' | 'red' | 'programas' | 'otras'

export interface EstiloCategoria {
  Icono: LucideIcon
  iconoBox: string
  chip: string
  borde: string
  familiaId: FamiliaCategoriaId
}

export interface GrupoCategorias {
  id: FamiliaCategoriaId | 'sin_clasificar'
  etiqueta: string
  Icono: LucideIcon
  tonoCabecera: string
  opciones: { valor: string; etiqueta: string }[]
}

const FAMILIAS_BASE: {
  id: FamiliaCategoriaId
  etiqueta: string
  Icono: LucideIcon
  tonoCabecera: string
  exactas: string[]
}[] = [
  {
    id: 'equipos',
    etiqueta: 'Equipos y mantenimiento',
    Icono: Wrench,
    tonoCabecera: 'text-amber-600 dark:text-amber-400',
    exactas: ['Equipo lento', 'Formateo', 'Hardware', 'Impresora', 'No enciende'],
  },
  {
    id: 'red',
    etiqueta: 'Red y acceso',
    Icono: Wifi,
    tonoCabecera: 'text-blue-600 dark:text-blue-400',
    exactas: ['Accesos y permisos', 'Correo / Cuenta', 'Internet / Red', 'Red / Conectividad'],
  },
  {
    id: 'programas',
    etiqueta: 'Programas y sistemas',
    Icono: AppWindow,
    tonoCabecera: 'text-violet-600 dark:text-violet-400',
    exactas: ['Sistema / Programa', 'Software instalado'],
  },
]

export function estiloCategoria(categoria: string): EstiloCategoria {
  if (categoria === '__sin_categoria__' || categoria.trim().toLowerCase() === 'sin clasificar') {
    return {
      Icono: HelpCircle,
      iconoBox: 'bg-slate-100 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300',
      chip: 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900/50 dark:text-slate-300 dark:border-slate-700/60',
      borde: 'border-l-slate-400',
      familiaId: 'otras',
    }
  }
  const c = categoria.trim().toLowerCase()
  if (/impresor|esc[aá]ner|t[oó]ner|multifunc/.test(c)) {
    return {
      Icono: Printer,
      iconoBox: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
      chip: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
      borde: 'border-l-indigo-500',
      familiaId: 'equipos',
    }
  }
  if (/no enciende|apag|energ[ií]a/.test(c)) {
    return {
      Icono: PowerOff,
      iconoBox: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
      chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
      borde: 'border-l-rose-500',
      familiaId: 'equipos',
    }
  }
  if (/formate|reinstal/.test(c)) {
    return {
      Icono: RotateCcw,
      iconoBox: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300',
      chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60',
      borde: 'border-l-orange-500',
      familiaId: 'equipos',
    }
  }
  if (/lento|rendim/.test(c)) {
    return {
      Icono: Gauge,
      iconoBox: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
      chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
      borde: 'border-l-amber-500',
      familiaId: 'equipos',
    }
  }
  if (/hardware|equipo|cpu|monitor|teclado|mouse|laptop|pc/.test(c)) {
    return {
      Icono: Cpu,
      iconoBox: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300',
      chip: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60',
      borde: 'border-l-cyan-500',
      familiaId: 'equipos',
    }
  }
  if (/soporte|mantenimiento|t[eé]cnic/.test(c)) {
    return {
      Icono: Wrench,
      iconoBox: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
      chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
      borde: 'border-l-amber-500',
      familiaId: 'equipos',
    }
  }
  if (/correo|mail|cuenta/.test(c)) {
    return {
      Icono: Mail,
      iconoBox: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
      chip: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60',
      borde: 'border-l-sky-500',
      familiaId: 'red',
    }
  }
  if (/acceso|permiso|contrase[ñn]|clave|usuario/.test(c)) {
    return {
      Icono: KeyRound,
      iconoBox: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
      chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
      borde: 'border-l-emerald-500',
      familiaId: 'red',
    }
  }
  if (/seguridad|virus|antivirus/.test(c)) {
    return {
      Icono: ShieldCheck,
      iconoBox: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
      chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
      borde: 'border-l-rose-500',
      familiaId: 'red',
    }
  }
  if (/conectiv|lan|switch|router|vpn/.test(c)) {
    return {
      Icono: Network,
      iconoBox: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
      chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
      borde: 'border-l-blue-500',
      familiaId: 'red',
    }
  }
  if (/red|internet|wifi|wi-fi/.test(c)) {
    return {
      Icono: Wifi,
      iconoBox: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
      chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
      borde: 'border-l-blue-500',
      familiaId: 'red',
    }
  }
  if (/software|instalad|office|aplicaci/.test(c)) {
    return {
      Icono: Package,
      iconoBox: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300',
      chip: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800/60',
      borde: 'border-l-purple-500',
      familiaId: 'programas',
    }
  }
  if (/sistema|programa|siaf|siga|reniec|tramite|tr[aá]mite/.test(c)) {
    return {
      Icono: AppWindow,
      iconoBox: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300',
      chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/60',
      borde: 'border-l-violet-500',
      familiaId: 'programas',
    }
  }
  return {
    Icono: Tag,
    iconoBox: 'bg-slate-100 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300',
    chip: 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900/50 dark:text-slate-300 dark:border-slate-700/60',
    borde: 'border-l-slate-400',
    familiaId: 'otras',
  }
}

export function agruparCategorias(
  categorias: string[],
  opciones?: { incluirSinClasificar?: boolean },
): GrupoCategorias[] {
  const unicas = [...new Set(categorias.filter((c) => c && c !== '__sin_categoria__'))]
  const buckets: Record<FamiliaCategoriaId, { valor: string; etiqueta: string }[]> = {
    equipos: [],
    red: [],
    programas: [],
    otras: [],
  }

  for (const cat of unicas) {
    const familiaExacta = FAMILIAS_BASE.find((f) => f.exactas.includes(cat))
    const familiaId = familiaExacta ? familiaExacta.id : estiloCategoria(cat).familiaId
    buckets[familiaId].push({ valor: cat, etiqueta: cat })
  }

  const grupos: GrupoCategorias[] = FAMILIAS_BASE
    .filter((f) => buckets[f.id].length > 0)
    .map((f) => ({
      id: f.id,
      etiqueta: f.etiqueta,
      Icono: f.Icono,
      tonoCabecera: f.tonoCabecera,
      opciones: buckets[f.id],
    }))

  if (buckets.otras.length > 0) {
    grupos.push({
      id: 'otras',
      etiqueta: 'Otras categorías',
      Icono: Tag,
      tonoCabecera: 'text-slate-500 dark:text-slate-400',
      opciones: buckets.otras,
    })
  }

  if (opciones?.incluirSinClasificar) {
    grupos.push({
      id: 'sin_clasificar',
      etiqueta: 'Sin categoría',
      Icono: HelpCircle,
      tonoCabecera: 'text-muted-foreground',
      opciones: [{ valor: '__sin_categoria__', etiqueta: 'Sin clasificar' }],
    })
  }

  return grupos
}
