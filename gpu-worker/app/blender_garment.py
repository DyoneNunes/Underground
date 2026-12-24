"""
Headless Blender 4.x script to build a clean, watertight, silhouette-fitted volumetric 3D garment
in native Blender Z-up coordinates (which glTF export_yup=True maps to +Y UP and +Z FRONT),
with smooth Marching-Triangles SDF contours, rounded C-profile side seams, and balanced PBR materials.
"""
import argparse
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser()
    parser.add_argument("--meta", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_garment_material(name: str, image_path: str, normal_path: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0

    tex_coord = nodes.new("ShaderNodeTexCoord")

    img_color = bpy.data.images.load(os.path.abspath(image_path))
    img_color.colorspace_settings.name = "sRGB"
    tex_color = nodes.new("ShaderNodeTexImage")
    tex_color.image = img_color
    tex_color.extension = "EXTEND"
    links.new(tex_coord.outputs["UV"], tex_color.inputs["Vector"])
    links.new(tex_color.outputs["Color"], bsdf.inputs["Base Color"])

    img_norm = bpy.data.images.load(os.path.abspath(normal_path))
    img_norm.colorspace_settings.name = "Non-Color"
    tex_norm = nodes.new("ShaderNodeTexImage")
    tex_norm.image = img_norm
    norm_map = nodes.new("ShaderNodeNormalMap")
    norm_map.inputs["Strength"].default_value = 0.25
    links.new(tex_coord.outputs["UV"], tex_norm.inputs["Vector"])
    links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
    links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def compute_depth(u: float, v_up: float, sdf_norm: float, torso_l: float, torso_r: float, is_front: bool) -> float:
    in_torso = torso_l <= u <= torso_r
    rim_half = 0.018 if in_torso else 0.013
    d = max(0.0, min(1.0, sdf_norm))
    dome = math.pow(d, 0.54)

    torso_span = max(0.2, torso_r - torso_l)
    rel_x = (u - (torso_l + torso_r) * 0.5) / (torso_span * 0.5)
    arch = math.sqrt(max(0.18, 1.0 - min(0.92, rel_x * rel_x * 0.5))) if in_torso else 0.65

    chest_depth = (0.19 if is_front else 0.175) * (0.86 + 0.22 * math.exp(-(((v_up - 0.68) / 0.26) ** 2)))
    max_d = chest_depth * arch if in_torso else 0.105

    hem_w = max(0.0, 1.0 - v_up * 1.4)
    drape = math.sin(u * math.pi * 5.0) * 0.012 * hem_w * min(1.0, d * 2.0)

    return max(rim_half, rim_half + dome * max_d + drape)


def build_volumetric_mesh(meta: dict, mat_front: bpy.types.Material, mat_back: bpy.types.Material):
    sdf = np.load(meta["sdf_path"])
    sdf_h, sdf_w = int(meta["sdf_h"]), int(meta["sdf_w"])
    max_dist = float(meta["max_dist"])
    aspect = float(meta["aspect"])
    torso_l = float(meta["torso_left_u"])
    torso_r = float(meta["torso_right_u"])

    height3d = 1.90
    width3d = min(2.15, height3d * aspect)
    height3d = width3d / max(0.42, aspect)

    seg_x, seg_z = 92, 108
    cols, rows = seg_x + 1, seg_z + 1

    def sample_sdf(u: float, v_up: float) -> float:
        gx = max(0.0, min(sdf_w - 1.001, u * (sdf_w - 1)))
        gy = max(0.0, min(sdf_h - 1.001, (1.0 - v_up) * (sdf_h - 1)))
        x0, y0 = int(gx), int(gy)
        x1, y1 = min(sdf_w - 1, x0 + 1), min(sdf_h - 1, y0 + 1)
        fx, fy = gx - x0, gy - y0
        return float(
            sdf[y0, x0] * (1.0 - fx) * (1.0 - fy)
            + sdf[y0, x1] * fx * (1.0 - fy)
            + sdf[y1, x0] * (1.0 - fx) * fy
            + sdf[y1, x1] * fx * fy
        )

    grid_sdf = np.zeros((rows, cols), dtype=np.float32)
    for r in range(rows):
        v_up = r / float(seg_z)
        for c in range(cols):
            u = c / float(seg_x)
            grid_sdf[r, c] = sample_sdf(u, v_up)

    grid_vert_id = {}
    edge_vert_cache = {}
    verts_2d = []  # list of (u, v_up, sdf_norm)

    def get_grid_v(c: int, r: int) -> int:
        key = (c, r)
        if key in grid_vert_id:
            return grid_vert_id[key]
        idx = len(verts_2d)
        verts_2d.append((c / float(seg_x), r / float(seg_z), max(0.0, float(grid_sdf[r, c]) / max_dist)))
        grid_vert_id[key] = idx
        return idx

    def get_cross_v(c0: int, r0: int, c1: int, r1: int) -> int:
        a = r0 * cols + c0
        b = r1 * cols + c1
        key = (a, b) if a < b else (b, a)
        if key in edge_vert_cache:
            return edge_vert_cache[key]
        sa = float(grid_sdf[r0, c0])
        sb = float(grid_sdf[r1, c1])
        denom = sa - sb
        t = max(0.0, min(1.0, sa / denom)) if abs(denom) > 1e-6 else 0.5
        u = (c0 + (c1 - c0) * t) / float(seg_x)
        v_up = (r0 + (r1 - r0) * t) / float(seg_z)
        idx = len(verts_2d)
        verts_2d.append((u, v_up, 0.0))
        edge_vert_cache[key] = idx
        return idx

    tris = []
    boundary_segs = []

    def clip_tri(p0, p1, p2):
        pts = [p0, p1, p2]
        inside = [grid_sdf[p[1], p[0]] >= 0.0 for p in pts]
        cnt = sum(1 for f in inside if f)
        if cnt == 0:
            return
        if cnt == 3:
            tris.append((get_grid_v(*p0), get_grid_v(*p1), get_grid_v(*p2)))
            return
        if cnt == 2:
            neg = inside.index(False)
            pn = pts[neg]
            pa = pts[(neg + 1) % 3]
            pb = pts[(neg + 2) % 3]
            va = get_grid_v(*pa)
            vb = get_grid_v(*pb)
            ena = get_cross_v(pn[0], pn[1], pa[0], pa[1])
            ebn = get_cross_v(pb[0], pb[1], pn[0], pn[1])
            tris.append((va, vb, ebn))
            tris.append((va, ebn, ena))
            boundary_segs.append((ebn, ena))
            return
        pos = inside.index(True)
        pp = pts[pos]
        pa = pts[(pos + 1) % 3]
        pb = pts[(pos + 2) % 3]
        vp = get_grid_v(*pp)
        epa = get_cross_v(pp[0], pp[1], pa[0], pa[1])
        ebp = get_cross_v(pb[0], pb[1], pp[0], pp[1])
        tris.append((vp, epa, ebp))
        boundary_segs.append((epa, ebp))

    for r in range(seg_z):
        for c in range(seg_x):
            if (c + r) % 2 == 0:
                clip_tri((c, r), (c + 1, r), (c + 1, r + 1))
                clip_tri((c, r), (c + 1, r + 1), (c, r + 1))
            else:
                clip_tri((c, r), (c + 1, r), (c, r + 1))
                clip_tri((c + 1, r), (c + 1, r + 1), (c, r + 1))

    # Outward 2D contour normals in Blender (X, Z) plane
    seam_sum = {}
    for b0, b1 in boundary_segs:
        u0, v0, _ = verts_2d[b0]
        u1, v1, _ = verts_2d[b1]
        dx = (u1 - u0) * width3d
        dz = (v1 - v0) * height3d
        length = math.hypot(dx, dz)
        if length < 1e-6:
            continue
        nx, nz = dz / length, -dx / length
        for bi in (b0, b1):
            prev = seam_sum.get(bi, [0.0, 0.0])
            prev[0] += nx
            prev[1] += nz
            seam_sum[bi] = prev

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    front_bverts = []
    back_bverts = []

    for u, v_up, sdf_n in verts_2d:
        bx = (u - 0.5) * width3d
        bz = (v_up - 0.5) * height3d
        df = compute_depth(u, v_up, sdf_n, torso_l, torso_r, True)
        db = compute_depth(u, v_up, sdf_n, torso_l, torso_r, False)
        # Blender Z-up -> glTF +Z is -by (front), glTF -Z is +by (back)
        front_bverts.append(bm.verts.new((bx, -df, bz)))
        back_bverts.append(bm.verts.new((bx, +db, bz)))

    # Mid-seam equator ring shared cleanly between Front bevel (mat 0) and Back bevel (mat 1)
    bevel_out = 0.015
    mid_bverts = {}
    for bi, (sx, sz) in seam_sum.items():
        length = math.hypot(sx, sz) or 1.0
        nx, nz = sx / length, sz / length
        u, v_up, _ = verts_2d[bi]
        bx = (u - 0.5) * width3d + nx * bevel_out
        bz = (v_up - 0.5) * height3d + nz * bevel_out
        mid_bverts[bi] = bm.verts.new((bx, 0.0, bz))

    def set_tri_uvs(face, v_indices, is_front: bool):
        for loop, vi in zip(face.loops, v_indices):
            u, v_up, _ = verts_2d[vi]
            loop[uv_layer].uv = (u, v_up) if is_front else (1.0 - u, v_up)

    # Front faces (-Y normal in Blender -> +Z in glTF)
    for i0, i1, i2 in tris:
        try:
            f = bm.faces.new((front_bverts[i0], front_bverts[i1], front_bverts[i2]))
            f.smooth = True
            f.material_index = 0
            set_tri_uvs(f, (i0, i1, i2), True)
        except ValueError:
            pass

    # Back faces (+Y normal in Blender -> -Z in glTF)
    for i0, i1, i2 in tris:
        try:
            f = bm.faces.new((back_bverts[i0], back_bverts[i2], back_bverts[i1]))
            f.smooth = True
            f.material_index = 1
            set_tri_uvs(f, (i0, i2, i1), False)
        except ValueError:
            pass

    # Rounded bevel side seam connecting Front -> Mid -> Back
    for b0, b1 in boundary_segs:
        m0 = mid_bverts.get(b0)
        m1 = mid_bverts.get(b1)
        if m0 is None or m1 is None:
            continue
        try:
            ff = bm.faces.new((front_bverts[b0], m0, m1, front_bverts[b1]))
            ff.smooth = True
            ff.material_index = 0
            set_tri_uvs(ff, (b0, b0, b1, b1), True)
        except ValueError:
            pass
        try:
            fb = bm.faces.new((back_bverts[b0], back_bverts[b1], m1, m0))
            fb.smooth = True
            fb.material_index = 1
            set_tri_uvs(fb, (b0, b1, b1, b0), False)
        except ValueError:
            pass

    bm.normal_update()
    mesh = bpy.data.meshes.new("GarmentMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Garment", mesh)
    obj.data.materials.append(mat_front)
    obj.data.materials.append(mat_back)
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    args = parse_args()
    clear_scene()

    with open(args.meta, "r", encoding="utf-8") as f:
        meta = json.load(f)

    mat_front = create_garment_material("GarmentFront", meta["front_path"], meta["normal_path"])
    mat_back = create_garment_material("GarmentBack", meta["back_path"], meta["normal_path"])

    build_volumetric_mesh(meta, mat_front, mat_back)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=os.path.abspath(args.output),
        export_format="GLB",
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_image_format="AUTO",
        export_materials="EXPORT",
    )


if __name__ == "__main__":
    main()
