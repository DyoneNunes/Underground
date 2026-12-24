FROM nvidia/cuda:12.4.1-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    BLENDER_VERSION=4.2.5 \
    BLENDER_BIN=/opt/blender/blender \
    LD_LIBRARY_PATH=/usr/local/cuda/lib64:/usr/local/lib/python3.10/dist-packages/nvidia/cudnn/lib:/usr/local/lib/python3.10/dist-packages/nvidia/cublas/lib:/usr/local/lib/python3.10/dist-packages/nvidia/cufft/lib:/usr/local/lib/python3.10/dist-packages/nvidia/cuda_runtime/lib

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip python3-venv curl xz-utils ca-certificates \
    libgl1 libxi6 libxrender1 libxfixes3 libxxf86vm1 libxkbcommon0 \
    libsm6 libice6 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Install headless Blender 4.2 LTS (includes bundled Python + Draco + glTF 2.0 exporter)
RUN curl -fsSL "https://download.blender.org/release/Blender4.2/blender-${BLENDER_VERSION}-linux-x64.tar.xz" -o /tmp/blender.tar.xz \
    && mkdir -p /opt/blender \
    && tar -xf /tmp/blender.tar.xz -C /opt/blender --strip-components=1 \
    && rm -f /tmp/blender.tar.xz

WORKDIR /app

COPY requirements.txt ./
RUN python3 -m pip install --no-cache-dir --upgrade pip \
    && python3 -m pip install --no-cache-dir -r requirements.txt

# Pre-download lightweight segmentation model (~170MB) using CPU provider (no GPU attached during docker build)
RUN python3 -c "from rembg import new_session; new_session('u2net', providers=['CPUExecutionProvider'])" || true

COPY app ./app

RUN mkdir -p /tmp/gpu-jobs

EXPOSE 8787

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8787", "--workers", "1"]
