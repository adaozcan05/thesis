#!/bin/bash
# Start both backend and frontend together.
# Press Ctrl+C to stop both.

trap 'kill 0' EXIT

echo "Starting backend on http://localhost:8000 ..."
uvicorn app.main:app --reload &

echo "Starting frontend on http://localhost:5173 ..."
cd frontend && npm run dev &

wait
