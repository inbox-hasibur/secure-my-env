"""Zero-dependency Python CLI for secure-my-env matching Rust and Node CLI parity."""

from __future__ import annotations

import argparse
import getpass
import os
from pathlib import Path
import sys
from typing import Sequence

from . import (
    PASSPHRASE_TIP,
    VERSION,
    apply_gitignore_guard,
    count_keys,
    diff_env,
    merge_env,
    normalize_pasted,
    pull,
    push,
)


def _prompt_line(prompt_text: str) -> str:
    sys.stdout.write(prompt_text)
    sys.stdout.flush()
    line = sys.stdin.readline()
    return line.rstrip("\r\n") if line else ""


def _prompt_masked_passphrase(prompt_text: str) -> str:
    if sys.stdin.isatty():
        return getpass.getpass(prompt_text)
    return _prompt_line(prompt_text)


def _resolve_passphrase(
    password_flag: str | None,
    password_env: str | None,
    *,
    confirm: bool,
) -> str:
    if password_flag is not None:
        if not password_flag:
            raise ValueError("passphrase must not be empty")
        return password_flag

    if password_env is not None:
        value = os.environ.get(password_env)
        if value is None:
            raise ValueError(f"environment variable '{password_env}' is not set")
        if not value:
            raise ValueError(f"environment variable '{password_env}' is empty")
        return value

    if confirm:
        print(PASSPHRASE_TIP)
        first = _prompt_masked_passphrase("Passphrase: ")
        if not first:
            raise ValueError("passphrase must not be empty")
        second = _prompt_masked_passphrase("Confirm passphrase: ")
        if first != second:
            raise ValueError("passphrases do not match")
        return first

    passphrase = _prompt_masked_passphrase("Passphrase: ")
    if not passphrase:
        raise ValueError("passphrase must not be empty")
    return passphrase


def _resolve_push_input(args: argparse.Namespace) -> str:
    if args.paste is not None:
        normalized = normalize_pasted(args.paste)
        if not normalized:
            raise ValueError("pasted .env content is empty")
        return normalized

    in_path = Path(args.input)
    if in_path.exists():
        return in_path.read_bytes().decode("utf-8")

    answer = _prompt_line(
        f"No '{args.input}' found. Paste .env content interactively now? [Y/n]: "
    ).strip().lower()
    if answer in {"n", "no"}:
        raise ValueError(
            f"aborted: '{args.input}' does not exist and no pasted input was provided"
        )

    print("Paste your .env content below. Type END on its own line (or EOF) when finished:")
    lines: list[str] = []
    for raw_line in sys.stdin:
        line = raw_line.rstrip("\r\n")
        if line.strip() == "END":
            break
        lines.append(line)

    normalized = normalize_pasted("\n".join(lines))
    if not normalized:
        raise ValueError("no .env content was pasted")
    return normalized


def _prompt_merge_strategy() -> str:
    print("Choose how to handle existing local .env:")
    print("  1) Merge (Add New Keys Only — keep local values)")
    print("  2) Overwrite (Replace local .env completely)")
    print("  3) Skip (Leave local .env unchanged)")
    choice = _prompt_line("Select [1-3] (default 1): ").strip().lower()
    if choice in {"", "1", "merge"}:
        return "merge"
    if choice in {"2", "overwrite"}:
        return "overwrite"
    if choice in {"3", "skip"}:
        return "skip"
    raise ValueError(f"invalid selection '{choice}'")


def _format_gitignore_status(target_path: Path, disabled: bool) -> str:
    if disabled:
        return "skipped (--no-gitignore)"
    guard = apply_gitignore_guard(target_path)
    try:
        display_path = os.path.relpath(guard["path"], os.getcwd())
    except ValueError:
        display_path = guard["path"]
    if guard["changed"]:
        return f"updated {display_path} (added: {', '.join(guard['added_rules'])})"
    return f"{display_path} already protected"


def _run_push(args: argparse.Namespace) -> int:
    content = _resolve_push_input(args)
    key_count = count_keys(content)
    passphrase = _resolve_passphrase(args.password, args.password_env, confirm=True)
    encrypted = push(content, passphrase)

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(encrypted)

    gi_status = _format_gitignore_status(out_path, args.no_gitignore)
    print(f"Pushed {key_count} key(s) -> {args.output} (.gitignore: {gi_status})")
    return 0


def _run_pull(args: argparse.Namespace) -> int:
    in_path = Path(args.input)
    if not in_path.exists():
        raise FileNotFoundError(
            f"encrypted file '{args.input}' not found (run `secure-my-env push` first)"
        )

    encrypted = in_path.read_bytes()
    passphrase = _resolve_passphrase(args.password, args.password_env, confirm=False)
    incoming = pull(encrypted, passphrase)

    out_path = Path(args.output)
    if out_path.exists():
        local = out_path.read_bytes().decode("utf-8")
        diff = diff_env(local, incoming)
        print(
            f"Existing {args.output} detected: +{len(diff['added'])} new, "
            f"~{len(diff['conflicting'])} conflicting, ={len(diff['unchanged'])} unchanged"
        )
        strategy = args.strategy or _prompt_merge_strategy()
        merged = merge_env(local, incoming, strategy)
        if merged["applied"]:
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(merged["content"].encode("utf-8"))

        if strategy == "merge":
            summary_action = (
                f"merged (+{len(merged['diff']['added'])} new key(s))"
                if merged["applied"]
                else "up to date (no new keys to add)"
            )
        elif strategy == "overwrite":
            summary_action = "overwritten"
        else:
            summary_action = "skipped (local .env unchanged)"
    else:
        key_count = count_keys(incoming)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(incoming.encode("utf-8"))
        summary_action = f"created ({key_count} key(s))"

    gi_status = _format_gitignore_status(out_path, args.no_gitignore)
    print(f"Pulled {args.input} -> {args.output} [{summary_action}] (.gitignore: {gi_status})")
    return 0


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="secure-my-env",
        description="Zero-friction encrypted .env push/pull and smart merger",
    )
    parser.add_argument("-V", "--version", action="version", version=f"secure-my-env {VERSION}")

    subparsers = parser.add_subparsers(dest="command", required=True)

    push_parser = subparsers.add_parser(
        "push",
        aliases=["pack"],
        help="Encrypt local .env (or pasted secrets) into commit-safe .env.enc",
    )
    push_parser.add_argument(
        "paste",
        nargs="?",
        default=None,
        help="Optional inline .env content to encrypt directly",
    )
    push_parser.add_argument(
        "-i", "--input", default=".env", help="Plaintext .env input file (default: .env)"
    )
    push_parser.add_argument(
        "-o", "--output", default=".env.enc", help="Encrypted .env.enc output file (default: .env.enc)"
    )
    push_pass_group = push_parser.add_mutually_exclusive_group()
    push_pass_group.add_argument("--password", help="Supply encryption passphrase directly")
    push_pass_group.add_argument(
        "--password-env", help="Read passphrase from environment variable"
    )
    push_parser.add_argument(
        "--no-gitignore", action="store_true", help="Skip checking or updating .gitignore"
    )

    pull_parser = subparsers.add_parser(
        "pull",
        aliases=["unpack"],
        help="Decrypt .env.enc and create or merge with local .env",
    )
    pull_parser.add_argument(
        "-i", "--input", default=".env.enc", help="Encrypted .env.enc input file (default: .env.enc)"
    )
    pull_parser.add_argument(
        "-o", "--output", default=".env", help="Target .env output file (default: .env)"
    )
    pull_parser.add_argument(
        "-s",
        "--strategy",
        choices=["merge", "overwrite", "skip"],
        default=None,
        help="Conflict strategy when local .env exists",
    )
    pull_pass_group = pull_parser.add_mutually_exclusive_group()
    pull_pass_group.add_argument("--password", help="Supply decryption passphrase directly")
    pull_pass_group.add_argument(
        "--password-env", help="Read passphrase from environment variable"
    )
    pull_parser.add_argument(
        "--no-gitignore", action="store_true", help="Skip checking or updating .gitignore"
    )

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Entry point for the `secure-my-env` Python CLI."""
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    try:
        if args.command in {"push", "pack"}:
            return _run_push(args)
        if args.command in {"pull", "unpack"}:
            return _run_pull(args)
        parser.print_help()
        return 1
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
