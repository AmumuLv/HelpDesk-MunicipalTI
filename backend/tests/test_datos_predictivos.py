from collections import Counter
from datetime import datetime, timedelta, timezone
import json

from bson import ObjectId
import pytest

from app.services.datos_predictivos import (
    CambioVinculo,
    EquipoHistorico,
    TicketHistorico,
    VENTANA,
    construir_conjunto,
    evaluar_lineas_base,
    resumen_observaciones,
)

ORIGEN = datetime(2024, 1, 1, tzinfo=timezone.utc)


def dia(n):
    return ORIGEN + timedelta(days=n)


def ticket(id_, fecha, equipo_id, *cambios):
    return TicketHistorico(id_, dia(fecha), (CambioVinculo(dia(fecha), equipo_id), *cambios))


def conjunto(equipos, tickets, cortes=(90, 180, 270, 360, 450, 540)):
    return construir_conjunto(
        equipos, tickets, [dia(n) for n in cortes],
        cobertura_desde=dia(0), cobertura_hasta=dia(540), inicio_evaluacion=dia(360),
    )


def test_ticket_posterior_cambia_la_etiqueta_y_no_las_caracteristicas():
    equipos = [EquipoHistorico("A", dia(0), "laptop")]
    anterior = ticket("P1", 59, "A")
    antes = conjunto(equipos, [anterior], (90,)).entrenamiento[0]
    despues = conjunto(equipos, [anterior, ticket("P2", 90, "A")], (90,)).entrenamiento[0]
    assert antes.etiqueta == 0 and despues.etiqueta == 1
    assert antes.tickets_previos_90d == despues.tickets_previos_90d == 1
    assert antes.antiguedad_registro_dias == despues.antiguedad_registro_dias
    assert antes.tipo_al_alta == despues.tipo_al_alta


def test_vinculos_y_bajas_posteriores_no_reescriben_el_pasado():
    equipos = [EquipoHistorico("A", dia(0)), EquipoHistorico("B", dia(1))]
    tickets = [
        ticket("previo", 1, "A", CambioVinculo(dia(90), "B")),
        ticket("positivo", 100, None, CambioVinculo(dia(179), "A"), CambioVinculo(dia(180), None)),
        ticket("tarde", 110, None, CambioVinculo(dia(180), "B")),
        ticket("en_el_fin", 180, "B"),
    ]
    a, b = conjunto(equipos, tickets, (90,)).entrenamiento
    assert (a.tickets_previos_90d, b.tickets_previos_90d) == (1, 0)
    assert (a.etiqueta, b.etiqueta) == (1, 0)


def test_cortes_sin_seguimiento_y_purga_de_90_dias():
    equipos = [EquipoHistorico("A", dia(0)), EquipoHistorico("B", dia(360)), EquipoHistorico("C", dia(361))]
    datos = conjunto(equipos, [], (10, 90, 180, 181, 270, 360, 450, 540))
    assert datos.cortes_incompletos == (dia(10), dia(540))
    assert datos.cortes_purgados == (dia(181), dia(270))
    assert {f.corte for f in datos.entrenamiento} == {dia(90), dia(180)}
    assert min(f.corte for f in datos.evaluacion) - (max(f.corte for f in datos.entrenamiento) + VENTANA) == VENTANA
    assert [f.equipo_id for f in datos.evaluacion if f.corte == dia(360)] == ["A", "B"]
    assert [f.equipo_id for f in datos.evaluacion if f.corte == dia(450)] == ["A", "B", "C"]


def test_rechaza_ventanas_solapadas_y_vinculo_inicial_desconocido():
    equipos = [EquipoHistorico("A", dia(0))]
    with pytest.raises(ValueError, match="no pueden solaparse"):
        conjunto(equipos, [], (90, 91))
    with pytest.raises(ValueError, match="vínculo inicial"):
        conjunto(equipos, [TicketHistorico("P", dia(10), (CambioVinculo(dia(11), "A"),))], (90,))


def test_determinismo_y_lineas_base_solo_con_entrenamiento():
    equipos = [EquipoHistorico("A", dia(0), "laptop"), EquipoHistorico("B", dia(0), "monitor"), EquipoHistorico("C", dia(350), None)]
    anteriores = [ticket("ant", 100, "A")]
    sin_positivos = conjunto(equipos, anteriores, (90, 360))
    mas = [*anteriores, ticket("fut", 361, "A")]
    datos = conjunto(equipos, mas, (90, 360))
    assert datos == conjunto(reversed(equipos), reversed(mas), (360, 90))
    assert datos.entrenamiento == sin_positivos.entrenamiento
    resultados = evaluar_lineas_base(datos)
    assert resultados["tasa_por_equipo"]["error_brier"] == pytest.approx(0.25 / 3)
    assert resultados["tasa_por_tipo"] == resultados["tasa_por_equipo"]
    assert resultados["clase_mayoritaria"]["exactitud"] == pytest.approx(2 / 3)
    assert evaluar_lineas_base(conjunto(equipos, mas, (90,))) == {}


async def test_medir_base_ficticia_en_mongo(db):
    nombres = "ABCDEF"
    ids = {n: ObjectId() for n in nombres}
    altas = [0, 2, 3, 4, 220, 395]
    tipos = ["Laptop", "Laptop", "Impresora", "Monitor", "Laptop", "Impresora"]
    equipos = [
        {"_id": ids[n], "creado_en": dia(alta), "tipo": tipo, "tipo_normalizado": tipo.upper(),
         "tipo_al_alta_prueba": tipo, "oficina_id": ObjectId(), "campos_estado": {}, "clave_natural": f"dp-{n}"}
        for n, alta, tipo in zip(nombres, altas, tipos, strict=True)
    ]
    await db.activos.insert_many(equipos)
    casos = [
        (18, None, None), (20, "A", None), (95, "B", None), (110, "A", None),
        (110, None, (119, "C")), (175, "A", None), (185, "A", None), (210, "D", None),
        (225, "E", None), (290, "A", None), (365, "B", None), (368, "E", None),
        (402, "F", None), (453, "E", None), (480, "C", None), (510, "E", None), (539, "D", None),
    ]
    for numero, (fecha, equipo, cambio) in enumerate(casos):
        vinculo_actual = cambio[1] if cambio else equipo
        ticket_id = (await db.tickets.insert_one({
            "codigo": f"DP-{numero}", "asunto": "Ticket ficticio", "estado": "nuevo", "origen": "tecnico",
            "creado_en": dia(fecha), "activo_id": ids.get(vinculo_actual),
        })).inserted_id
        eventos = [(fecha, equipo), *([cambio] if cambio else [])]
        await db.ticket_eventos.insert_many([
            {"ticket_id": ticket_id, "fecha": dia(instante), "tipo": "vinculo_prueba", "activo_id_prueba": ids.get(activo)}
            for instante, activo in eventos
        ])

    def utc(valor):
        return valor.astimezone(timezone.utc)

    def id_o_none(valor):
        return str(valor) if valor is not None else None

    fuente = [
        EquipoHistorico(str(r["_id"]), utc(r["creado_en"]), r["tipo_al_alta_prueba"])
        async for r in db.activos.find({}, {"creado_en": 1, "tipo_al_alta_prueba": 1})
    ]
    tickets = []
    eventos_por_equipo = Counter()
    por_mes = Counter()
    async for registro in db.tickets.find({}, {"creado_en": 1}):
        por_mes[utc(registro["creado_en"]).strftime("%Y-%m")] += 1
        cambios = tuple([
            CambioVinculo(utc(e["fecha"]), id_o_none(e["activo_id_prueba"]))
            async for e in db.ticket_eventos.find({"ticket_id": registro["_id"]}).sort("fecha", 1)
        ])
        eventos_por_equipo.update(c.equipo_id for c in cambios if c.equipo_id is not None)
        tickets.append(TicketHistorico(str(registro["_id"]), utc(registro["creado_en"]), cambios))

    datos = conjunto(fuente, tickets)
    train, evaluar = resumen_observaciones(datos.entrenamiento), resumen_observaciones(datos.evaluacion)
    assert train == {"observaciones": 8, "positivos": 5, "negativos": 3, "equipos": 4}
    assert evaluar == {"observaciones": 11, "positivos": 5, "negativos": 6, "equipos": 6}
    assert sum(por_mes.values()) == 17
    assert sorted(eventos_por_equipo.values()) == [1, 2, 2, 2, 4, 5]
    print(json.dumps({
        "fuente": "MongoDB con datos ficticios y vínculos fechados de prueba",
        "equipos_totales": len(fuente),
        "tickets_totales": len(tickets),
        "eventos_totales": await db.ticket_eventos.count_documents({}),
        "eventos_vinculados_por_equipo_distribucion": dict(sorted(Counter(eventos_por_equipo.values()).items())),
        "periodo_cubierto": [dia(0).date().isoformat(), dia(540).date().isoformat()],
        "rango_tickets": [min(t.creado_en for t in tickets).date().isoformat(), max(t.creado_en for t in tickets).date().isoformat()],
        "tickets_por_mes": dict(sorted(por_mes.items())),
        "entrenamiento": train,
        "evaluacion": evaluar,
        "ventanas_90d": {
            dia(n).date().isoformat(): resumen_observaciones(tuple(
                fila for fila in (*datos.entrenamiento, *datos.evaluacion) if fila.corte == dia(n)
            ))
            for n in (90, 180, 360, 450)
        },
        "lineas_base": evaluar_lineas_base(datos),
    }, ensure_ascii=False, indent=2))
