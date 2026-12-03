"""Store a wardrobe pack's garment attributes in smaller formats, deterministically.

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


def quantize(data):
    doc, blob = read_glb(data)
    plan = {}
    for mesh in doc["meshes"]:
        if mesh["name"].startswith("Skin_"):
            continue
        for prim in mesh["primitives"]:
            for name, index in prim["attributes"].items():
                if name in ENCODE:
                    plan[index] = name
    if len({a["bufferView"] for a in doc["accessors"]}) != len(doc["accessors"]) or             len(doc["accessors"]) != len(doc["bufferViews"]) or any(a.get("byteOffset") for a in doc["accessors"]):
        raise ValueError("Expected one buffer view per accessor")
    out, views = bytearray(), []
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
            view = {"buffer": 0, "byteLength": len(chunk), "target": ARRAY_BUFFER}
            if stride != width:
                view["byteStride"] = stride
        else:
            start = old.get("byteOffset", 0)
            chunk = blob[start:start + old["byteLength"]]
            view = {k: v for k, v in old.items() if k != "byteOffset"}
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"] = len(out)
        out += chunk
        a["bufferView"] = len(views)
        a.pop("byteOffset", None)
        views.append({"buffer": 0, "byteOffset": view.pop("byteOffset"), **view})
    doc["bufferViews"] = views
    doc["buffers"] = [{"byteLength": len(out)}]
    if plan:
        doc["extensionsUsed"] = [EXTENSION]
        doc["extensionsRequired"] = [EXTENSION]
    return write_glb(doc, bytes(out))
