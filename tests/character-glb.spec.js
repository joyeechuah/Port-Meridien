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
  test("Enhanced Vehicles never requests character GLBs", async ({ game, page }) => {
    const charReqs = [];
    page.on("request", (req) => {
      if (/\/assets\/models\/characters\/[^/]+\.glb$/i.test(new URL(req.url()).pathname)) charReqs.push(req.url());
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

  test("GLB-R06: pistol follows active GLB Hand.R bone world transform across delayed load, aiming, locomotion, and vehicle transitions", async ({ game, page }) => {
    let releaseChar;
    const gate = new Promise((res) => { releaseChar = res; });
    await page.route("**/assets/models/characters/humanoid-proto-1.glb", async (route) => {
      await gate;
      await route.continue();
    });

    await game.open({ path: "/index.html?models=glb&char=glb" });
    await game.waitState("GARAGE");
    await game.eval(() => document.getElementById("gGun").click());
    await game.driveOut();
    await game.park();
    await game.eval(() => {
      __T.footExit();
      __T.driveUpdate(1 / 60);
    });

    // Before GLB arrives: pistol follows procedural GUN.hand
    const preGlb = await game.eval(() => {
      const T = __T, wp = new THREE.Vector3();
      T.FOOT.m.G.updateMatrixWorld(true);
      T.GUN.hand.getWorldPosition(wp);
      return {
        charReady: T.CHAR_GLB.ready,
        gunVis: T.GUN.m.visible,
        distProc: T.GUN.m.position.distanceTo(wp),
      };
    });
    expect(preGlb.charReady).toBe(false);
    expect(preGlb.gunVis).toBe(true);
    expect(preGlb.distProc).toBeLessThan(0.02);

    // Release delayed GLB and wait for replacement
    releaseChar();
    await page.waitForFunction((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready" && __T.CHAR_GLB.ready;
    }, CHAR_URL, { timeout: 25000 });

    const r = await game.eval(() => {
      const T = __T, C = T.CHAR_GLB;
      const worldPos = (obj) => { const v = new THREE.Vector3(); obj.getWorldPosition(v); return v; };
      if (!C.handSocket) return { hasSocket: false };

      // Delayed replacement must snap pistol onto GLB Hand.R socket immediately on next frame
      T.driveUpdate(1 / 60);
      T.FOOT.m.G.updateMatrixWorld(true);
      const idleSocket = worldPos(C.handSocket);
      const idleDistSocket = T.GUN.m.position.distanceTo(idleSocket);

      // Walk & Run via real keys + driveUpdate
      T.keys.w = true;
      for (let i = 0; i < 20; i++) T.driveUpdate(1 / 60);
      const walkClip = C.active;
      T.FOOT.m.G.updateMatrixWorld(true);
      const walkDistSocket = T.GUN.m.position.distanceTo(worldPos(C.handSocket));

      T.keys.shift = true;
      for (let i = 0; i < 25; i++) T.driveUpdate(1 / 60);
      const runClip = C.active;
      T.FOOT.m.G.updateMatrixWorld(true);
      const runDistSocket = T.GUN.m.position.distanceTo(worldPos(C.handSocket));
      T.keys.w = false; T.keys.shift = false;
      for (let i = 0; i < 25; i++) T.driveUpdate(1 / 60);

      // Aiming raises GLB right arm and moves pistol with GLB Hand.R (not hidden procedural arm)
      const beforeAimY = T.GUN.m.position.y;
      T.keys.g = true;
      T.driveUpdate(1 / 60);
      T.keys.g = false;
      T.FOOT.m.G.updateMatrixWorld(true);
      const aimSocketPos = worldPos(C.handSocket);
      const aimProcPos = worldPos(T.GUN.hand);
      const aimDistSocket = T.GUN.m.position.distanceTo(aimSocketPos);
      const aimLiftY = T.GUN.m.position.y - beforeAimY;
      const aimDiffFromProc = aimSocketPos.distanceTo(aimProcPos);

      // Vehicle entry hides pistol synchronously; exit restores it locked to GLB Hand.R
      T.FOOT.x = T.P.x; T.FOOT.z = T.P.z;
      T.footEnter();
      const gunInCar = T.GUN.m.visible;
      T.footExit();
      T.FOOT.m.G.updateMatrixWorld(true);
      const gunAfterExit = T.GUN.m.visible;
      const exitDistSocket = T.GUN.m.position.distanceTo(worldPos(C.handSocket));

      return {
        hasSocket: true,
        idleDistSocket, walkClip, walkDistSocket, runClip, runDistSocket,
        aimDistSocket, aimLiftY, aimDiffFromProc,
        gunInCar, gunAfterExit, exitDistSocket,
      };
    });

    expect(r.hasSocket).toBe(true);
    expect(r.idleDistSocket).toBeLessThan(0.02);
    expect(r.walkClip).toBe("Walk");
    expect(r.walkDistSocket).toBeLessThan(0.02);
    expect(r.runClip).toBe("Run");
    expect(r.runDistSocket).toBeLessThan(0.02);
    expect(r.aimDistSocket).toBeLessThan(0.02);
    expect(r.aimLiftY).toBeGreaterThan(0.15);
    expect(r.aimDiffFromProc).toBeGreaterThan(0.05);
    expect(r.gunInCar).toBe(false);
    expect(r.gunAfterExit).toBe(true);
    expect(r.exitDistSocket).toBeLessThan(0.02);
  });

  test("GLB-R07: bench sitting, standing, damage interruption, boat boarding, sailing, and disembarking drive Sit/Idle via real gameplay transitions", async ({ game, page }) => {
    await game.open({ path: "/index.html?models=glb&char=glb" });
    await game.waitState("GARAGE");
    await game.eval(() => document.getElementById("gGun").click());
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.footExit());
    await page.waitForFunction((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready" && __T.CHAR_GLB.ready;
    }, CHAR_URL, { timeout: 25000 });
    await page.waitForFunction(() => !!__T.BOAT.skin, null, { timeout: 30000 });

    const r = await game.eval(() => {
      const T = __T, C = T.CHAR_GLB;
      // 1. Walk beside an Old Quay bench and interact via real footTarget()
      const b = T.QUAY.benches[0];
      T.FOOT.x = b.x - Math.sin(b.a) * 0.8;
      T.FOOT.z = b.z - Math.cos(b.a) * 0.8;
      T.FOOT.y = T.footGround(T.FOOT.x, T.FOOT.z);
      T.FOOT.car = [T.P.x, T.P.z];
      const benchTarget = T.footTarget();
      const benchPromptOk = !!(benchTarget && /Sit on the bench/i.test(benchTarget.t));
      if (benchTarget) benchTarget.a();
      for (let i = 0; i < 6; i++) T.driveUpdate(1 / 60);
      const sitActive = T.SIT.on;
      const sitClip = C.active;
      const sitYOffset = T.FOOT.m.G.position.y - b.y; // should be ~-0.44 (not -0.84 sunk into ground)

      // 2. Stand up via real forward movement input
      T.keys.w = true;
      for (let i = 0; i < 8; i++) T.driveUpdate(1 / 60);
      T.keys.w = false;
      for (let i = 0; i < 20; i++) T.driveUpdate(1 / 60);
      const stoodUp = !T.SIT.on;
      const afterStandClip = C.active;
      const standGroundErr = Math.abs(T.FOOT.m.G.position.y - T.FOOT.y);

      // 3. Sit again and interrupt via real damage (hurt)
      T.FOOT.x = b.x - Math.sin(b.a) * 0.8;
      T.FOOT.z = b.z - Math.cos(b.a) * 0.8;
      T.sitDown(b);
      T.driveUpdate(1 / 60);
      const resatClip = C.active;
      T.hurt(5);
      T.driveUpdate(1 / 60);
      const interruptedSit = !T.SIT.on;
      const afterInterruptClip = C.active;

      // 4. Move onto the pier beside the moored boat and board via real footTarget()
      T.FOOT.x = T.PIER.x0 + 3;
      T.FOOT.z = T.PIER.z0 + 1;
      T.FOOT.y = T.PIER.y;
      T.BOAT.x = T.FOOT.x;
      T.BOAT.z = T.PIER.z0 - 1.5;
      const boatTarget = T.footTarget();
      const boatPromptOk = !!(boatTarget && /Board the boat/i.test(boatTarget.t));
      if (boatTarget) boatTarget.a();
      const gunOnBoard = T.GUN.m.visible;
      // Operate the boat with throttle & steering
      T.keys.w = true; T.keys.a = true;
      for (let i = 0; i < 15; i++) T.driveUpdate(1 / 60);
      T.keys.w = false; T.keys.a = false;
      const boatOn = T.BOAT.on;
      const boatClip = C.active;
      // Hips vs Blender cushion top (harbour_boat.py SOLE+0.41+0.065 = 0.635) — same bounds as boat-helm-seat.spec.js.
      // (The old boatHelmYRel > 0.45 checked root height for the floating seat; root is now ~0.195 on the skinned boat.)
      const B = T.BOAT;
      B.m.updateMatrixWorld(true);
      T.FOOT.m.G.updateWorldMatrix(true, true);
      let hipsW = null;
      C.root.traverse((o) => {
        if (o.name === "Hips") {
          const w = new THREE.Vector3();
          o.getWorldPosition(w);
          hipsW = w;
        }
      });
      const hipLocal = hipsW.clone();
      B.m.worldToLocal(hipLocal);
      const boatHipAbove = hipLocal.y - 0.635;
      const boatSkin = !!B.skin;

      // 5. Return alongside pier and disembark via boatLand()
      T.BOAT.v = 0;
      T.BOAT.x = T.PIER.x0 + 3;
      T.BOAT.z = T.PIER.z0 - 1.5;
      const landed = T.boatLand();
      for (let i = 0; i < 6; i++) T.driveUpdate(1 / 60);
      const afterLandClip = C.active;
      const onPierYErr = Math.abs(T.FOOT.m.G.position.y - T.PIER.y);

      return {
        benchPromptOk, sitActive, sitClip, sitYOffset,
        stoodUp, afterStandClip, standGroundErr,
        resatClip, interruptedSit, afterInterruptClip,
        boatPromptOk, gunOnBoard, boatOn, boatClip, boatSkin, boatHipAbove,
        landed, afterLandClip, onPierYErr,
      };
    });

    expect(r.benchPromptOk).toBe(true);
    expect(r.sitActive).toBe(true);
    expect(r.sitClip).toBe("Sit");
    expect(r.sitYOffset).toBeGreaterThan(-0.55);
    expect(r.sitYOffset).toBeLessThan(-0.32);
    expect(r.stoodUp).toBe(true);
    expect(r.afterStandClip).toBe("Idle");
    expect(r.standGroundErr).toBeLessThan(0.05);
    expect(r.resatClip).toBe("Sit");
    expect(r.interruptedSit).toBe(true);
    expect(r.afterInterruptClip).toBe("Idle");
    expect(r.boatPromptOk).toBe(true);
    expect(r.gunOnBoard).toBe(false);
    expect(r.boatOn).toBe(true);
    expect(r.boatClip).toBe("Sit");
    expect(r.boatSkin, "Enhanced World loads the Blender boat").toBe(true);
    expect(r.boatHipAbove, `Hips ${r.boatHipAbove.toFixed(3)} m above cushion top`).toBeGreaterThanOrEqual(0.04);
    expect(r.boatHipAbove, `Hips ${r.boatHipAbove.toFixed(3)} m above cushion top`).toBeLessThanOrEqual(0.14);
    expect(r.landed).toBe(true);
    expect(r.afterLandClip).toBe("Idle");
    expect(r.onPierYErr).toBeLessThan(0.05);
  });
});
