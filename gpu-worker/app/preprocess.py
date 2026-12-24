"""
CUDA-accelerated background extraction, sub-pixel Front<->Back contour alignment,
signed distance field generation, and subtle micro-fabric normal mapping.
"""
from __future__ import annotations

import json
import os
from typing import Optional, Tuple

import cv2
import numpy as np
from PIL import Image

_REMBG_SESSION = None


def _get_rembg_session():
    global _REMBG_SESSION
    if _REMBG_SESSION is not None:
        return _REMBG_SESSION
    try:
        import onnxruntime as ort

        if hasattr(ort, "preload_dlls"):
            ort.preload_dlls()

        from rembg import new_session

        model_name = os.getenv("REMBG_MODEL", "u2net").strip() or "u2net"
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        _REMBG_SESSION = new_session(model_name, providers=providers)
    except Exception:
        _REMBG_SESSION = False
    return _REMBG_SESSION


def _fallback_border_key(rgba: np.ndarray) -> np.ndarray:
    h, w = rgba.shape[:2]
    border = np.vstack([rgba[1, :, :3], rgba[h - 2, :, :3], rgba[:, 1, :3], rgba[:, w - 2, :3]]).astype(np.float32)
    bg = np.median(border, axis=0)
    dist = np.linalg.norm(rgba[:, :, :3].astype(np.float32) - bg[None, None, :], axis=2)
    rgba[:, :, 3] = np.where(dist > 34.0, 255, 0).astype(np.uint8)
    return rgba


def _extract_foreground_rgba(img_bytes: bytes, max_dim: int = 1024) -> np.ndarray:
    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_UNCHANGED)
    if bgr is None:
        raise ValueError("Imagem inválida ou corrompida.")

    if len(bgr.shape) == 2:
        bgr = cv2.cvtColor(bgr, cv2.COLOR_GRAY2BGRA)
    elif bgr.shape[2] == 3:
        bgr = cv2.cvtColor(bgr, cv2.COLOR_BGR2BGRA)

    h, w = bgr.shape[:2]
    scale = min(1.0, max_dim / float(max(h, w)))
    if scale < 1.0:
        bgr = cv2.resize(bgr, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)

    alpha = bgr[:, :, 3]
    transparent_ratio = float(np.mean(alpha < 240))

    if transparent_ratio < 0.02:
        session = _get_rembg_session()
        if session and session is not False:
            from rembg import remove

            rgb_pil = Image.fromarray(cv2.cvtColor(bgr[:, :, :3], cv2.COLOR_BGR2RGB))
            out_pil = remove(rgb_pil, session=session, post_process_mask=True)
            rgba = np.array(out_pil.convert("RGBA"))
        else:
            rgba = cv2.cvtColor(bgr, cv2.COLOR_BGRA2RGBA)
            rgba = _fallback_border_key(rgba)
    else:
        rgba = cv2.cvtColor(bgr, cv2.COLOR_BGRA2RGBA)

    # Keep only largest connected foreground component, preserving native soft edge alpha
    mask = (rgba[:, :, 3] > 28).astype(np.uint8)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    if num_labels > 1:
        areas = stats[1:, cv2.CC_STAT_AREA]
        largest_id = 1 + int(np.argmax(areas))
        keep = (labels == largest_id).astype(np.uint8)
        # Keep slight feather halo while dropping disconnected background specks
        keep_dilated = cv2.dilate(keep, np.ones((3, 3), np.uint8), iterations=1)
        rgba[:, :, 3] = np.where(keep_dilated > 0, rgba[:, :, 3], 0)

    ys, xs = np.where(rgba[:, :, 3] > 32)
    if len(xs) == 0 or len(ys) == 0:
        return rgba

    pad = 10
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    return rgba[y0:y1, x0:x1].copy()


def _measure_silhouette_profile(alpha: np.ndarray, rows: int = 240) -> Tuple[np.ndarray, np.ndarray, float, float, float, float]:
    small = cv2.resize(alpha, (200, rows), interpolation=cv2.INTER_AREA)
    raw_l = np.zeros(rows, dtype=np.float32)
    raw_r = np.ones(rows, dtype=np.float32)
    valid = np.zeros(rows, dtype=bool)
    first_r, last_r = rows - 1, 0

    for r in range(rows):
        xs = np.where(small[r] > 56)[0]
        if len(xs) > 0 and (xs[-1] - xs[0]) >= 6:
            raw_l[r] = xs[0] / 200.0
            raw_r[r] = (xs[-1] + 1) / 200.0
            valid[r] = True
            first_r = min(first_r, r)
            last_r = max(last_r, r)

    if last_r <= first_r:
        raw_l.fill(0.15)
        raw_r.fill(0.85)
        first_r, last_r = 4, rows - 5
    else:
        for r in range(rows):
            if not valid[r]:
                ref = first_r if r < first_r else last_r
                raw_l[r] = raw_l[ref]
                raw_r[r] = raw_r[ref]

    kernel = np.array([1, 2, 3, 2, 1], dtype=np.float32)
    kernel /= kernel.sum()
    row_l = np.convolve(np.pad(raw_l, 2, mode="edge"), kernel, mode="valid")
    row_r = np.convolve(np.pad(raw_r, 2, mode="edge"), kernel, mode="valid")

    span = max(10, last_r - first_r)
    s0 = int(first_r + span * 0.56)
    s1 = int(first_r + span * 0.80)
    torso_l = float(np.clip(np.median(row_l[s0 : s1 + 1]) if s1 >= s0 else 0.24, 0.06, 0.42))
    torso_r = float(np.clip(np.median(row_r[s0 : s1 + 1]) if s1 >= s0 else 0.76, 0.58, 0.94))

    return row_l, row_r, torso_l, torso_r, first_r / float(rows), (last_r + 1) / float(rows)


def _align_back_rgba_to_front(front_rgba: np.ndarray, back_rgba: np.ndarray) -> np.ndarray:
    """
    Registers the back image so when placed on the -Z face (uv.x = 1 - u),
    its torso core, left/right outer silhouette contours, and vertical span match
    the front contour 1:1 with zero shift on either lateral edge.
    """
    fh, fw = front_rgba.shape[:2]
    bh, bw = back_rgba.shape[:2]

    # Mirror front horizontally so its left/right features line up directly with back_rgba's 2D canvas
    target_alpha = cv2.flip(front_rgba[:, :, 3], 1)
    t_row_l, t_row_r, t_torso_l, t_torso_r, t_top_v, t_bot_v = _measure_silhouette_profile(target_alpha)
    b_row_l, b_row_r, b_torso_l, b_torso_r, b_top_v, b_bot_v = _measure_silhouette_profile(back_rgba[:, :, 3])

    rows = len(t_row_l)
    t_v_span = max(0.2, t_bot_v - t_top_v)
    b_v_span = max(0.2, b_bot_v - b_top_v)
    t_torso_w = max(0.14, t_torso_r - t_torso_l)
    b_torso_w = max(0.14, b_torso_r - b_torso_l)

    u_grid = (np.arange(fw, dtype=np.float32) + 0.5) / fw
    map_x = np.zeros((fh, fw), dtype=np.float32)
    map_y = np.zeros((fh, fw), dtype=np.float32)

    for y in range(fh):
        v_t = (y + 0.5) / fh
        v_rel = (v_t - t_top_v) / t_v_span
        v_b = float(np.clip(b_top_v + v_rel * b_v_span, 0.0, 1.0))
        map_y[y, :] = v_b * (bh - 1)

        rt_f = float(np.clip(v_t * (rows - 1), 0.0, rows - 1.001))
        rb_f = float(np.clip(v_b * (rows - 1), 0.0, rows - 1.001))
        rt0, rb0 = int(rt_f), int(rb_f)
        ft, fb = rt_f - rt0, rb_f - rb0

        tL = t_row_l[rt0] * (1.0 - ft) + t_row_l[min(rows - 1, rt0 + 1)] * ft
        tR = t_row_r[rt0] * (1.0 - ft) + t_row_r[min(rows - 1, rt0 + 1)] * ft
        bL = b_row_l[rb0] * (1.0 - fb) + b_row_l[min(rows - 1, rb0 + 1)] * fb
        bR = b_row_r[rb0] * (1.0 - fb) + b_row_r[min(rows - 1, rb0 + 1)] * fb

        has_l_wing = (t_torso_l - tL) > 0.035 and (b_torso_l - bL) > 0.025
        has_r_wing = (tR - t_torso_r) > 0.035 and (bR - b_torso_r) > 0.025

        u_src = np.empty_like(u_grid)
        left_mask = u_grid < t_torso_l
        right_mask = u_grid > t_torso_r
        mid_mask = ~(left_mask | right_mask)

        # Center core: rigid scale keeping chest/back prints undistorted
        if np.any(mid_mask):
            rel = (u_grid[mid_mask] - t_torso_l) / t_torso_w
            u_src[mid_mask] = b_torso_l + rel * b_torso_w

        if np.any(left_mask):
            if has_l_wing:
                rel = np.clip((u_grid[left_mask] - tL) / max(0.02, t_torso_l - tL), 0.0, 1.05)
                u_src[left_mask] = bL + rel * (b_torso_l - bL)
            else:
                rel = np.clip((u_grid[left_mask] - tL) / max(0.04, tR - tL), 0.0, 1.0)
                u_src[left_mask] = bL + rel * (bR - bL)

        if np.any(right_mask):
            if has_r_wing:
                rel = np.clip((u_grid[right_mask] - t_torso_r) / max(0.02, tR - t_torso_r), -0.05, 1.0)
                u_src[right_mask] = b_torso_r + rel * (bR - b_torso_r)
            else:
                rel = np.clip((u_grid[right_mask] - tL) / max(0.04, tR - tL), 0.0, 1.0)
                u_src[right_mask] = bL + rel * (bR - bL)

        map_x[y, :] = np.clip(u_src, 0.0, 1.0) * (bw - 1)

    aligned = cv2.remap(
        back_rgba,
        map_x,
        map_y,
        interpolation=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(0, 0, 0, 0),
    )

    return aligned


def _bleed_rgb_clean(rgba: np.ndarray, radius: int = 24) -> np.ndarray:
    """
    Propagates pure opaque interior RGB (alpha >= 205) outward over soft/transparent perimeter
    pixels using exact-color neighbor dilation so UV borders never show white or green fringes.
    """
    rgb = rgba[:, :, :3].astype(np.float32)
    valid = rgba[:, :, 3] >= 205

    if not np.any(valid):
        return rgba[:, :, :3].copy()

    # Fast iterative 4/8-neighbor masked box dilation preserving exact adjacent fabric hue
    valid_f = valid.astype(np.float32)
    rgb = rgb * valid_f[:, :, None]
    kernel = np.ones((3, 3), dtype=np.float32)

    for _ in range(radius):
        if np.all(valid):
            break
        weight_sum = cv2.filter2D(valid_f, cv2.CV_32F, kernel, borderType=cv2.BORDER_REPLICATE)
        need = (~valid) & (weight_sum > 0.01)
        if not np.any(need):
            break
        for ch in range(3):
            chan_sum = cv2.filter2D(rgb[:, :, ch], cv2.CV_32F, kernel, borderType=cv2.BORDER_REPLICATE)
            rgb[:, :, ch] = np.where(need, chan_sum / np.maximum(weight_sum, 1e-5), rgb[:, :, ch])
        valid = valid | need
        valid_f = valid.astype(np.float32)

    return np.clip(rgb, 0, 255).astype(np.uint8)


def _synthesize_back_rgba(front_rgba: np.ndarray) -> np.ndarray:
    opaque = front_rgba[front_rgba[:, :, 3] > 200][:, :3]
    dom = tuple(int(c) for c in np.median(opaque, axis=0)) if len(opaque) > 0 else (24, 22, 21)
    h, w = front_rgba.shape[:2]
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = dom
    out[:, :, 3] = cv2.flip(front_rgba[:, :, 3], 1)
    return out


def _build_subtle_fabric_normal(front_rgb: np.ndarray, out_size: int = 512) -> np.ndarray:
    """
    Gentle micro-relief normal map from smooth luminance folds ONLY.
    Avoids high-frequency periodic stripes so close-up views never show moire artifacts.
    """
    gray = cv2.cvtColor(cv2.resize(front_rgb, (out_size, out_size), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    low = cv2.GaussianBlur(gray, (35, 35), 0)
    mid = cv2.GaussianBlur(gray, (9, 9), 0)
    folds = (mid - low).astype(np.float32)

    dx = cv2.Sobel(folds, cv2.CV_32F, 1, 0, ksize=5) * 0.45
    dy = cv2.Sobel(folds, cv2.CV_32F, 0, 1, ksize=5) * 0.45
    nz = np.ones_like(dx)
    norm = np.sqrt(dx * dx + dy * dy + nz * nz)

    nx = ((-dx / norm) * 0.5 + 0.5) * 255.0
    ny = ((-dy / norm) * 0.5 + 0.5) * 255.0
    nzz = ((nz / norm) * 0.5 + 0.5) * 255.0
    return np.stack([nx, ny, nzz], axis=-1).clip(0, 255).astype(np.uint8)


def _compute_sdf_grid(alpha: np.ndarray, sdf_w: int = 160, sdf_h: int = 192) -> Tuple[np.ndarray, float]:
    small = cv2.resize(alpha, (sdf_w, sdf_h), interpolation=cv2.INTER_AREA)
    binary = (small > 72).astype(np.uint8)
    # 1px clean smooth border
    binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))

    dist_in = cv2.distanceTransform(binary, cv2.DIST_L2, 5)
    dist_out = cv2.distanceTransform((1 - binary).astype(np.uint8), cv2.DIST_L2, 5)

    sdf = np.where(binary > 0, np.maximum(0.0, dist_in - 0.5), -(dist_out - 0.5)).astype(np.float32)
    sdf = cv2.GaussianBlur(sdf, (5, 5), 1.1)
    # Enforce negative outer border so contour always closes tightly
    sdf[0, :] = -4.0
    sdf[-1, :] = -4.0
    sdf[:, 0] = -4.0
    sdf[:, -1] = -4.0

    max_dist = max(6.0, float(np.max(sdf)) * 0.9)
    return sdf, max_dist


def prepare_garment_textures(
    front_bytes: bytes,
    back_bytes: Optional[bytes],
    out_dir: str,
    primary_hex: str = "#141312",
) -> dict:
    """
    Extracts silhouettes, aligns back to mirrored front, computes smoothed SDF volume field,
    and writes `front.png`, `back.png`, `normal.png`, and `geometry.json`.
    """
    front_rgba = _extract_foreground_rgba(front_bytes, max_dim=1024)
    # Clean semi-transparent halo RGB on front before any alignment
    front_clean_rgb = _bleed_rgb_clean(front_rgba, radius=24)
    front_rgba_clean = np.dstack([front_clean_rgb, front_rgba[:, :, 3]])

    if back_bytes:
        raw_back = _extract_foreground_rgba(back_bytes, max_dim=1024)
        back_clean_rgb = _bleed_rgb_clean(raw_back, radius=24)
        raw_back_clean = np.dstack([back_clean_rgb, raw_back[:, :, 3]])
        aligned_back = _align_back_rgba_to_front(front_rgba_clean, raw_back_clean)
        back_rgb = _bleed_rgb_clean(aligned_back, radius=28)
    else:
        back_rgba = _synthesize_back_rgba(front_rgba_clean)
        back_rgb = _bleed_rgb_clean(back_rgba, radius=24)

    front_rgb = front_clean_rgb
    normal_rgb = _build_subtle_fabric_normal(front_rgb, out_size=512)

    sdf_w, sdf_h = 160, 192
    sdf, max_dist = _compute_sdf_grid(front_rgba[:, :, 3], sdf_w=sdf_w, sdf_h=sdf_h)
    _, _, torso_l, torso_r, _, _ = _measure_silhouette_profile(front_rgba[:, :, 3])

    fh, fw = front_rgb.shape[:2]
    aspect = fw / float(max(1, fh))

    front_path = os.path.join(out_dir, "front.png")
    back_path = os.path.join(out_dir, "back.png")
    normal_path = os.path.join(out_dir, "normal.png")
    sdf_path = os.path.join(out_dir, "sdf_grid.npy")
    meta_path = os.path.join(out_dir, "geometry.json")

    Image.fromarray(front_rgb, mode="RGB").save(front_path, optimize=True)
    Image.fromarray(back_rgb, mode="RGB").save(back_path, optimize=True)
    Image.fromarray(normal_rgb, mode="RGB").save(normal_path, optimize=True)
    np.save(sdf_path, sdf)

    meta = {
        "aspect": aspect,
        "sdf_w": sdf_w,
        "sdf_h": sdf_h,
        "max_dist": max_dist,
        "torso_left_u": torso_l,
        "torso_right_u": torso_r,
        "front_path": front_path,
        "back_path": back_path,
        "normal_path": normal_path,
        "sdf_path": sdf_path,
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f)

    return meta
