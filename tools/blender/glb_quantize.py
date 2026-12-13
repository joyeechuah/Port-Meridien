"""Store model attributes in smaller formats, deterministically.

Garments keep float positions. Normals become normalised bytes (KHR_mesh_quantization), and vertex colours and skin
weights become normalised unsigned bytes (core glTF). Skin patches (Skin_*) keep the foundation skin's exact formats,
because the runtime appends them to the body skin's buffers. tools/character-preview/wardrobe.js turns the smaller
formats back into floats when a pack loads, so three.js r128 code that reads attributes on the CPU (boneTransform, the
shirt tint) sees the same kind of values as before.
"""
import json
import struct

EXTENSION = "KHR_mesh_quantization"
FLOAT, BYTE, UBYTE = 5126, 5120, 5121
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
CODE = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
ARRAY_BUFFER = 34962


def read_glb(data):
    if data[:4] != b"glTF" or struct.unpack_from("<I", data, 8)[0] != len(data):
        raise ValueError("Not a GLB")
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + json_len].decode("utf-8"))
    bin_len = struct.unpack_from("<I", data, 20 + json_len)[0]
    blob = data[28 + json_len:28 + json_len + bin_len]
    return doc, blob


def write_glb(doc, blob):
    text = json.dumps(doc, separators=(",", ":"), sort_keys=False).encode("utf-8")
    text += b" " * (-len(text) % 4)
    blob += b"\0" * (-len(blob) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    return (struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(text), b"JSON") + text
            + struct.pack("<I4s", len(blob), b"BIN\0") + blob)


def values(doc, blob, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    width, size = WIDTH[a["type"]], SIZE[a["componentType"]]
    stride = view.get("byteStride") or width * size
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    fmt = "<" + CODE[a["componentType"]] * width
    return [struct.unpack_from(fmt, blob, start + i * stride) for i in range(a["count"])]


def unit_byte(v):
    return max(-127, min(127, round(v * 127)))


def ubyte(v):
    return max(0, min(255, round(v * 255)))


def weight_bytes(w):
    """Bytes that sum to exactly 255, so the weights stay normalised (largest remainder, ties to the lower slot)."""
    total = sum(w)
    scaled = [x / total * 255 if total > 0 else 0 for x in w]
    out = [int(x) for x in scaled]
    order = sorted(range(4), key=lambda i: (-(scaled[i] - out[i]), i))
    for i in order[:255 - sum(out)]:
        out[i] += 1
    return out


ENCODE = {
    "NORMAL": (BYTE, lambda t: [unit_byte(x) for x in t]),
    "COLOR_0": (UBYTE, lambda t: [ubyte(x) for x in t]),
    "WEIGHTS_0": (UBYTE, weight_bytes),
}


def shortest(x):
    """The shortest decimal that reads back as the same float32, so the JSON carries no float64 noise."""
    target = struct.pack("<f", x)
    for digits in range(1, 10):
        y = float(f"{x:.{digits}g}")
        if struct.pack("<f", y) == target:
            return y
    return x


def tidy_numbers(doc):
    for a in doc["accessors"]:
        for key in ("min", "max"):
            if key in a and a["componentType"] == FLOAT:
                a[key] = [shortest(v) for v in a[key]]
    for node in doc["nodes"]:
        for key in ("translation", "rotation", "scale"):
            if key in node:
                node[key] = [shortest(v) for v in node[key]]
    for m in doc["materials"]:
        pbr = m.get("pbrMetallicRoughness", {})
        for key in ("metallicFactor", "roughnessFactor"):
            if key in pbr:
                pbr[key] = shortest(pbr[key])


def quantize(data):
    """Re-encode the planned garment attributes, then pack the accessors into one buffer view per kind of data
    instead of one view each: vertex attributes by element size (the view's stride), indices, bind matrices."""
    doc, blob = read_glb(data)
    plan = {}
    for mesh in doc["meshes"]:
        if mesh["name"].startswith("Skin_"):
            continue
        for prim in mesh["primitives"]:
            for name, index in prim["attributes"].items():
                if name in ENCODE:
                    plan[index] = name
    # A weight that becomes a zero byte keeps no joint: its joint index is set to 0, as the glTF validator expects.
    joints = {}
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            at = prim["attributes"]
            if at.get("WEIGHTS_0") in plan and "JOINTS_0" in at:
                weights = [weight_bytes(t) for t in values(doc, blob, at["WEIGHTS_0"])]
                joints[at["JOINTS_0"]] = [tuple(j if w else 0 for j, w in zip(js, ws))
                                          for js, ws in zip(values(doc, blob, at["JOINTS_0"]), weights)]
    # Blender intersperses embedded vehicle palette images with the geometry.
    # Copy these views verbatim and remap their indices after packing the accessors.
    images = [im for im in doc.get("images", []) if "bufferView" in im]
    refs = [v["bufferView"] for v in doc["accessors"] + images]
    if sorted(refs) != list(range(len(doc["bufferViews"]))) or any(a.get("byteOffset") for a in doc["accessors"]):
        raise ValueError("Expected one buffer view per accessor or embedded image")
    groups = {}
    for index, a in enumerate(doc["accessors"]):
        old = doc["bufferViews"][a["bufferView"]]
        if index in plan:
            if a["componentType"] != FLOAT:
                raise ValueError(f"{plan[index]} accessor {index} is not float")
            ctype, encode = ENCODE[plan[index]]
            width = WIDTH[a["type"]]
            stride = (width + 3) // 4 * 4
            chunk = bytearray()
            for t in values(doc, blob, index):
                chunk += struct.pack("<" + CODE[ctype] * width, *encode(t)) + b"\0" * (stride - width)
            a["componentType"], a["normalized"] = ctype, True
            a.pop("min", None), a.pop("max", None)
            key = (ARRAY_BUFFER, stride)
        else:
            if old.get("byteStride"):
                raise ValueError(f"Accessor {index} is already interleaved")
            start = old.get("byteOffset", 0)
            chunk = blob[start:start + old["byteLength"]]
            if index in joints:
                fmt = "<" + CODE[a["componentType"]] * WIDTH[a["type"]]
                chunk = b"".join(struct.pack(fmt, *t) for t in joints[index])
                if len(chunk) != old["byteLength"]:
                    raise ValueError(f"Joints accessor {index} is padded")
            # Vertex attributes that share a view need its stride: one view per element size.
            target = old.get("target")
            key = (target, WIDTH[a["type"]] * SIZE[a["componentType"]] if target == ARRAY_BUFFER else None)
        group = groups.setdefault(key, bytearray())
        group += b"\0" * (-len(group) % 4)
        a["bufferView"], a["byteOffset"] = key, len(group)
        group += chunk
    out, views, place = bytearray(), [], {}
    for (target, stride), chunk in groups.items():
        out += b"\0" * (-len(out) % 4)
        view = {"buffer": 0, "byteOffset": len(out), "byteLength": len(chunk)}
        if stride:
            view["byteStride"] = stride
        if target:
            view["target"] = target
        place[(target, stride)] = len(views)
        views.append(view)
        out += chunk
    for a in doc["accessors"]:
        a["bufferView"] = place[a["bufferView"]]
        if not a["byteOffset"]:
            a.pop("byteOffset")
    for image in images:
        old = doc["bufferViews"][image["bufferView"]]
        start = old.get("byteOffset", 0)
        out += b"\0" * (-len(out) % 4)
        image["bufferView"] = len(views)
        views.append(dict(old, byteOffset=len(out)))
        out += blob[start:start + old["byteLength"]]
    doc["bufferViews"] = views
    doc["buffers"] = [{"byteLength": len(out)}]
    tidy_numbers(doc)
    if plan:
        doc["extensionsUsed"] = [EXTENSION]
        doc["extensionsRequired"] = [EXTENSION]
    return write_glb(doc, bytes(out))
