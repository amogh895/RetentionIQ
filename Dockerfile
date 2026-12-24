FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends build-essential libgomp1 && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend ./backend
COPY 03_DATA_REFERENCE ./03_DATA_REFERENCE
COPY 02_ANALYSIS/supporting_analysis/pipeline_metrics.json ./02_ANALYSIS/supporting_analysis/pipeline_metrics.json
COPY run_app.py ./run_app.py

EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
