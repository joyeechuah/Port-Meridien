// Runtime verification for the opt-in ?models=glb vehicle pipeline prototypes
// sharing the js/core.js GLB loader with the harbour boat:
// 1. Default mode (no ?models=glb) makes zero requests for GLTFLoader.js or any .glb
// 2. ?models=glb loads sports-coupe-1.glb, luxury-sedan-1.glb, and harbour-boat-1.glb via a single GLTFLoader.js request,
//    skins GT hero cars and non-cop traffic sedans with dynamic repainting, preserves wheels/physics, and compiles zero extra shaders
// 3. Network failure on one vehicle GLB falls back cleanly to the procedural body while other GLBs still load
const { test, expect } = require("./support/game");

const COUPE = "assets/models/vehicles/sports-coupe-1.glb";
const SEDAN = "assets/models/vehicles/luxury-sedan-1.glb";
const SUV = "assets/models/vehicles/suv-1.glb";
const SUPER = "assets/models/vehicles/supercar-1.glb";
const POLICE = "assets/models/vehicles/police-cruiser-1.glb";
const VAN = "assets/models/vehicles/delivery-van-1.glb";
const BOAT = "assets/models/harbour-boat-1.glb";

test.describe("experimental GLB vehicle pipeline (shared loader)", () => {
  test("default mode never fetches GLTFLoader.js or any .glb file", async ({ game, page }) => {
    const fetched = [];
    page.on("request", (req) => {
      if (/GLTFLoader|\.glb/i.test(req.url())) fetched.push(req.url());
    });
    await game.open();
    await game.waitState("GARAGE");
    expect(fetched).toEqual([]);
    const flag = await game.eval(() => __T.MODELS.on);
    expect(flag).toBe(false);
  });

  test("?models=glb loads sports-coupe & luxury-sedan alongside harbour-boat over one shared loader, supports repainting, and disposes cleanly", async ({ game, page }) => {
    const loaderReqs = [];
    page.on("request", (req) => {
      if (/GLTFLoader\.js/i.test(req.url())) loaderReqs.push(req.url());
    });
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await page.waitForFunction((urls) => urls.every((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready";
    }), [COUPE, SEDAN, SUV, SUPER, POLICE, VAN, BOAT], { timeout: 25000 });

    expect(loaderReqs.length).toBe(1);

    const info = await game.eval(() => {
      const T = __T;
      const gtDef = T.CARS.find((c) => c.shape === "gt");
      const progsBefore = T.renderer.info.programs ? T.renderer.info.programs.length : 0;
      const car = T.buildHeroCar(gtDef, 0x2266aa);
      car.paint(0xcc3322);
      const paintedHex = car.bodyM.color.getHex();
      const glbMeshes = car.shell.children.filter((o) => o.isMesh && o.userData.glbPart).length;
      const wheelCount = car.wheels.length;
      const glbActive = car.glbActive;
      // Add car to scene and actually render replacement materials before checking shader program count
      car.G.position.copy(T.camera.position).add(new THREE.Vector3(0, 0, -6));
      T.scene.add(car.G);
      T.renderer.render(T.scene, T.camera);
      T.disposeHeroCar(car);
      // Rebuild once more and render to verify shared GLB buffers survived disposal and compile zero extra shaders
      const car2 = T.buildHeroCar(gtDef, 0x33aa55);
      car2.G.position.copy(T.camera.position).add(new THREE.Vector3(0, 0, -6));
      T.scene.add(car2.G);
      T.renderer.render(T.scene, T.camera);
      const body2 = car2.shell.children.find((o) => o.isMesh && o.userData.glbPart === "Body");
      const survived = car2.glbActive && !!body2 && body2.geometry.attributes.position.count > 100;
      T.disposeHeroCar(car2);
      // Verify traffic sedans & vans and police cruisers received GLB skins while preserving cop beacons
      const trafficSedans = T.TRAFFIC.filter((t) => !t.cop && t.shape === "sedan");
      const sedanGlbCount = trafficSedans.filter((t) => t.c && t.c.glbActive && t.c.glbKind === "sedan").length;
      const vanGlbCount = trafficSedans.filter((t) => t.c && t.c.glbActive && t.c.glbKind === "van").length;
      const cops = T.TRAFFIC.filter((t) => t.cop);
      const copsGlb = cops.every((t) => t.c.glbActive && t.c.glbKind === "police" && t.lights && t.lights.length === 2 && t.c.copBeacons && t.c.copBeacons.length === 2);
      const progsAfter = T.renderer.info.programs ? T.renderer.info.programs.length : 0;
      return {
        glbActive, glbMeshes, wheelCount, paintedHex,
        wantHex: new THREE.Color(0xcc3322).getHex(),
        survived, progsBefore, progsAfter, boatSkin: !!T.BOAT.skin,
        trafficSedans: trafficSedans.length, sedanGlbCount, vanGlbCount, copsCount: cops.length, copsGlb,
      };
    });

    expect(info.glbActive).toBe(true);
    expect(info.boatSkin).toBe(true);
    expect(info.glbMeshes).toBe(2);
    expect(info.wheelCount).toBe(4);
    expect(info.paintedHex).toBe(info.wantHex);
    expect(info.survived).toBe(true);
    expect(info.trafficSedans).toBeGreaterThan(0);
    expect(info.sedanGlbCount).toBeGreaterThan(0);
    expect(info.vanGlbCount).toBeGreaterThan(0);
    expect(info.sedanGlbCount + info.vanGlbCount).toBe(info.trafficSedans);
    expect(info.copsCount).toBeGreaterThan(0);
    expect(info.copsGlb).toBe(true);
    expect(info.progsAfter).toBe(info.progsBefore);
  });

  test("missing sports-coupe-1.glb falls back cleanly to the procedural GT car while luxury-sedan still loads", async ({ game, page }) => {
    game.allowErrors.push(/404|Not Found|sports-coupe-1\.glb|Failed to load resource/i);
    await page.route("**/assets/models/vehicles/sports-coupe-1.glb", (route) => route.fulfill({ status: 404, body: "missing" }));
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await page.waitForFunction(([coupe, sedan]) => {
      const m = __T.MODELS.files.get(coupe);
      const s = __T.MODELS.files.get(sedan);
      return m && m.state === "failed" && s && s.state === "ready";
    }, [COUPE, SEDAN], { timeout: 20000 });
    const fallback = await game.eval(() => {
      const T = __T;
      const gtDef = T.CARS.find((c) => c.shape === "gt");
      const car = T.buildHeroCar(gtDef, 0x2266aa);
      const ok = !car.glbActive && car.shell.children[0].geometry.attributes.position.count > 1000;
      T.disposeHeroCar(car);
      return ok;
    });
    expect(fallback).toBe(true);
  });

  test("GLB-R05: taking a GLB delivery van preserves Cargo Van identity, GLB mesh, paint, prompt agreement, and streetReset cleanup (mobile viewport)", async ({ game, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await game.open({ path: "/index.html?models=glb" });
    await game.waitState("GARAGE");
    await game.driveOut();
    await page.waitForFunction((urls) => urls.every((u) => {
      const f = __T.MODELS.files.get(u);
      return f && f.state === "ready";
    }), [COUPE, SEDAN, SUV, SUPER, POLICE, VAN, BOAT], { timeout: 25000 });

    await game.park();
    await game.eval(() => __T.footExit());

    const r = await game.eval(() => {
      const T = __T;
      const van = T.TRAFFIC.find((t) => !t.cop && t.c && t.c.glbKind === "van");
      if (!van) return { found: false };
      const vanPaint = van.c.bodyM.color.getHex();
      // Move player clear of their own car and stop the van right beside the player
      T.FOOT.x += 6;
      van.e = T.EDGES[0];
      van.v = 0;
      van.wx = T.FOOT.x + 1.5;
      van.wz = T.FOOT.z;
      const target = T.footTarget();
      const promptMatches = !!(target && /Take this car/i.test(target.t));
      const took = !!(target && target.a());
      const takenId = T.curId;
      const takenCar = T.carById(takenId);
      const takenMesh = T.pc;
      const vanMeshes = takenMesh.shell.children.filter((o) => o.isMesh && o.userData.glbPart).length;
      const result = {
        found: true,
        promptMatches,
        took,
        isStreet: T.STREET.has(takenId),
        base: T.STREET.get(takenId)?.base,
        md: takenCar.md,
        glbShape: takenMesh.glbShape,
        glbActive: takenMesh.glbActive,
        vanMeshes,
        paintMatch: takenMesh.bodyM.color.getHex() === vanPaint,
        platesOk: takenMesh.refs.plates.length === 2,
      };
      T.streetReset();
      result.cleanedUp = !T.STREET.has(takenId);
      return result;
    });

    expect(r).toEqual({
      found: true,
      promptMatches: true,
      took: true,
      isStreet: true,
      base: "van",
      md: "Cargo Van",
      glbShape: "van",
      glbActive: true,
      vanMeshes: 2,
      paintMatch: true,
      platesOk: true,
      cleanedUp: true,
    });
  });
});
