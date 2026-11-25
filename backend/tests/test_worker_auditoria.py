"""La conservación de auditoría no depende del ciclo programado del worker."""
from app.worker.main import WorkerSettings


def test_worker_no_tiene_tarea_de_purga_de_auditoria():
    tareas = {t.__name__ for t in WorkerSettings.functions}
    programadas = {t.coroutine.__name__ for t in WorkerSettings.cron_jobs}
    assert "limpiar_auditoria" not in tareas | programadas
    assert {"limpiar_exportaciones", "limpiar_sesiones", "archivar_cuentas", "revisar_sla"} <= programadas
