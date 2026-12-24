import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def main():
    out_index = ROOT / "frontend" / "out" / "index.html"
    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if not out_index.exists() and not dist_index.exists():
        print("[RetentionIQ] Frontend build not found. Run 'cd frontend && npm install && npm run build' first.")
    print("[RetentionIQ] Starting Enterprise AI Backend & UI at http://127.0.0.1:8000 ...")
    subprocess.run(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=str(ROOT),
        check=True,
    )


if __name__ == "__main__":
    main()
