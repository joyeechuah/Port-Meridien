"""Registry of deterministic Port Meridien Blender vehicle specifications."""

from vehicles import sports_coupe, luxury_sedan, suv, supercar, police_cruiser, delivery_van, street_cars

VEHICLES = {
    "sports-coupe": {
        "out": "assets/models/vehicles/sports-coupe-2.glb",
        "stats": "tools/blender/vehicles/sports-coupe-2.stats.json",
        "builder": sports_coupe.build,
        "preview_paint": 0x1D4F8A,
        "shape": "gt",
    },
    "luxury-sedan": {
        "out": "assets/models/vehicles/luxury-sedan-2.glb",
        "stats": "tools/blender/vehicles/luxury-sedan-2.stats.json",
        "builder": luxury_sedan.build,
        "preview_paint": 0x3D4956,
        "shape": "sedan",
    },
    "suv": {
        "out": "assets/models/vehicles/suv-2.glb",
        "stats": "tools/blender/vehicles/suv-2.stats.json",
        "builder": suv.build,
        "preview_paint": 0x2F5241,
        "shape": "suv",
    },
    "supercar": {
        "out": "assets/models/vehicles/supercar-2.glb",
        "stats": "tools/blender/vehicles/supercar-2.stats.json",
        "builder": supercar.build,
        "preview_paint": 0xD94E14,
        "shape": "super",
    },
    "police-cruiser": {
        "out": "assets/models/vehicles/police-cruiser-2.glb",
        "stats": "tools/blender/vehicles/police-cruiser-2.stats.json",
        "builder": police_cruiser.build,
        "preview_paint": 0xF1F2F4,
        "shape": "police",
    },
    "delivery-van": {
        "out": "assets/models/vehicles/delivery-van-2.glb",
        "stats": "tools/blender/vehicles/delivery-van-2.stats.json",
        "builder": delivery_van.build,
        "preview_paint": 0xECECE8,
        "shape": "van",
    },
    "hatchback": {
        "out": "assets/models/vehicles/hatchback-1.glb",
        "stats": "tools/blender/vehicles/hatchback-1.stats.json",
        "builder": street_cars.build_hatch,
        "preview_paint": 0x2F6DB5,
        "shape": "hatch",
    },
    "muscle-coupe": {
        "out": "assets/models/vehicles/muscle-coupe-1.glb",
        "stats": "tools/blender/vehicles/muscle-coupe-1.stats.json",
        "builder": street_cars.build_muscle,
        "preview_paint": 0xC2541B,
        "shape": "muscle",
    },
    "roadster": {
        "out": "assets/models/vehicles/roadster-1.glb",
        "stats": "tools/blender/vehicles/roadster-1.stats.json",
        "builder": street_cars.build_roadster,
        "preview_paint": 0xB3202C,
        "shape": "roadster",
    },
}
