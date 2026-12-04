"""Python bindings and CLI helpers for secure-my-env powered by Rust & PyO3."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from . import _native

VERSION: str = _native.version()
__version__: str = VERSION
PASSPHRASE_TIP: str = _native.passphrase_tip()


def normalize_pasted(text: str) -> str:
    """Normalize pasted `.env` content (CRLF and single-line escaped `\\n`)."""
    return _native.normalize_pasted(text)


def push(plaintext: str, passphrase: str) -> bytes:
    """Encrypt UTF-8 `.env` text into a `.env.enc` v1 binary payload."""
    return _native.push_env(plaintext, passphrase)


def pull(data: bytes, passphrase: str) -> str:
    """Decrypt a `.env.enc` binary payload into UTF-8 `.env` text."""
    return _native.pull_env(bytes(data), passphrase)


def pack(plaintext: str, passphrase: str) -> bytes:
    """Alias for `push`: encrypt UTF-8 `.env` text into a `.env.enc` v1 binary payload."""
    return push(plaintext, passphrase)


def unpack(data: bytes, passphrase: str) -> str:
    """Alias for `pull`: decrypt a `.env.enc` binary payload into UTF-8 `.env` text."""
    return pull(data, passphrase)


def diff_env(local: str, incoming: str) -> dict[str, Any]:
    """Compute key-level differences between `local` and `incoming` `.env` text."""
    return _native.diff_env(local, incoming)


def merge_env(local: str, incoming: str, strategy: str) -> dict[str, Any]:
    """Apply `strategy` ('merge', 'overwrite', or 'skip') between `local` and `incoming`."""
    return _native.merge_env(local, incoming, strategy)


def ensure_gitignore(existing: str | None = None) -> dict[str, Any]:
    """Ensure `.env`, `.env.*`, `!.env.enc`, and `!.env.example` rules are present."""
    return _native.ensure_gitignore(existing)


def count_keys(env_content: str) -> int:
    """Count unique parsed variable keys in `.env` text using the Rust core parser."""
    return len(diff_env("", env_content)["added"])


def apply_gitignore_guard(target_file_path: str | Path) -> dict[str, Any]:
    """Ensure `.gitignore` in the target file's directory protects plaintext `.env` files."""
    target_dir = Path(target_file_path).resolve().parent
    gitignore_path = target_dir / ".gitignore"
    existing = gitignore_path.read_bytes().decode("utf-8") if gitignore_path.exists() else None
    update = ensure_gitignore(existing)
    if update["changed"]:
        target_dir.mkdir(parents=True, exist_ok=True)
        gitignore_path.write_bytes(update["content"].encode("utf-8"))
    return {
        "path": str(gitignore_path),
        "changed": bool(update["changed"]),
        "added_rules": list(update["added_rules"]),
    }


def push_file(
    input_path: str | Path = ".env",
    output_path: str | Path = ".env.enc",
    *,
    pasted: str | None = None,
    passphrase: str,
    update_gitignore: bool = True,
) -> dict[str, Any]:
    """Encrypt `.env` file content (or pasted text) into `output_path` (`.env.enc`)."""
    in_path = Path(input_path)
    out_path = Path(output_path)

    if pasted is not None:
        content = normalize_pasted(pasted)
        if not content:
            raise ValueError("pasted .env content is empty")
    else:
        if not in_path.exists():
            raise FileNotFoundError(f"input file '{in_path}' does not exist")
        content = in_path.read_bytes().decode("utf-8")

    key_count = count_keys(content)
    encrypted = push(content, passphrase)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(encrypted)

    gitignore = apply_gitignore_guard(out_path) if update_gitignore else None
    return {
        "key_count": key_count,
        "output_path": str(out_path),
        "bytes_written": len(encrypted),
        "gitignore": gitignore,
    }


def pull_file(
    input_path: str | Path = ".env.enc",
    output_path: str | Path = ".env",
    *,
    passphrase: str,
    strategy: str | None = None,
    update_gitignore: bool = True,
) -> dict[str, Any]:
    """Decrypt `input_path` (`.env.enc`) and write or merge into `output_path` (`.env`)."""
    in_path = Path(input_path)
    out_path = Path(output_path)

    if not in_path.exists():
        raise FileNotFoundError(
            f"encrypted file '{in_path}' not found (run `secure-my-env push` first)"
        )

    encrypted = in_path.read_bytes()
    incoming = pull(encrypted, passphrase)

    diff = None
    if out_path.exists():
        local = out_path.read_bytes().decode("utf-8")
        diff = diff_env(local, incoming)
        if strategy is None:
            raise ValueError(
                f"existing '{out_path}' detected; specify strategy ('merge', 'overwrite', or 'skip')"
            )
        merged = merge_env(local, incoming, strategy)
        applied = bool(merged["applied"])
        final_content = merged["content"]
        if applied:
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(final_content.encode("utf-8"))
        action = strategy.strip().lower()
        key_count = count_keys(final_content)
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(incoming.encode("utf-8"))
        action = "created"
        applied = True
        key_count = count_keys(incoming)

    gitignore = apply_gitignore_guard(out_path) if update_gitignore else None
    return {
        "action": action,
        "applied": applied,
        "key_count": key_count,
        "output_path": str(out_path),
        "diff": diff,
        "gitignore": gitignore,
    }


def pack_file(
    input_path: str | Path = ".env",
    output_path: str | Path = ".env.enc",
    *,
    pasted: str | None = None,
    passphrase: str,
    update_gitignore: bool = True,
) -> dict[str, Any]:
    """Alias for `push_file`."""
    return push_file(
        input_path,
        output_path,
        pasted=pasted,
        passphrase=passphrase,
        update_gitignore=update_gitignore,
    )


def unpack_file(
    input_path: str | Path = ".env.enc",
    output_path: str | Path = ".env",
    *,
    passphrase: str,
    strategy: str | None = None,
    update_gitignore: bool = True,
) -> dict[str, Any]:
    """Alias for `pull_file`."""
    return pull_file(
        input_path,
        output_path,
        passphrase=passphrase,
        strategy=strategy,
        update_gitignore=update_gitignore,
    )


__all__ = [
    "PASSPHRASE_TIP",
    "VERSION",
    "__version__",
    "apply_gitignore_guard",
    "count_keys",
    "diff_env",
    "ensure_gitignore",
    "merge_env",
    "normalize_pasted",
    "pack",
    "pack_file",
    "pull",
    "pull_file",
    "push",
    "push_file",
    "unpack",
    "unpack_file",
]
