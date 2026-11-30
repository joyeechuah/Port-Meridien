"""Registry of deterministic Port Meridien Blender vehicle specifications."""

from vehicles import sports_coupe, luxury_sedan

VEHICLES = {
    "sports-coupe": {
        "out": "assets/models/vehicles/sports-coupe-1.glb",
        "stats": "tools/blender/vehicles/sports-coupe-1.stats.json",
        "builder": sports_coupe.build,
        "preview_paint": 0x1D4F8A,
        "shape": "gt",
    },
    "luxury-sedan": {
        "out": "assets/models/vehicles/luxury-sedan-1.glb",
        "stats": "tools/blender/vehicles/luxury-sedan-1.stats.json",
        "builder": luxury_sedan.build,
        "preview_paint": 0x3D4956,
        "shape": "sedan",
    },
}
