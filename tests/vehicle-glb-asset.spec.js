// Asset & integrity verification for all Blender vehicle pipeline GLB prototypes.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");

const VEHICLES = [
  {
    name: "sports-coupe-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "sports-coupe-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "sports-coupe-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "luxury-sedan-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "luxury-sedan-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "luxury-sedan-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "suv-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "suv-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "suv-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "supercar-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "supercar-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "supercar-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "police-cruiser-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "police-cruiser-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "police-cruiser-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "delivery-van-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "delivery-van-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "delivery-van-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
];

for (const v of VEHICLES) {
  test(`${v.name}.glb matches stats SHA-256, meets size/tri/mesh budgets, and uses plain glTF 2.0`, () => {
    const raw = fs.readFileSync(v.glb);
    const stats = JSON.parse(fs.readFileSync(v.stats, "utf8"));
    const sha = crypto.createHash("sha256").update(raw).digest("hex");

    expect(raw.toString("ascii", 0, 4)).toBe("glTF");
    expect(raw.readUInt32LE(4)).toBe(2);
    expect(raw.length).toBe(stats.bytes);
    expect(sha).toBe(stats.sha256);
    expect(stats.bytes).toBeLessThanOrEqual(200000);
    expect(stats.triangles).toBeLessThanOrEqual(5000);
    expect(stats.meshes).toBeLessThanOrEqual(3);

    // Verify JSON chunk declares no Draco/meshopt/WebP extensions blocked by CSP/r128
    const jsonLen = raw.readUInt32LE(12);
    const gltf = JSON.parse(raw.subarray(20, 20 + jsonLen).toString("utf8"));
    expect(gltf.extensionsRequired || []).toEqual([]);
    const used = gltf.extensionsUsed || [];
    expect(used).not.toContain("KHR_draco_mesh_compression");
    expect(used).not.toContain("EXT_meshopt_compression");

    // Verify docs/ASSET_INVENTORY.md records this asset and its SHA-256
    const inv = fs.readFileSync(path.join(ROOT, "docs", "ASSET_INVENTORY.md"), "utf8");
    expect(inv).toContain(stats.sha256);
    expect(inv).toContain(v.script);
  });
}

test("vendored GLTFLoader.js matches pinned SHA-512 SRI hash", () => {
  const loaderRaw = fs.readFileSync(path.join(ROOT, "vendor", "GLTFLoader.js"));
  const sri = "sha512-" + crypto.createHash("sha512").update(loaderRaw).digest("base64");
  expect(sri).toBe("sha512-7ceL/jbmqBN0LhulOMl+WpzZrUN0FJMpU74JPAnD34pXpP8ZcFwG07TAAS7t9UzYzqEJR0rFGVcc4ptwceXslA==");
});
