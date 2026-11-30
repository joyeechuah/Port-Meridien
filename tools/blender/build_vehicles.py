"""CLI driver for Port Meridien's deterministic Blender vehicle asset pipeline.

Examples (from repository root):
  blender --background --factory-startup --python tools/blender/build_vehicles.py -- --all
  blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle sports-coupe --renders tmp/renders
  blender --background --factory-startup --python tools/blender/build_vehicles.py -- --all --verify-deterministic
"""

import argparse
import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from vehicle_kit import export_vehicle_glb, render_studio_views
from vehicles import VEHICLES


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser(description="Build deterministic Port Meridien vehicle GLBs")
    p.add_argument("--vehicle", action="append", choices=sorted(VEHICLES.keys()), help="Specific vehicle(s) to build")
    p.add_argument("--all", action="store_true", help="Build all registered vehicles")
    p.add_argument("--renders", default="", help="Optional output directory for EEVEE 4-angle studio renders")
    p.add_argument("--verify-deterministic", action="store_true", help="Build twice and assert identical SHA-256 bytes")
    return p.parse_args(argv)


def build_one(key, render_dir="", verify_det=False):
    cfg = VEHICLES[key]
    objs, meta = cfg["builder"]()
    stats = export_vehicle_glb(objs, cfg["out"], cfg["stats"], meta=meta)

    if verify_det:
        sha1 = stats["sha256"]
        objs2, meta2 = cfg["builder"]()
        stats2 = export_vehicle_glb(objs2, cfg["out"], cfg["stats"], meta=meta2)
        if stats2["sha256"] != sha1:
            raise RuntimeError(f"Non-deterministic build for {key}: {sha1} != {stats2['sha256']}")
        objs, meta, stats = objs2, meta2, stats2

    if stats["bytes"] > stats["budgets"]["max_bytes"]:
        raise RuntimeError(f"{key} exceeds byte budget: {stats['bytes']} > {stats['budgets']['max_bytes']}")
    if stats["triangles"] > stats["budgets"]["max_triangles"]:
        raise RuntimeError(f"{key} exceeds triangle budget: {stats['triangles']} > {stats['budgets']['max_triangles']}")
    if stats["meshes"] > stats["budgets"]["max_meshes"]:
        raise RuntimeError(f"{key} exceeds mesh budget: {stats['meshes']} > {stats['budgets']['max_meshes']}")

    if render_dir:
        render_studio_views(
            objs,
            render_dir,
            key,
            paint_hex=cfg["preview_paint"],
            wb=meta["wheelbase_half"],
            wr=meta["wheel_radius"],
            tr=meta["track_half"],
        )

    return stats


def main():
    args = parse_args()
    targets = sorted(VEHICLES.keys()) if args.all or not args.vehicle else args.vehicle
    summary = {}
    for key in targets:
        summary[key] = build_one(key, render_dir=args.renders, verify_det=args.verify_deterministic)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
