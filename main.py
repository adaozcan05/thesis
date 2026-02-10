from fastapi import FastAPI

app = FastAPI(title="Project Brain")

@app.get("/")
def root():
    return {"status": "ok", "message": "Backend running"}
