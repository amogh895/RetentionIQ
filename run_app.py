import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def main():
    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if not dist_index.exists():
        print("[RetentionIQ] frontend/dist not found. Run 'cd frontend && npm install && npm run build' first for bundled UI, or run 'npm run dev' separately.")
    print("[RetentionIQ] Starting FastAPI + ML backend at http://127.0.0.1:8000 ...")
    subprocess.run(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8000"],
        cwd=str(ROOT),
        check=True,
    )


if __name__ == "__main__":
    main()
