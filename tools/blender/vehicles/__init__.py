"""Registry of deterministic Port Meridien Blender vehicle specifications."""

from vehicles import sports_coupe, luxury_sedan, suv, supercar, police_cruiser, delivery_van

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
    "suv": {
        "out": "assets/models/vehicles/suv-1.glb",
        "stats": "tools/blender/vehicles/suv-1.stats.json",
        "builder": suv.build,
        "preview_paint": 0x2F5241,
        "shape": "suv",
    },
    "supercar": {
        "out": "assets/models/vehicles/supercar-1.glb",
        "stats": "tools/blender/vehicles/supercar-1.stats.json",
        "builder": supercar.build,
        "preview_paint": 0xD94E14,
        "shape": "super",
    },
    "police-cruiser": {
        "out": "assets/models/vehicles/police-cruiser-1.glb",
        "stats": "tools/blender/vehicles/police-cruiser-1.stats.json",
        "builder": police_cruiser.build,
        "preview_paint": 0xF1F2F4,
        "shape": "police",
    },
    "delivery-van": {
        "out": "assets/models/vehicles/delivery-van-1.glb",
        "stats": "tools/blender/vehicles/delivery-van-1.stats.json",
        "builder": delivery_van.build,
        "preview_paint": 0xECECE8,
        "shape": "van",
    },
}
