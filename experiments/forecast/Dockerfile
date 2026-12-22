FROM python:3.14-slim
WORKDIR /app
ENV OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt psycopg2-binary==2.9.13
COPY worker.py evaluate.py seed.csv.gz test_worker.py health.py ./
RUN python -m unittest -v test_worker
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 CMD ["python", "health.py"]
CMD ["python", "worker.py"]
