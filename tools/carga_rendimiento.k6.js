import http from 'k6/http';
import { check } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const cuenta = JSON.parse(open('/ensayo/cuenta.json'));
const ticket = open('/ensayo/ticket.txt').trim();
const base = 'https://localhost/api';
const operacion = __ENV.OPERACION;
const vus = Number(__ENV.CONCURRENCIA);
const fallo = new Rate('fallo_operacion');
const latencia = new Trend('latencia_operacion', true);
const urls = {
  tickets: '/tickets?pagina=1&por_pagina=25&solo_abiertos=true',
  excel: '/exportaciones',
  pdf: '/exportaciones',
};

export const options = {
  scenarios: {
    rafaga: {executor: 'per-vu-iterations', vus, iterations: 2, maxDuration: '3m'},
  },
  summaryTrendStats: ['count', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: { fallo_operacion: ['rate==0'] },
  setupTimeout: '3m',
};

function request(headers) {
  if (operacion === 'tickets') return http.get(base + urls[operacion], {headers, timeout: '90s'});
  const pdf = operacion === 'pdf';
  const datos = {tipo: pdf ? 'ticket_individual' : 'tickets', formato: operacion, ids: pdf ? [ticket] : []};
  return http.post(base + urls[operacion], JSON.stringify(datos), {headers, timeout: '90s'});
}

function valido(respuesta) {
  if (respuesta.status !== 200) return false;
  return operacion === 'tickets'
    ? Array.isArray(respuesta.json('items')) && respuesta.json('items').length === 25
    : respuesta.json('estado') === 'listo' && Number(respuesta.json('bytes')) > 0;
}

export function setup() {
  const login = http.post(base + '/auth/login', JSON.stringify(cuenta),
    {headers: {'Content-Type': 'application/json'}, timeout: '20s'});
  if (login.status !== 200) throw new Error('Inicio de sesión de laboratorio: HTTP ' + login.status);
  const headers = {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + login.json('access_token'),
    'X-CSRF-Token': login.json('csrf_token')};
  for (let i = 0; i < 3; i++) {
    const previo = request(headers);
    if (!valido(previo)) throw new Error('Fallo de calentamiento: HTTP ' + previo.status);
  }
  return headers;
}

export default function (headers) {
  const r = request(headers);
  const ok = check(r, {'estado y respuesta correctos': valido});
  latencia.add(r.timings.duration);
  fallo.add(!ok);
  if (!ok) console.warn('Operación ' + operacion + ': HTTP ' + r.status + ', error k6 ' + (r.error_code || 0));
}

export function handleSummary(datos) {
  const lat = datos.metrics.latencia_operacion;
  const errores = datos.metrics.fallo_operacion;
  const salida = {operacion, concurrencia: vus, unidad: 'ms', latencia: lat ? lat.values : null,
    errores: errores ? errores.values : null, iteraciones: datos.metrics.iterations ? datos.metrics.iterations.values.count : 0};
  return {stdout: JSON.stringify(salida) + '\n'};
}
