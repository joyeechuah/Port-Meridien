// The harbour boat's model file (?models=glb, tests/models.spec.js) and what is published with it. Node only: no browser.
// Its budget: about 5,000 triangles, two meshes (one opaque material, one glass) so the boat and its wake are three
// draw calls, a plain GLB under 200 KB that three.js r128's loader reads with no decoder (the page's security policy
// allows no blob: workers or WebAssembly, so no Draco or meshopt), and its numbers recorded where people look for them.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { ROOT } = require("./support/source");
const { SITE, stageSite } = require("./support/stage-site");

const GLB = path.join(ROOT, "assets", "models", "harbour-boat-1.glb");
const STATS = path.join(ROOT, "tools", "blender", "harbour-boat-1.stats.json");
const LOADER = path.join(ROOT, "vendor", "GLTFLoader.js");
const sha = (alg, buf, enc = "hex") => crypto.createHash(alg).update(buf).digest(enc);

// a GLB's JSON chunk
function gltf(buf) {
  expect(buf.toString("ascii", 0, 4)).toBe("glTF");
  expect(buf.readUInt32LE(4)).toBe(2);
  const len = buf.readUInt32LE(12);
  expect(buf.toString("ascii", 16, 20)).toBe("JSON");
  return JSON.parse(buf.toString("utf8", 20, 20 + len));
}

test("the boat model keeps to its budget and needs nothing r128 can't read without a decoder", () => {
  const buf = fs.readFileSync(GLB), j = gltf(buf);
  expect(buf.length).toBeLessThan(200_000);
  const prims = j.meshes.flatMap((m) => m.primitives);
  expect(prims.length).toBe(2);
  const tris = prims.reduce((a, p) => a + j.accessors[p.indices].count / 3, 0);
  expect(tris).toBeLessThanOrEqual(5000);
  expect(j.meshes.map((m) => m.name).sort()).toEqual(["Boat", "Windscreen"]);
  expect(j.extensionsRequired || []).toEqual([]);
  for (const e of j.extensionsUsed || []) expect(e).not.toMatch(/draco|meshopt|webp|basisu|ktx/i);
  for (const im of j.images || []) expect(im.mimeType).toBe("image/png");
  expect((j.animations || []).length).toBe(0);
});

test("the hull's sides reach into the water all along the boat, so it never looks as if it hovers", () => {
  const buf = fs.readFileSync(GLB), j = gltf(buf), bin = 28 + buf.readUInt32LE(12);
  const acc = j.accessors[j.meshes.find((m) => m.name === "Boat").primitives[0].attributes.POSITION], view = j.bufferViews[acc.bufferView];
  const at = bin + (view.byteOffset || 0) + (acc.byteOffset || 0), step = view.byteStride || 12;
  // the lowest point of the hull's sides (wider than 0.8 m from the middle) in each half metre, from the stern to
  // where the bow starts to rise out of the water
  const lowest = {};
  for (let i = 0; i < acc.count; i++) {
    const [x, y, z] = [0, 4, 8].map((k) => buf.readFloatLE(at + i * step + k));
    if (Math.abs(x) < 0.8 || z < -3 || z >= 1) continue;
    const slice = Math.floor(z * 2) / 2;
    lowest[slice] = Math.min(lowest[slice] ?? Infinity, y);
  }
  expect(Object.keys(lowest).length).toBe(8);
  // moored, the boat bobs up until the sea (at 0) is 0.19 m below its origin (people.js boatPlace: 0.12 + 0.07).
  // Even then the sides are at least 6 cm under: the first model's ended 1 cm under, and it looked as if it hovered
  for (const [z, y] of Object.entries(lowest)) expect(y, `the side's lowest point near z ${z}`).toBeLessThan(-0.25);
});

test("the model's numbers are recorded with it and in the asset inventory", () => {
  const buf = fs.readFileSync(GLB), j = gltf(buf), st = JSON.parse(fs.readFileSync(STATS, "utf8"));
  const tris = j.meshes.flatMap((m) => m.primitives).reduce((a, p) => a + j.accessors[p.indices].count / 3, 0);
  expect(st.sha256).toBe(sha("sha256", buf));
  expect(st.bytes).toBe(buf.length);
  expect(st.triangles_total).toBe(tris);
  expect(st.blender).toMatch(/^\d+\.\d+/);
  const inv = fs.readFileSync(path.join(ROOT, "docs", "ASSET_INVENTORY.md"), "utf8");
  expect(inv).toContain(st.sha256);
  expect(inv).toContain("tools/blender/harbour_boat.py");
  // every number in the inventory's row, and the counts the generator writes without measuring them
  const row = inv.split("\n").find((l) => l.startsWith("| `assets/models/harbour-boat-1.glb` |"));
  for (const cell of [st.blender, buf.length.toLocaleString("en-US") + " bytes", tris.toLocaleString("en-US") + " (hull"]) expect(row).toContain("| " + cell);
  const prims = j.meshes.flatMap((m) => m.primitives).length;
  expect([st.mesh_nodes, st.draw_calls_with_wake]).toEqual([prims, prims + 1]);
});

test("the loader is three.js r128's own, unchanged, and the page checks it against its hash", () => {
  const ours = fs.readFileSync(LOADER), npm = fs.readFileSync(path.join(ROOT, "node_modules", "three", "examples", "js", "loaders", "GLTFLoader.js"));
  expect(JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", "three", "package.json"), "utf8")).version).toBe("0.128.0");
  expect(sha("sha256", ours)).toBe(sha("sha256", npm));
  const core = fs.readFileSync(path.join(ROOT, "js", "core.js"), "utf8");
  expect(core).toContain("sha512-" + sha("sha512", ours, "base64"));
  // the licence that covers it (three.js examples are under the same MIT licence) is published beside it
  expect(fs.readFileSync(path.join(ROOT, "vendor", "three.LICENSE"), "utf8")).toMatch(/MIT License/);
});

test("the published site carries the model, its loader and the licence, byte for byte, and not the Blender tools", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "pm-models-"));
  stageSite(ROOT, out);
  expect(SITE).toContain("assets");
  for (const rel of ["assets/models/harbour-boat-1.glb", "vendor/GLTFLoader.js", "vendor/three.LICENSE"])
    expect(sha("sha256", fs.readFileSync(path.join(out, rel))), rel).toBe(sha("sha256", fs.readFileSync(path.join(ROOT, rel))));
  expect(fs.readdirSync(path.join(out, "tools"))).toEqual(["character-preview"]);
});
