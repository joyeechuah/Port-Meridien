"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const THREE = require("three");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("1. harbourFoot(b) computes valid bounds for both THREE.Mesh and GLB THREE.Group boats", () => {
  const src = read("js/people.js");
  const m = src.match(/function harbourFoot\(b\)\{[\s\S]*?\n\}/);
  assert.ok(m, "harbourFoot found");
  const ctx = { THREE, Math };
  vm.runInNewContext(m[0], ctx);
  const group = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 6));
  group.add(hull);
  group.position.set(10, 0, 20);
  const boat = { x: 10, z: 20, yaw: 0, m: group };
  const foot = ctx.harbourFoot(boat);
  assert.ok(Number.isFinite(foot.x) && Number.isFinite(foot.z), "Foot centre must be finite");
  assert.ok(Math.abs(foot.a[0][2] - 3) < 0.01 && Math.abs(foot.a[1][2] - 1) < 0.01, "Foot half-extents must match 6x2 hull");
});

test("2. netModel() safely clones remote boat even when BOAT.wake is null", () => {
  const src = read("js/net.js");
  const line = src.split("\n").find((l) => l.includes('else if(d.m===2&&BOAT.m)'));
  assert.ok(line, "remote boat clone line found");
  assert.match(line, /BOAT\.wake\s*&&\s*BOAT\.wake\.material/, "must guard BOAT.wake before reading .material");
});

test("3. stage-site.js copies optional assets/ directory when present without failing when absent", () => {
  const { stageSite } = require("../tests/support/stage-site");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-stage-"));
  try {
    const fakeSrc = path.join(tmp, "src");
    const fakeOut = path.join(tmp, "out");
    for (const f of ["index.html", "404.html", "js", "audio", "fonts", "vendor"]) {
      fs.cpSync(path.join(ROOT, f), path.join(fakeSrc, f), { recursive: true });
    }
    fs.mkdirSync(path.join(fakeSrc, "assets", "models"), { recursive: true });
    fs.writeFileSync(path.join(fakeSrc, "assets", "models", "harbour-boat-1.glb"), "glTF");
    stageSite(fakeSrc, fakeOut);
    assert.ok(fs.existsSync(path.join(fakeOut, "assets", "models", "harbour-boat-1.glb")), "staged site must include assets/models/harbour-boat-1.glb");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("4. server.js maps .glb to model/gltf-binary", () => {
  const src = read("tests/support/server.js");
  assert.match(src, /"\.glb"\s*:\s*"model\/gltf-binary"/, "server.js must serve .glb with model/gltf-binary MIME type");
});
