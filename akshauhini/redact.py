"""Secret redaction: API keys, tokens, passwords and private keys never reach the database, the UI or a model.

Two kinds of rule apply to every string in an event's data:

* **Sensitive fields**: a value stored under a name such as ``password``, ``api_key``, ``authorization`` or
  ``client_secret`` is replaced whole. Counters such as ``input_tokens`` are not secrets and are left alone.
* **Secret patterns**: well-known credential formats are replaced wherever they appear inside text: provider API keys,
  cloud and GitHub tokens, JWTs, bearer headers, PEM private keys, passwords in URLs and ``NAME=value`` assignments
  whose name says it holds a secret.

A redacted value reads ``[REDACTED:<kind>]`` so the trace still shows that something was there and what it was.
Redaction is on by default. ``AKSHAUHINI_REDACT=0`` turns it off; ``AKSHAUHINI_REDACT_KEYS`` adds field names
(comma-separated) to treat as sensitive. Redaction is deterministic, so a retried event is still recognised as a
duplicate of the one already stored.
"""
from __future__ import annotations

import os
import re
from typing import Any

MARK = "[REDACTED:{}]"

# Field names whose whole value is a secret. Matched against the name lowercased with every run of
# non-alphanumerics turned into "_", as whole "_"-separated words, so "max_tokens" or "token_count" never match.
_SENSITIVE_NAMES = (
    r"passwords?|passwd|pwd|passphrase|secrets?|client_?secret|api_?keys?|apikey|access_?keys?|secret_?keys?|"
    r"private_?keys?|signing_?key|encryption_?key|access_?token|refresh_?token|id_?token|auth_?token|bearer_?token|"
    r"session_?token|csrf_?token|xsrf_?token|token|authorization|proxy_authorization|auth|cookies?|set_?cookie|"
    r"credentials?|x_?api_?key|connection_?string|dsn"
)
_SENSITIVE_KEY = re.compile(rf"^(?:.*_)?(?:{_SENSITIVE_NAMES})(?:_.*)?$")
_NOT_SECRET_KEY = re.compile(r"(?:^|_)(?:tokens|count|counts|len|length|limit|max|min|usage|type|kind|name|id|ids|required|set|present|enabled|expires?|expiry|ttl)$")

# (kind, pattern). Order matters: specific provider formats run before the generic rules.
_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("private_key", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)")),
    ("anthropic_key", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}")),
    ("openai_key", re.compile(r"\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}")),
    ("aws_access_key", re.compile(r"\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b")),
    ("github_token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,})")),
    ("gitlab_token", re.compile(r"\bglpat-[A-Za-z0-9_-]{20,}")),
    ("slack_token", re.compile(r"\bxox[abposr]-[A-Za-z0-9-]{10,}")),
    ("google_api_key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}")),
    ("stripe_key", re.compile(r"\b(?:sk|rk|pk)_(?:live|test)_[0-9A-Za-z]{16,}")),
    ("huggingface_token", re.compile(r"\bhf_[A-Za-z0-9]{30,}")),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}")),
]
# Rules that keep a visible prefix (group 1) and replace only the secret part (group 2).
_PREFIXED: list[tuple[str, re.Pattern]] = [
    ("bearer", re.compile(r"(?i)(\bbearer\s+)([A-Za-z0-9._~+/=-]{16,})")),
    ("authorization", re.compile(r"""(?i)(\b(?:proxy-)?authorization["']?\s*[:=]\s*["']?(?:basic|token|digest)\s+)([A-Za-z0-9._~+/=-]{8,})""")),
    ("url_password", re.compile(r"(\b[a-z][a-z0-9+.-]*://[^\s:/@]+:)([^\s@/]+)(?=@)")),
    ("assignment", re.compile(
        r"""(?ix)
        (\b[A-Za-z0-9_.-]*(?:password|passwd|pwd|passphrase|secret|api[_-]?key|apikey|access[_-]?key|private[_-]?key|
            access[_-]?token|refresh[_-]?token|auth[_-]?token|session[_-]?token|client[_-]?secret|token)
         [A-Za-z0-9_.-]*["']?\s*[:=]\s*["']?)
        (?!\[REDACTED)(?![0-9]+\b)(?!(?:true|false|null|none|required|optional)\b)
        ([^\s"',;}{)(\]\[]{8,})""")),
]


def enabled() -> bool:
    return os.getenv("AKSHAUHINI_REDACT", "1").strip().lower() not in ("0", "false", "no", "off")


def _extra_keys() -> set[str]:
    return {_normal(k) for k in os.getenv("AKSHAUHINI_REDACT_KEYS", "").split(",") if k.strip()}


def _normal(key: str) -> str:
    # camelCase -> camel_case, then every run of other characters -> "_".
    key = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", str(key))
    return re.sub(r"[^a-z0-9]+", "_", key.lower()).strip("_")


def sensitive_key(key: str) -> bool:
    name = _normal(key)
    if name in _extra_keys():
        return True
    return bool(_SENSITIVE_KEY.match(name)) and not _NOT_SECRET_KEY.search(name)


def _assigned_secret(prefix: str) -> bool:
    """For a "name = value" match: false when the name only describes a secret (token_type, max_tokens, ...)."""
    name = _normal(re.split(r"[\"'\s:=]", prefix.strip(), maxsplit=1)[0])
    return not _NOT_SECRET_KEY.search(name)


def redact_text(text: str) -> str:
    """Replace every recognised secret inside a piece of text."""
    if not text or len(text) < 8:
        return text
    for kind, pattern in _PATTERNS:
        text = pattern.sub(MARK.format(kind), text)
    for kind, pattern in _PREFIXED:
        text = pattern.sub(lambda m: m.group(0) if kind == "assignment" and not _assigned_secret(m.group(1))
                           else m.group(1) + MARK.format(kind), text)
    return text


def redact(value: Any, key: str | None = None) -> Any:
    """A copy of value with secrets replaced. Dicts and lists are walked; numbers and booleans are kept."""
    if key is not None and sensitive_key(key) and value not in (None, "", [], {}) and not isinstance(value, (bool, int, float)):
        return MARK.format("field")
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, dict):
        return {k: redact(v, k) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [redact(v) for v in value]
    return value


def redact_data(data: dict) -> dict:
    """Redact an event's data, unless redaction is turned off."""
    return redact(data) if enabled() and data else data
