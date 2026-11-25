"""Configuracion de la aplicacion (solo variables de entorno).

Regla del proyecto: ningun secreto se escribe en el codigo. Todo llega por
entorno con valores por defecto sensatos para desarrollo.
"""

from __future__ import annotations

import functools
import logging
import re
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]
WORKER_HEALTH_KEY = "helpdesk:worker:salud"


def _leer_clave(servicio: str, ruta: Path) -> str:
    try:
        clave = ruta.read_text(encoding="utf-8").strip()
    except (OSError, UnicodeError):
        raise RuntimeError(f"No se pudo leer el archivo de credenciales de {servicio}.") from None
    if not re.fullmatch(r"[A-Za-z0-9]{32,}", clave) or clave.startswith("CAMBIAR"):
        raise RuntimeError(f"El secreto de {servicio} debe ser alfanumérico y de al menos 32 caracteres.")
    return clave

# Valores conocidos que NO deben llegar a produccion: la clave por defecto del
# codigo y la de ejemplo de .env.example.
CLAVE_SECRETA_POR_DEFECTO = "desarrollo-clave-insegura-cambiar-en-produccion-32c"
CLAVE_SECRETA_DE_EJEMPLO = "cambia-esta-clave-por-una-de-al-menos-32-caracteres-aleatoria"

_aviso_secreto_emitido = False


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(BASE_DIR.parent / ".env", BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
        case_sensitive=False,
    )

    # ── Aplicacion ────────────────────────────────────────────
    app_name: str = "Mesa de Ayuda TI"
    app_env: Literal["development", "production", "test"] = "development"
    api_prefix: str = "/api"
    log_level: str = "INFO"
    # Lista separada por comas en el entorno: NoDecode evita que pydantic intente JSON
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost",
            "http://localhost:5173",
            "http://localhost:8080",
        ]
    )

    # ── Negocio ───────────────────────────────────────────────
    business_timezone: str = "America/Lima"
    institution_name: str = "Municipalidad"
    institution_short_name: str = "Municipalidad"
    contact_email: str = "soporte@municipalidad.gob.pe"

    # ── Seguridad ─────────────────────────────────────────────
    secret_key: str = CLAVE_SECRETA_POR_DEFECTO
    instalacion_token: str = ""
    jwt_access_ttl_minutes: int = 15
    jwt_refresh_ttl_days: int = 7
    jwt_refresh_grace_seconds: int = Field(default=5, ge=0, le=30)
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    argon2_time_cost: int = 3
    argon2_memory_cost: int = 65536
    argon2_parallelism: int = 4
    login_max_attempts: int = 5
    login_lock_minutes: int = 15
    rate_limit_per_minute: int = 300
    license_encryption_key: str = ""

    # ── Datos ─────────────────────────────────────────────────
    mongo_uri: str = "mongodb://mongo:27017/?replicaSet=rs0"
    mongo_db: str = "mesa_ayuda"
    redis_url: str = "redis://redis:6379/0"
    auditoria_plazo_revision_dias: int = Field(default=0, ge=0, le=365000)

    mongo_app_password_file: Path | None = None
    mongo_migracion_password_file: Path | None = None
    migraciones_externas: bool = False
    redis_password_file: Path | None = None

    @model_validator(mode="after")
    def credenciales_por_archivo(self) -> "Settings":
        archivo_mongo = self.mongo_migracion_password_file or self.mongo_app_password_file
        if archivo_mongo:
            if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]*", self.mongo_db) or self.mongo_db in {"admin", "local", "config"}:
                raise RuntimeError("Nombre de base de MongoDB no permitido para esta instalación.")
            clave = _leer_clave("MongoDB", archivo_mongo)
            usuario = "helpdesk_migracion" if self.mongo_migracion_password_file else "helpdesk_app"
            self.mongo_uri = (
                f"mongodb://{usuario}:{clave}@mongo:27017/"
                f"?replicaSet=rs0&authSource={self.mongo_db}"
            )
        if self.redis_password_file:
            clave = _leer_clave("Redis", self.redis_password_file)
            self.redis_url = f"redis://:{clave}@redis:6379/0"
        return self

    # ── Archivos ──────────────────────────────────────────────
    upload_dir: str = "/data/uploads"
    max_upload_mb: int = 15
    clamav_enabled: bool = True
    clamav_host: str = "clamav"
    clamav_port: int = 3310

    # ── IA ────────────────────────────────────────────────────
    ai_global_enabled: bool = True
    ai_learning_enabled: bool = True
    ai_provider: str = "desactivado"
    ai_base_url: str = "http://llm:11434/v1"
    ai_api_key: str = "local"
    ai_model: str = "qwen2.5:7b"
    ai_timeout_seconds: int = 60
    ai_max_tokens: int = 1200
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3-flash-preview"
    chatbot_provider: str = "groq"
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-20b"
    chatbot_limite_consultas_tecnico: int = 15
    ai_recommendations_enabled: bool = True
    ai_recommendations_default: bool = True

    # ── Exportes ──────────────────────────────────────────────
    export_dir: str = "/data/exports"

    # ── Validaciones ──────────────────────────────────────────
    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_cors(cls, value: object) -> object:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("business_timezone")
    @classmethod
    def _valid_tz(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:  # pragma: no cover
            raise ValueError(f"Zona horaria de negocio invalida: {value}") from exc
        return value

    @model_validator(mode="after")
    def _exigir_secreto_seguro(self) -> "Settings":
        """En produccion la SECRET_KEY tiene que ser realmente secreta.

        Rechaza el arranque si falta, es corta (< 32 caracteres) o coincide con
        la clave por defecto del codigo o con la de ejemplo de .env.example.
        En desarrollo y prueba solo avisa (una vez por proceso).
        """
        global _aviso_secreto_emitido
        debil = (
            not self.secret_key
            or len(self.secret_key) < 32
            or self.secret_key == CLAVE_SECRETA_POR_DEFECTO
            or self.secret_key == CLAVE_SECRETA_DE_EJEMPLO
        )
        if self.app_env == "production" and debil:
            raise ValueError(
                "SECRET_KEY no es segura para produccion: define por entorno una clave "
                "de al menos 32 caracteres, distinta del valor por defecto y del ejemplo "
                "de .env.example. El sistema se niega a arrancar con la actual."
            )
        if debil and not _aviso_secreto_emitido:
            _aviso_secreto_emitido = True
            logging.getLogger(__name__).warning(
                "SECRET_KEY debil o por defecto en app_env=%s: solo para desarrollo/prueba.",
                self.app_env,
            )
        return self

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.business_timezone)

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    def public_summary(self) -> dict[str, object]:
        """Resumen sin secretos, para la pantalla de Configuracion y health."""
        return {
            "app_name": self.app_name,
            "app_env": self.app_env,
            "business_timezone": self.business_timezone,
            "institution_name": self.institution_name,
            "ai_global_enabled": self.ai_global_enabled,
            "ai_recommendations_enabled": self.ai_recommendations_enabled,
            "max_upload_mb": self.max_upload_mb,
            "clamav_enabled": self.clamav_enabled,
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()


def reload_settings() -> None:
    """Usado por las pruebas y por el endpoint de recarga (solo admin)."""
    get_settings.cache_clear()
    global settings
    try:
        settings = get_settings()
    except Exception:  # pragma: no cover - deja el valor anterior
        settings = Settings()


__all__ = ["BASE_DIR", "Settings", "get_settings", "settings", "reload_settings", "functools"]
