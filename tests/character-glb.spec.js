// Asset integrity & opt-in runtime verification for the experimental rigged humanoid GLB prototype (?models=glb&char=glb).
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { test, expect } = require("./support/game");

const ROOT = path.resolve(__dirname, "..");
const CHAR_URL = "assets/models/characters/humanoid-proto-1.glb";

test("humanoid-proto-1.glb matches SHA-256, budgets, plain glTF 2.0, 19-bone rig, 5 modular meshes, and 4 animations", () => {
  const glbPath = path.join(ROOT, "assets", "models", "characters", "humanoid-proto-1.glb");
  const statsPath = path.join(ROOT, "tools", "blender", "humanoid-proto-1.stats.json");
  const raw = fs.readFileSync(glbPath);
  const stats = JSON.parse(fs.readFileSync(statsPath, "utf8"));
  const sha = crypto.createHash("sha256").update(raw).digest("hex");

  expect(raw.toString("ascii", 0, 4)).toBe("glTF");
  expect(raw.readUInt32LE(4)).toBe(2);
  expect(raw.length).toBe(stats.bytes);
  expect(sha).toBe(stats.sha256);
  expect(stats.bytes).toBeLessThanOrEqual(200000);
  expect(stats.triangles).toBeLessThanOrEqual(5000);
  expect(stats.bones).toBe(19);
  expect(stats.meshes).toBe(5);
  expect(stats.bounds_gltf_m.y[0]).toBeCloseTo(0, 2);
  expect(stats.bounds_gltf_m.y[1]).toBeGreaterThan(1.65);

  const jsonLen = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jsonLen).toString("utf8"));
  expect(gltf.extensionsRequired || []).toEqual([]);
  const used = gltf.extensionsUsed || [];
  expect(used).not.toContain("KHR_draco_mesh_compression");
  expect(used).not.toContain("EXT_meshopt_compression");
  expect((gltf.skins || []).length).toBe(1);
  expect(gltf.skins[0].joints.length).toBe(19);

  const animNames = (gltf.animations || []).map((a) => a.name).sort();
  expect(animNames).toEqual(["Idle", "Run", "Sit", "Walk"]);

  const meshNames = (gltf.meshes || []).map((m) => m.name).sort();
  expect(meshNames).toEqual(["BottomGarment", "Footwear", "Hair", "SkinBody", "TopGarment"]);

  const inv = fs.readFileSync(path.join(ROOT, "docs", "ASSET_INVENTORY.md"), "utf8");
  expect(inv).toContain(stats.sha256);
  expect(inv).toContain("tools/blender/humanoid_proto.py");
});

test.describe("experimental rigged humanoid runtime (?models=glb&char=glb)", () => {
  test("default mode and plain ?models=glb never request humanoid-proto-1.glb", async ({ game, page }) => {
    const charReqs = [];
    page.on("request", (req) => {
      if (/humanoid-proto-1\.glb/i.test(req.url())) charReqs.push(req.url());
    });
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.eval(() => __T.footExit());
    expect(charReqs).toEqual([]);
    const on = await game.eval(() => __T.CHAR_GLB.on);
    expect(on).toBe(false);
  });

  test("?models=glb&char=glb loads rigged humanoid, tints modular clothing, and drives Idle/Walk/Run/Sit clips", async ({ game, page }) => {
    await game.open({ path: "/index.html?models=glb&char=glb" });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    await page.waitForFunction((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready" && __T.CHAR_GLB.ready;
    }, CHAR_URL, { timeout: 25000 });

    const r = await game.eval(() => {
      const T = __T, C = T.CHAR_GLB;
      // Verify Idle -> Walk -> Run -> Sit clip selection
      T.SIT.on = false;
      T.charGlbUpdate(0.05, 0);
      const aIdle = C.active;
      T.charGlbUpdate(0.05, 2.0);
      const aWalk = C.active;
      T.charGlbUpdate(0.05, 4.5);
      const aRun = C.active;
      T.SIT.on = true;
      T.charGlbUpdate(0.05, 0);
      const aSit = C.active;
      T.SIT.on = false;
      // Verify modular garment tinting via OUTFITS
      const outfit = T.OUTFITS[1] || T.OUTFITS[0];
      T.FOOT.m.dress(outfit);
      const topHex = C.topM ? C.topM.color.getHex() : -1;
      const botHex = C.botM ? C.botM.color.getHex() : -1;
      return {
        ready: C.ready,
        clips: [...C.clips].sort(),
        aIdle, aWalk, aRun, aSit,
        topHex, botHex,
        wantTop: new THREE.Color(outfit.shirt).getHex(),
        wantBot: new THREE.Color(outfit.pants).getHex(),
      };
    });

    expect(r.ready).toBe(true);
    expect(r.clips).toEqual(["Idle", "Run", "Sit", "Walk"]);
    expect(r.aIdle).toBe("Idle");
    expect(r.aWalk).toBe("Walk");
    expect(r.aRun).toBe("Run");
    expect(r.aSit).toBe("Sit");
    expect(r.topHex).toBe(r.wantTop);
    expect(r.botHex).toBe(r.wantBot);
  });

  test("missing humanoid-proto-1.glb falls back cleanly to the procedural walker", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|humanoid-proto-1\.glb|Failed to load resource/i);
    await page.route("**/assets/models/characters/humanoid-proto-1.glb", (route) => route.fulfill({ status: 404, body: "missing" }));
    await game.open({ path: "/index.html?models=glb&char=glb" });
    await game.waitState("GARAGE");
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    await page.waitForFunction((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "failed";
    }, CHAR_URL, { timeout: 15000 });
    const ok = await game.eval(() => !__T.CHAR_GLB.ready && __T.FOOT.m.G.visible && __T.FOOT.m.legs.length === 2);
    expect(ok).toBe(true);
  });
});
