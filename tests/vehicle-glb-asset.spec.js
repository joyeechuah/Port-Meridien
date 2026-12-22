// Asset & integrity verification for all Blender vehicle pipeline GLB prototypes.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");

const VEHICLES = [
  {
    name: "sports-coupe-2",
    glb: path.join(ROOT, "assets", "models", "vehicles", "sports-coupe-2.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "sports-coupe-2.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "luxury-sedan-2",
    glb: path.join(ROOT, "assets", "models", "vehicles", "luxury-sedan-2.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "luxury-sedan-2.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "suv-2",
    glb: path.join(ROOT, "assets", "models", "vehicles", "suv-2.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "suv-2.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "supercar-2",
    glb: path.join(ROOT, "assets", "models", "vehicles", "supercar-2.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "supercar-2.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "police-cruiser-2",
    glb: path.join(ROOT, "assets", "models", "vehicles", "police-cruiser-2.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "police-cruiser-2.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "delivery-van-2",
    glb: path.join(ROOT, "assets", "models", "vehicles", "delivery-van-2.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "delivery-van-2.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "hatchback-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "hatchback-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "hatchback-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "muscle-coupe-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "muscle-coupe-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "muscle-coupe-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
  {
    name: "roadster-1",
    glb: path.join(ROOT, "assets", "models", "vehicles", "roadster-1.glb"),
    stats: path.join(ROOT, "tools", "blender", "vehicles", "roadster-1.stats.json"),
    script: "tools/blender/build_vehicles.py",
  },
];

for (const v of VEHICLES) {
  test(`${v.name}.glb matches stats SHA-256, meets size/tri/mesh budgets, and uses quantised glTF 2.0`, async () => {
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
    // The same byte-normal format as Harbour Square. No external decoder or texture requests.
    expect(gltf.extensionsRequired).toEqual(["KHR_mesh_quantization"]);
    expect(gltf.extensionsUsed).toEqual(["KHR_mesh_quantization"]);
    const { issues } = await require("gltf-validator").validateBytes(new Uint8Array(raw));
    expect([issues.numErrors, issues.numWarnings], JSON.stringify(issues.messages.slice(0, 2))).toEqual([0, 0]);
    expect(gltf.nodes.map(n => n.name).sort()).toEqual(["Body", "Glass", "Trim"]);
    expect(gltf.meshes).toHaveLength(stats.meshes);
    let tris = 0;
    for (const node of gltf.nodes) {
      expect(Object.keys(node).sort()).toEqual(["mesh", "name"]);
      const mesh = gltf.meshes[node.mesh];
      expect(mesh.primitives).toHaveLength(1);
      const p = mesh.primitives[0], a = p.attributes;
      const count = gltf.accessors[p.indices].count / 3;
      expect(count).toBe(stats.triangles_by_mesh[node.name]);
      tris += count;
      expect(gltf.accessors[a.POSITION].componentType).toBe(5126);
      expect(gltf.accessors[a.NORMAL]).toMatchObject({ componentType: 5120, normalized: true });
      if (node.name !== "Glass") {
        expect(gltf.accessors[a.COLOR_0]).toMatchObject({ componentType: 5121, normalized: true });
        expect(gltf.accessors[a.TEXCOORD_0].count).toBe(gltf.accessors[a.POSITION].count);
      }
    }
    expect(tris).toBe(stats.triangles);
    expect(gltf.images).toHaveLength(2);
    for (const image of gltf.images) {
      expect(image.mimeType).toBe("image/png");
      const view = gltf.bufferViews[image.bufferView];
      const start = 28 + jsonLen + (view.byteOffset || 0);
      expect([raw.readUInt32BE(start + 16), raw.readUInt32BE(start + 20)]).toEqual([16, 1]);
    }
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
