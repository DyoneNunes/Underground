"""
FastAPI GPU Worker for Underground 027 (GTX 1650 over Tailscale).
Receives Front + Back garment images, runs CUDA background removal + anatomical UV alignment
+ headless Blender .glb reconstruction, and returns/uploads the final Draco GLB.
"""
from __future__ import annotations

import asyncio
import hmac
import os
import shutil
import subprocess
import time
import uuid
from typing import Dict, Optional

import httpx
from fastapi import BackgroundTasks, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.preprocess import prepare_garment_textures

app = FastAPI(title="Underground 027 GPU Worker", version="1.0.0")

JOBS_ROOT = "/tmp/gpu-jobs"
BLENDER_BIN = os.getenv("BLENDER_BIN", "/opt/blender/blender")
BLENDER_SCRIPT = os.path.join(os.path.dirname(__file__), "blender_garment.py")
WORKER_SECRET = os.getenv("GPU_WORKER_SECRET", "").strip()

os.makedirs(JOBS_ROOT, exist_ok=True)

# Serialize GPU jobs cleanly so GTX 1650 (4 GB VRAM) never faces concurrent OOM
_GPU_LOCK = asyncio.Lock()

# In-memory job registry (kept clean by periodic TTL pruning)
_JOBS: Dict[str, dict] = {}


def _verify_secret(x_worker_secret: Optional[str]) -> None:
    if not WORKER_SECRET:
        raise HTTPException(status_code=500, detail="GPU_WORKER_SECRET not configured on GPU worker")
    if not x_worker_secret or not hmac.compare_digest(x_worker_secret.strip(), WORKER_SECRET):
        raise HTTPException(status_code=401, detail="Invalid worker secret")


def _cleanup_old_jobs(max_age_sec: int = 3600) -> None:
    now = time.time()
    stale = [jid for jid, info in _JOBS.items() if now - info.get("created_at", now) > max_age_sec]
    for jid in stale:
        job_dir = os.path.join(JOBS_ROOT, jid)
        shutil.rmtree(job_dir, ignore_errors=True)
        _JOBS.pop(jid, None)


def _run_pipeline_sync(
    job_dir: str,
    front_bytes: bytes,
    back_bytes: Optional[bytes],
    model_type: str,
    primary_color: str,
    secondary_color: str,
) -> str:
    meta = prepare_garment_textures(
        front_bytes=front_bytes,
        back_bytes=back_bytes,
        out_dir=job_dir,
        primary_hex=primary_color,
    )

    meta_path = os.path.join(job_dir, "geometry.json")
    glb_path = os.path.join(job_dir, "model.glb")
    cmd = [
        BLENDER_BIN,
        "--background",
        "--python",
        BLENDER_SCRIPT,
        "--",
        "--meta",
        meta_path,
        "--output",
        glb_path,
    ]

    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    if proc.returncode != 0 or not os.path.exists(glb_path):
        tail = (proc.stderr or proc.stdout or "Blender export failed")[-400:]
        raise RuntimeError(f"Blender failed ({proc.returncode}): {tail}")

    return glb_path


async def _process_job(
    job_id: str,
    front_bytes: bytes,
    back_bytes: Optional[bytes],
    model_type: str,
    primary_color: str,
    secondary_color: str,
    callback_url: Optional[str],
) -> None:
    job_dir = os.path.join(JOBS_ROOT, job_id)
    os.makedirs(job_dir, exist_ok=True)
    _JOBS[job_id]["status"] = "processing"

    try:
        async with _GPU_LOCK:
            glb_path = await asyncio.to_thread(
                _run_pipeline_sync,
                job_dir,
                front_bytes,
                back_bytes,
                model_type,
                primary_color,
                secondary_color,
            )

        _JOBS[job_id]["status"] = "ready"
        _JOBS[job_id]["glb_path"] = glb_path

        if callback_url:
            async with httpx.AsyncClient(timeout=45.0) as client:
                with open(glb_path, "rb") as f:
                    files = {"model": ("model.glb", f, "model/gltf-binary")}
                    headers = {"X-Worker-Secret": WORKER_SECRET}
                    await client.post(callback_url, files=files, headers=headers)
    except Exception as exc:
        err_msg = str(exc)[:300]
        _JOBS[job_id]["status"] = "failed"
        _JOBS[job_id]["error"] = err_msg
        if callback_url:
            try:
                async with httpx.AsyncClient(timeout=15.0) as client:
                    await client.post(
                        callback_url,
                        json={"status": "failed", "error": err_msg},
                        headers={"X-Worker-Secret": WORKER_SECRET},
                    )
            except Exception:
                pass


@app.get("/health")
def health():
    gpu_name = "unavailable"
    try:
        res = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total,memory.free", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip():
            gpu_name = res.stdout.strip()
    except Exception:
        pass

    return {
        "status": "ok",
        "gpu": gpu_name,
        "blender_exists": os.path.exists(BLENDER_BIN),
        "active_jobs": len([j for j in _JOBS.values() if j["status"] in ("queued", "processing")]),
    }


@app.post("/jobs/render-garment", status_code=202)
async def create_render_job(
    background_tasks: BackgroundTasks,
    x_worker_secret: Optional[str] = Header(default=None),
    product_id: str = Form(...),
    model_type: str = Form("tshirt"),
    primary_color: str = Form("#141312"),
    secondary_color: str = Form("#FF2E4C"),
    callback_url: Optional[str] = Form(default=None),
    front_image: UploadFile = File(...),
    back_image: Optional[UploadFile] = File(default=None),
):
    _verify_secret(x_worker_secret)
    _cleanup_old_jobs()

    front_bytes = await front_image.read()
    back_bytes = await back_image.read() if back_image else None

    job_id = f"{product_id[:8]}-{uuid.uuid4().hex[:10]}"
    _JOBS[job_id] = {
        "job_id": job_id,
        "product_id": product_id,
        "status": "queued",
        "created_at": time.time(),
        "glb_path": None,
        "error": None,
    }

    background_tasks.add_task(
        _process_job,
        job_id,
        front_bytes,
        back_bytes,
        model_type,
        primary_color,
        secondary_color,
        callback_url.strip() if callback_url else None,
    )

    return {"job_id": job_id, "status": "queued"}


@app.get("/jobs/{job_id}")
def get_job_status(job_id: str, x_worker_secret: Optional[str] = Header(default=None)):
    _verify_secret(x_worker_secret)
    job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "job_id": job["job_id"],
        "status": job["status"],
        "error": job["error"],
    }


@app.get("/jobs/{job_id}/result")
def get_job_result(job_id: str, x_worker_secret: Optional[str] = Header(default=None)):
    _verify_secret(x_worker_secret)
    job = _JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job["status"] != "ready" or not job["glb_path"] or not os.path.exists(job["glb_path"]):
        raise HTTPException(status_code=409, detail=f"Job not ready (status={job['status']})")
    return FileResponse(job["glb_path"], media_type="model/gltf-binary", filename=f"{job_id}.glb")
