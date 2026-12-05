const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { test, expect } = require("@playwright/test");

const root = path.join(__dirname, "..");
const load = name => {
  const raw = fs.readFileSync(path.join(root, "assets/models/characters", name + ".glb"));
  expect(raw.toString("ascii", 0, 4)).toBe("glTF");
  expect(raw.readUInt32LE(4)).toBe(2);
  expect(raw.readUInt32LE(8)).toBe(raw.length);
  const end = 20 + raw.readUInt32LE(12);
  expect(raw.toString("ascii", 16, 20)).toBe("JSON");
  expect(raw.toString("ascii", end + 4, end + 7)).toBe("BIN");
  expect(end + 8 + raw.readUInt32LE(end)).toBe(raw.length);
  return { raw, gltf: JSON.parse(raw.toString("utf8", 20, end)), bin: raw.subarray(end + 8) };
};

function bytesFor(asset, index, floats) {
  const { gltf, bin } = asset;
  const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView];
  const offset = (v.byteOffset || 0) + (a.byteOffset || 0);
  expect(a.componentType).toBe(5126);
  return bin.subarray(offset, offset + a.count * floats * 4);
}

function hierarchy({ gltf }) {
  const { joints } = gltf.skins[0];
  const parent = new Map(gltf.nodes.flatMap((node, i) => (node.children || []).map(j => [j, i])));
  return joints.map(i => {
    const { name, rotation, translation, scale } = gltf.nodes[i];
    return { name, rotation, translation, scale, parent: gltf.nodes[parent.get(i)]?.name };
  });
}

const SIT_ARMS = /^(UpperArm|Forearm|Hand)\.[LR]$/;

function animationTracks(asset) {
  const { gltf } = asset;
  return gltf.animations.map(clip => [
    clip.name,
    clip.channels.map(ch => {
      const { input, output, interpolation } = clip.samplers[ch.sampler];
      const { node, path } = ch.target;
      return {
        joint: gltf.nodes[node].name, path, interpolation,
        times: bytesFor(asset, input, 1).toString("base64"),
        values: bytesFor(asset, output, path === "rotation" ? 4 : 3).toString("base64"),
      };
    }).sort((a, b) => (a.joint + a.path).localeCompare(b.joint + b.path)),
  ]);
}

test("both Character Foundation GLBs match their digests, budgets, bind rig and shared animation tracks", () => {
  const proto = load("humanoid-proto-1");
  const inventory = fs.readFileSync(path.join(root, "docs/ASSET_INVENTORY.md"), "utf8");
  let shared;
  for (const [variant, body] of [["masc", "Body_Masc"], ["fem", "Body_Fem"]]) {
    const name = "body-" + variant + "-1";
    const stats = JSON.parse(fs.readFileSync(path.join(root, "tools/blender", name + ".stats.json"), "utf8"));
    const asset = load(name);
    const { raw, gltf } = asset;
    const sha = crypto.createHash("sha256").update(raw).digest("hex");
    expect(sha).toBe(stats.sha256);
    expect(inventory).toContain(sha);
    expect(raw.length).toBe(stats.bytes);
    expect(raw.length).toBeLessThanOrEqual(205_000);
    expect(gltf.extensionsRequired || []).toEqual([]);
    expect(gltf.extensionsUsed || []).toEqual([]);
    expect(gltf.images || []).toEqual([]);
    expect(gltf.textures || []).toEqual([]);
    expect(gltf.buffers).toHaveLength(1);
    expect(gltf.buffers[0].uri).toBeUndefined();
    expect(gltf.skins).toHaveLength(1);
    expect(gltf.skins[0].joints).toHaveLength(19);
    expect(hierarchy(asset)).toEqual(hierarchy(proto));
    expect(bytesFor(asset, gltf.skins[0].inverseBindMatrices, 16))
      .toEqual(bytesFor(proto, proto.gltf.skins[0].inverseBindMatrices, 16));
    expect(gltf.meshes.map(m => m.name).sort()).toEqual([body, "BottomGarment", "Footwear", "Hair", "TopGarment"].sort());
    const triangles = gltf.meshes.reduce((sum, mesh) => {
      expect(mesh.primitives).toHaveLength(mesh.name === body ? 2 : 1);
      for (const p of mesh.primitives) {
        expect(p.mode ?? 4).toBe(4);
        for (const key of ["POSITION", "NORMAL", "COLOR_0", "JOINTS_0", "WEIGHTS_0"]) {
          expect(p.attributes[key]).toBeDefined();
        }
        sum += gltf.accessors[p.indices].count / 3;
      }
      return sum;
    }, 0);
    expect(gltf.materials.map(m => m.name)).toContain("FaceDetailsSurface");
    expect(triangles).toBe(stats.triangles);
    expect(triangles).toBeLessThanOrEqual(3200);
    const foot = gltf.meshes.find(m => m.name === "Footwear");
    expect(gltf.accessors[foot.primitives[0].attributes.POSITION].min[1]).toBeCloseTo(0, 6);
    expect(gltf.animations.map(a => a.name).sort()).toEqual(["Idle", "Run", "Sit", "Walk"]);
    const tracks = animationTracks(asset);
    // Sit keeps the prototype's hips, spine, head, shoulders and legs, so the seat attachments still fit.
    // Its arms differ by the owner's decision of 5 December 2026: the hands rest on the thighs.
    const sit = list => list.find(([clip]) => clip === "Sit")[1];
    const seated = list => sit(list).filter(t => !SIT_ARMS.test(t.joint));
    expect(seated(tracks)).toEqual(seated(animationTracks(proto)));
    // Only the six arm joints are left out, three channels each.
    expect(sit(tracks).length - seated(tracks).length).toBe(18);
    if (shared) expect(tracks).toEqual(shared);
    else shared = tracks;
  }
});
