import logging
import re
import time
import uuid

from fastapi import Depends, FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

import schemas
from config import settings
from database import get_db
from limiter import limiter
from routers import activity, auth, projects, tasks, ws

TOKEN_QUERY_PATTERN = re.compile(
    r"([?&](?:token|access_token|refresh_token)=)([^&\s\"']+)",
    re.IGNORECASE,
)
BEARER_TOKEN_PATTERN = re.compile(
    r"(Bearer\s+)([A-Za-z0-9\-._~+/]+=*)",
    re.IGNORECASE,
)
PRINTF_SPECIFIER_PATTERN = re.compile(
    r"%%|%(?:\(([^)]+)\))?[#0\- +]*(?:\d+|\*)?(?:\.(?:\d+|\*))?[hlL]?([diouxXeEfFgGcrsa])"
)
SENSITIVE_PREFIX_PATTERN = re.compile(
    r"(?:(?:^|[?&\s])(?:token|access_token|refresh_token)=|Bearer\s+)$",
    re.IGNORECASE,
)
PRINTF_PLACEHOLDER_VALUE = re.compile(r"^%(?:\([^)]+\))?[sra]$")


def mask_sensitive_tokens(value: str) -> str:
    masked = TOKEN_QUERY_PATTERN.sub(r"\1[REDACTED]", value)
    return BEARER_TOKEN_PATTERN.sub(r"\1[REDACTED]", masked)


def _mask_msg_preserving_placeholders(msg: str) -> str:
    def _replace(match: re.Match[str]) -> str:
        prefix, secret = match.group(1), match.group(2)
        if PRINTF_PLACEHOLDER_VALUE.match(secret):
            return match.group(0)
        return f"{prefix}[REDACTED]"

    masked = TOKEN_QUERY_PATTERN.sub(_replace, msg)
    return BEARER_TOKEN_PATTERN.sub(_replace, masked)


def _sensitive_arg_positions(msg: str) -> tuple[set[int], set[str]]:
    positional: set[int] = set()
    named: set[str] = set()
    pos_idx = 0
    for match in PRINTF_SPECIFIER_PATTERN.finditer(msg):
        if match.group(0) == "%%":
            continue
        key_name = match.group(1)
        conv = match.group(2)
        is_sensitive = conv in ("s", "r", "a") and bool(
            SENSITIVE_PREFIX_PATTERN.search(msg[: match.start()])
        )
        if key_name is not None:
            if is_sensitive:
                named.add(key_name)
        else:
            if is_sensitive:
                positional.add(pos_idx)
            pos_idx += 1
    return positional, named


class TokenMaskingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        sensitive_pos: set[int] = set()
        sensitive_keys: set[str] = set()
        if isinstance(record.msg, str):
            if record.args:
                sensitive_pos, sensitive_keys = _sensitive_arg_positions(record.msg)
                record.msg = _mask_msg_preserving_placeholders(record.msg)
            else:
                record.msg = mask_sensitive_tokens(record.msg)

        if isinstance(record.args, tuple):
            record.args = tuple(
                "[REDACTED]"
                if idx in sensitive_pos
                else (mask_sensitive_tokens(arg) if isinstance(arg, str) else arg)
                for idx, arg in enumerate(record.args)
            )
        elif isinstance(record.args, dict):
            record.args = {
                key: "[REDACTED]"
                if key in sensitive_keys
                else (mask_sensitive_tokens(val) if isinstance(val, str) else val)
                for key, val in record.args.items()
            }
        return True


_token_mask_filter = TokenMaskingFilter()
logger = logging.getLogger("devboard.api")
if not logger.handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
for _logger_name in ("devboard.api", "uvicorn.access", "uvicorn.error", "httpx"):
    logging.getLogger(_logger_name).addFilter(_token_mask_filter)

app = FastAPI(title="DevBoard API")
app.state.limiter = limiter

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Total-Count", "X-Request-ID"],
)


def _get_request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "")


@app.middleware("http")
async def request_id_and_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
    request.state.request_id = request_id
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        duration_ms = (time.perf_counter() - start) * 1000
        logger.exception(
            "request_id=%s method=%s path=%s status=500 duration_ms=%.2f",
            request_id,
            request.method,
            request.url.path,
            duration_ms,
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": "Internal server error",
                "code": "internal_server_error",
                "request_id": request_id,
            },
            headers={"X-Request-ID": request_id},
        )
    duration_ms = (time.perf_counter() - start) * 1000
    response.headers["X-Request-ID"] = request_id
    logger.info(
        "request_id=%s method=%s path=%s status=%s duration_ms=%.2f",
        request_id,
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.detail,
            "code": f"http_{exc.status_code}",
            "request_id": _get_request_id(request),
        },
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "detail": jsonable_encoder(exc.errors()),
            "code": "validation_error",
            "request_id": _get_request_id(request),
        },
    )


@app.exception_handler(RateLimitExceeded)
async def rate_limit_exception_handler(request: Request, exc: RateLimitExceeded):
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={
            "detail": f"Rate limit exceeded: {exc.detail}",
            "code": "rate_limit_exceeded",
            "request_id": _get_request_id(request),
        },
    )


app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(tasks.router)
app.include_router(activity.router)
app.include_router(ws.router)


@app.get("/", response_model=schemas.MessageOut)
def root():
    return {"message": "DevBoard API is running"}


@app.get("/health", response_model=schemas.HealthOut)
def health(request: Request, db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "detail": "Database unavailable",
                "code": "service_unavailable",
                "request_id": _get_request_id(request),
            },
        )
    return {"status": "ok", "database": "ok"}
