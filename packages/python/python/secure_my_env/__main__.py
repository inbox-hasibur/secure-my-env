"""Allow running `python -m secure_my_env` directly."""

from __future__ import annotations

import sys

from .cli import main

if __name__ == "__main__":
    sys.exit(main())
