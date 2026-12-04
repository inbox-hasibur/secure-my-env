from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

import secure_my_env


PKG_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = PKG_ROOT.parent.parent


def _resolve_rust_binary() -> Path:
    exe_name = "secure-my-env.exe" if sys.platform == "win32" else "secure-my-env"
    debug_bin = REPO_ROOT / "target" / "debug" / exe_name
    if not debug_bin.exists():
        subprocess.run(
            ["cargo", "build", "-p", "secure-my-env-cli"],
            cwd=REPO_ROOT,
            check=True,
        )
    if not debug_bin.exists():
        raise FileNotFoundError(f"Expected compiled Rust binary at {debug_bin}")
    return debug_bin


def _run_py_cli(cwd: Path, args: list[str], *, stdin_text: str | None = None, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    return subprocess.run(
        [sys.executable, "-m", "secure_my_env", *args],
        cwd=cwd,
        input=stdin_text,
        text=True,
        encoding="utf-8",
        capture_output=True,
        env=merged_env,
    )


class TestPythonApi(unittest.TestCase):
    def test_pack_unpack_round_trip_and_wrong_passphrase(self) -> None:
        sample = "# Config\nPORT=8000\nGREETING=\"হ্যালো secure-my-env 🔐\"\n"
        packed = secure_my_env.pack(sample, "py-secret-pw")
        self.assertIsInstance(packed, bytes)
        self.assertGreaterEqual(len(packed), 53)

        unpacked = secure_my_env.unpack(packed, "py-secret-pw")
        self.assertEqual(unpacked, sample)

        with self.assertRaises(ValueError):
            secure_my_env.unpack(packed, "wrong-password")

    def test_diff_merge_and_ensure_gitignore(self) -> None:
        local = "# Local comment\nPORT=9000\nSAME=ok\n"
        incoming = "PORT=3000\nSAME=ok\nNEW_KEY=from_bundle\n"

        diff = secure_my_env.diff_env(local, incoming)
        self.assertEqual(diff["added"], ["NEW_KEY"])
        self.assertEqual(diff["unchanged"], ["SAME"])
        self.assertEqual(len(diff["conflicting"]), 1)
        self.assertEqual(diff["conflicting"][0]["key"], "PORT")
        self.assertEqual(diff["conflicting"][0]["local_value"], "9000")
        self.assertEqual(diff["conflicting"][0]["incoming_value"], "3000")

        merged = secure_my_env.merge_env(local, incoming, "merge")
        self.assertTrue(merged["applied"])
        self.assertEqual(
            merged["content"],
            "# Local comment\nPORT=9000\nSAME=ok\nNEW_KEY=from_bundle\n",
        )

        overwritten = secure_my_env.merge_env(local, incoming, "overwrite")
        self.assertTrue(overwritten["applied"])
        self.assertEqual(overwritten["content"], incoming)

        skipped = secure_my_env.merge_env(local, incoming, "skip")
        self.assertFalse(skipped["applied"])
        self.assertEqual(skipped["content"], local)

        gi_created = secure_my_env.ensure_gitignore("target/\n")
        self.assertTrue(gi_created["changed"])
        self.assertEqual(
            gi_created["added_rules"], [".env", ".env.*", "!.env.enc", "!.env.example"]
        )

        gi_repeat = secure_my_env.ensure_gitignore(gi_created["content"])
        self.assertFalse(gi_repeat["changed"])
        self.assertEqual(gi_repeat["added_rules"], [])

    def test_pack_and_unpack_file_helpers(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            env_path = root / ".env"
            enc_path = root / ".env.enc"
            env_path.write_bytes(b"A=1\nB=2\n")

            pack_res = secure_my_env.pack_file(env_path, enc_path, passphrase="file-pw")
            self.assertEqual(pack_res["key_count"], 2)
            self.assertTrue(enc_path.exists())
            self.assertTrue(pack_res["gitignore"]["changed"])

            env_path.unlink()
            unpack_res = secure_my_env.unpack_file(enc_path, env_path, passphrase="file-pw")
            self.assertEqual(unpack_res["action"], "created")
            self.assertEqual(env_path.read_bytes(), b"A=1\nB=2\n")


class TestPythonCli(unittest.TestCase):
    def test_version_and_auto_read_pack_and_unpack(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ver = _run_py_cli(root, ["--version"])
            self.assertEqual(ver.returncode, 0, ver.stderr)
            self.assertRegex(ver.stdout.strip(), r"^secure-my-env \d+\.\d+\.\d+$")

            src = root / "src"
            dst = root / "dst"
            src.mkdir()
            dst.mkdir()
            payload = "# Python CLI\nPORT=8080\nSECRET=\"val # hash\"\n"
            (src / ".env").write_bytes(payload.encode("utf-8"))

            pack_res = _run_py_cli(src, ["pack", "--password", "py-cli-pw"])
            self.assertEqual(pack_res.returncode, 0, pack_res.stderr)
            self.assertTrue((src / ".env.enc").exists())
            self.assertIn("!.env.enc", (src / ".gitignore").read_text(encoding="utf-8"))

            shutil.copy2(src / ".env.enc", dst / ".env.enc")
            unpack_res = _run_py_cli(dst, ["unpack", "--password", "py-cli-pw"])
            self.assertEqual(unpack_res.returncode, 0, unpack_res.stderr)
            self.assertEqual((dst / ".env").read_bytes(), payload.encode("utf-8"))
            self.assertTrue((dst / ".gitignore").exists())

    def test_inline_paste_interactive_paste_strategies_and_password_env(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)

            # Inline paste without local .env
            inline_res = _run_py_cli(root, ["pack", "A=1\\nB=2", "--password", "inline-pw"])
            self.assertEqual(inline_res.returncode, 0, inline_res.stderr)
            self.assertTrue((root / ".env.enc").exists())
            self.assertFalse((root / ".env").exists())

            unpack_inline = _run_py_cli(root, ["unpack", "--password", "inline-pw"])
            self.assertEqual(unpack_inline.returncode, 0, unpack_inline.stderr)
            self.assertEqual((root / ".env").read_bytes(), b"A=1\nB=2")

            # Interactive piped paste fallback
            interactive_dir = root / "interactive"
            interactive_dir.mkdir()
            inter_res = _run_py_cli(
                interactive_dir,
                ["pack"],
                stdin_text="y\nHOST=localhost\nPORT=5173\nEND\npiped-pw\npiped-pw\n",
            )
            self.assertEqual(inter_res.returncode, 0, inter_res.stderr)
            self.assertIn("Tip: Use a strong passphrase", inter_res.stdout)

            # Test strategies + --password-env + wrong passphrase safety
            strat_dir = root / "strategies"
            strat_dir.mkdir()
            incoming = "PORT=3000\nSAME=ok\nADDED=from_pack\n"
            local_initial = "# Keep\nPORT=9000\nSAME=ok\nLOCAL_ONLY=1\n"
            (strat_dir / ".env").write_bytes(incoming.encode("utf-8"))

            pack_env = _run_py_cli(
                strat_dir,
                ["pack", "--password-env", "PY_SECURE_MY_ENV_SECRET"],
                env={"PY_SECURE_MY_ENV_SECRET": "env-pass-123"},
            )
            self.assertEqual(pack_env.returncode, 0, pack_env.stderr)

            (strat_dir / ".env").write_bytes(local_initial.encode("utf-8"))

            wrong = _run_py_cli(
                strat_dir,
                ["unpack", "--strategy", "overwrite", "--password", "wrong-pw"],
            )
            self.assertNotEqual(wrong.returncode, 0)
            self.assertEqual((strat_dir / ".env").read_bytes(), local_initial.encode("utf-8"))

            skip = _run_py_cli(
                strat_dir,
                ["unpack", "--strategy", "skip", "--password-env", "PY_SECURE_MY_ENV_SECRET"],
                env={"PY_SECURE_MY_ENV_SECRET": "env-pass-123"},
            )
            self.assertEqual(skip.returncode, 0, skip.stderr)
            self.assertEqual((strat_dir / ".env").read_bytes(), local_initial.encode("utf-8"))

            merge = _run_py_cli(
                strat_dir,
                ["unpack", "--strategy", "merge", "--password", "env-pass-123"],
            )
            self.assertEqual(merge.returncode, 0, merge.stderr)
            self.assertEqual(
                (strat_dir / ".env").read_bytes(),
                b"# Keep\nPORT=9000\nSAME=ok\nLOCAL_ONLY=1\nADDED=from_pack\n",
            )

            overwrite = _run_py_cli(
                strat_dir,
                ["unpack", "--strategy", "overwrite", "--password", "env-pass-123"],
            )
            self.assertEqual(overwrite.returncode, 0, overwrite.stderr)
            self.assertEqual((strat_dir / ".env").read_bytes(), incoming.encode("utf-8"))


class TestCrossCompatibilityRustAndPython(unittest.TestCase):
    def test_bidirectional_rust_cli_and_python_pyo3_parity(self) -> None:
        rust_bin = _resolve_rust_binary()
        passphrase = "cross-py-rust-secret-🔐"
        payload = "# Cross-compat\nPORT=4000\nSECRET=\"line1\\nline2 # hash\"\nUNICODE=বাংলা\n"

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)

            # Direction 1: Rust CLI pack -> Python CLI unpack
            r2p_src = root / "r2p_src"
            r2p_dst = root / "r2p_dst"
            r2p_src.mkdir()
            r2p_dst.mkdir()
            (r2p_src / ".env").write_bytes(payload.encode("utf-8"))

            rust_pack = subprocess.run(
                [str(rust_bin), "pack", "--password", passphrase],
                cwd=r2p_src,
                text=True,
                encoding="utf-8",
                capture_output=True,
            )
            self.assertEqual(rust_pack.returncode, 0, rust_pack.stderr)

            shutil.copy2(r2p_src / ".env.enc", r2p_dst / ".env.enc")
            py_unpack = _run_py_cli(r2p_dst, ["unpack", "--password", passphrase])
            self.assertEqual(py_unpack.returncode, 0, py_unpack.stderr)
            self.assertEqual((r2p_dst / ".env").read_bytes(), payload.encode("utf-8"))

            # Direction 2: Python CLI pack -> Rust CLI unpack
            p2r_src = root / "p2r_src"
            p2r_dst = root / "p2r_dst"
            p2r_src.mkdir()
            p2r_dst.mkdir()
            (p2r_src / ".env").write_bytes(payload.encode("utf-8"))

            py_pack = _run_py_cli(p2r_src, ["pack", "--password", passphrase])
            self.assertEqual(py_pack.returncode, 0, py_pack.stderr)

            shutil.copy2(p2r_src / ".env.enc", p2r_dst / ".env.enc")
            rust_unpack = subprocess.run(
                [str(rust_bin), "unpack", "--password", passphrase],
                cwd=p2r_dst,
                text=True,
                encoding="utf-8",
                capture_output=True,
            )
            self.assertEqual(rust_unpack.returncode, 0, rust_unpack.stderr)
            self.assertEqual((p2r_dst / ".env").read_bytes(), payload.encode("utf-8"))


if __name__ == "__main__":
    unittest.main()
