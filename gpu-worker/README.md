# Underground 027 — GPU Worker (GTX 1650 + Tailscale)

Microsserviço isolado para rodar no servidor com **GTX 1650 (4 GB VRAM)**.  
Recebe as fotos **Frente + Costas** via Tailscale, executa recorte com `rembg` (ONNX CUDA), projeta em atlas UV anatômico (preservando estampas frente/costas e alinhando costuras) e exporta o arquivo **`.glb`** volumétrico via **Blender 4.2 Headless** comprimido com Draco.

## 1. Pré-requisitos no servidor da GTX 1650
- NVIDIA Driver + `nvidia-container-toolkit` instalados (`nvidia-smi` funcionando no host e dentro do Docker)
- Tailscale conectado à mesma tailnet do servidor da aplicação (`tailscale ip -4`)

## 2. Subir o GPU Worker
```bash
cd gpu-worker
cp .env.example .env
# Gere ou cole o mesmo GPU_WORKER_SECRET usado no .env do servidor principal:
# openssl rand -hex 32
nano .env

docker compose up -d --build
```

Teste o endpoint de saúde pela rede Tailscale:
```bash
curl http://<IP_TAILSCALE_SERVIDOR_GPU>:8787/health
```

## 3. Configurar o servidor principal (App / Backend)
No `.env` da raiz do repositório (onde roda este projeto):
```env
GPU_WORKER_URL=http://<IP_TAILSCALE_SERVIDOR_GPU>:8787
GPU_WORKER_SECRET=<MESMO_TOKEN_HEX>
# Opcional: se definido, o servidor GPU envia o .glb de volta por webhook;
# se vazio, o Backend baixa automaticamente via polling pelo Tailscale assim que concluir.
BACKEND_INTERNAL_URL=http://<IP_TAILSCALE_SERVIDOR_APP>:3006
```
Depois reinicie o backend (`docker compose up -d --build backend`).
