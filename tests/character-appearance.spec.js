const path = require("node:path");
const fs = require("node:fs");
const { test, expect } = require("@playwright/test");

const preview = "/tools/character-preview/";

test("the Character Studio is excluded from the shipping page and Pages staging", () => {
  const { SITE } = require("./support/stage-site");
  expect(SITE).not.toContain("tools");
  const game = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  expect(game).not.toContain("character-preview");
});

test("the shared appearance cache isolates live rigs and colors and recovers WebGL resources @webgl", async ({ page }, info) => {
  await page.route("**/character-preview/preview.js", route => route.fulfill({
    contentType: "text/javascript", body: "",
  }));
  expect((await page.goto(preview)).status()).toBe(200);
  const proof = await page.evaluate(async previewPath => {
    const { createAppearanceCache, BODY_ASSETS, SHIRT_PALETTES } = await import(previewPath + "appearance.js");
    const gltf = new THREE.GLTFLoader();
    const loads = [];
    const cache = createAppearanceCache(async url => {
      loads.push(url);
      return gltf.loadAsync(url);
    });
    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setSize(130, 130);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1));
    scene.add(new THREE.HemisphereLight(0xffffff, 0x526074, 1));
    const camera = new THREE.PerspectiveCamera(30, 1, .01, 10);
    camera.position.set(0, 1.2, .96);
    camera.lookAt(0, 1.2, 0);
    const shirtOf = root => root.getObjectByName("TopGarment");
    const firstBone = shirt => shirt.skeleton.getBoneByName("Hips");

    // Compare actual GPU pixels against the unmodified foundation import.
    const pixels = root => {
      scene.add(root);
      root.visible = true;
      renderer.render(scene, camera);
      const gl = renderer.getContext(), px = new Uint8Array(130 * 130 * 4);
      gl.readPixels(0, 0, 130, 130, gl.RGBA, gl.UNSIGNED_BYTE, px);
      scene.remove(root);
      return px;
    };
    const center = px => Array.from(px.subarray((65 * 130 + 65) * 4, (65 * 130 + 65) * 4 + 3));
    const facesOf = root => {
      const materials = [];
      root.traverse(o => { if (o.material && o.material.name === "FaceDetailsSurface") materials.push(o.material); });
      return materials;
    };
    async function originalPixels(url) {
      const raw = await gltf.loadAsync(url);
      const mixer = new THREE.AnimationMixer(raw.scene);
      mixer.clipAction(raw.animations.find(c => c.name === "Idle")).play();
      mixer.update(0);
      const sample = pixels(raw.scene);
      mixer.stopAllAction();
      mixer.uncacheRoot(raw.scene);
      raw.scene.traverse(o => {
        o.geometry?.dispose();
        o.material?.dispose();
        o.skeleton?.dispose();
      });
      return sample;
    }
    const differencesBetween = (a, b) => Array.from(a, (value, i) => Math.abs(value - b[i]));
    const oldPixels = await originalPixels(BODY_ASSETS.masc);


    const [a, b] = await Promise.all([cache.create({ body: "masc" }), cache.create({ body: "invalid" })]);
    const t0 = shirtOf(a.root), t1 = shirtOf(b.root);
    const defaultPixels = pixels(a.root);
    const sameGeometry = t0.geometry === t1.geometry;
    const differences = differencesBetween(oldPixels, defaultPixels);
    const faceColor = facesOf(a.root).map(m => m.color.toArray());
    const stable = t1.material.color.toArray();
    const colors = {};
    for (const palette of ["light", "dark", "coral"]) {
      a.setShirtPalette(palette);
      const expected = new THREE.Color(SHIRT_PALETTES[palette]).convertSRGBToLinear().toArray();
      colors[palette] = { rgb: center(pixels(a.root)), material: t0.material.color.toArray(), expected };
    }
    const isolation = {
      sameGeometry,
      separateMaterials: t0.material !== t1.material && facesOf(a.root)[0] !== facesOf(b.root)[0],
      faceBefore: faceColor, faceAfter: facesOf(a.root).map(m => m.color.toArray()),
      otherBefore: stable, otherAfter: t1.material.color.toArray(),
      separateBones: t0.skeleton.bones.length === 19 &&
        t0.skeleton.bones.every((bone, i) => bone !== t1.skeleton.bones[i]),
      separateMixers: a.mixer !== b.mixer,
      sameClips: a.clips === b.clips,
      skeletalCopies: new Set(a.root.children.flatMap(o => {
        const s = [];
        o.traverse(n => { if (n.isSkinnedMesh) s.push(n.skeleton); });
        return s;
      })).size,
    };
    const neutral = t0.geometry;
    let neutralGeometryDisposed = 0;
    neutral.addEventListener("dispose", () => neutralGeometryDisposed++);
    b.setShirtPalette("light");
    isolation.sameNeutralGeometry = t1.geometry === neutral;
    b.setShirtPalette("default");
    a.setShirtPalette("invalid");
    const restored = center(pixels(a.root));
    b.play("Sit");
    b.update(.43);
    const otherPose = firstBone(t1).position.toArray();
    a.play("Walk");
    a.update(.26);
    const poses = { otherPose, otherAfter: firstBone(t1).position.toArray(), walking: firstBone(t0).position.toArray() };
    const boneTexture = t0.skeleton.boneTexture;
    let textureDisposed = 0, sharedGeometryDisposed = 0, ownedMaterialDisposed = 0;
    boneTexture?.addEventListener("dispose", () => textureDisposed++);
    t0.geometry.addEventListener("dispose", () => sharedGeometryDisposed++);
    t0.material.addEventListener("dispose", () => ownedMaterialDisposed++);
    const walk = a.clips.find(c => c.name === "Walk");
    const bound = Boolean(a.mixer.existingAction(walk));
    let busy = false;
    try { cache.dispose(); } catch { busy = true; }
    a.dispose();
    a.dispose();
    const disposal = {
      bound, busy, textureDisposed, hadTexture: Boolean(boneTexture), ownedMaterialDisposed,
      boneTextureAfter: t0.skeleton.boneTexture, stillBound: Boolean(a.mixer.existingAction(walk)),
      sharedGeometryDisposed, retainedPixels: center(pixels(b.root)),
    };

    scene.add(b.root);
    renderer.render(scene, camera);
    const memory = () => ({ ...renderer.info.memory, programs: renderer.info.programs.length });
    const baseline = memory();
    const lifecycles = [];
    for (let i = 0; i < 24; i++) {
      const preview = await cache.create({ body: "masc", shirt: i % 2 ? "coral" : "light" });
      preview.root.position.x = .27;
      preview.play(i % 2 ? "Run" : "Idle");
      preview.update(.23);
      scene.add(preview.root);
      renderer.render(scene, camera);
      const peak = memory();
      preview.dispose();
      renderer.render(scene, camera);
      lifecycles.push({ peak, after: memory() });
    }
    const oldFemale = await originalPixels(BODY_ASSETS.fem);
    const female = await cache.create({ body: "fem" });
    const femaleDifferences = differencesBetween(oldFemale, pixels(female.root));
    female.setShirtPalette("coral");
    female.play("Sit");
    female.update(.38);
    female.play("Idle");
    female.update(0);
    const femalePixel = center(pixels(female.root));
    const femaleBody = female.body;
    female.dispose();
    b.dispose();
    cache.dispose();
    const final = memory();
    const error = renderer.getContext().getError();
    renderer.dispose();

    return { loads, defaultRgb: center(defaultPixels), changedDefault: differences.filter(n => n > 1).length,
      maxDefaultDelta: Math.max(...differences), colors, restored, isolation, poses, disposal, baseline,
      lifecycles, femalePixel, femaleBody, femaleDefaultChanged: femaleDifferences.filter(n => n > 1).length, final, cacheGeometryDisposed: sharedGeometryDisposed, neutralGeometryDisposed, error };
  }, preview);

  await info.attach("appearance-metrics.json", { body: Buffer.from(JSON.stringify(proof, null, 2)), contentType: "application/json" });
  if (process.env.CHAR_APPEARANCE_OUTPUT) {
    fs.mkdirSync(process.env.CHAR_APPEARANCE_OUTPUT, { recursive: true });
    fs.writeFileSync(path.join(process.env.CHAR_APPEARANCE_OUTPUT, "appearance-metrics.json"), JSON.stringify(proof, null, 2));
  }
  expect(proof.error).toBe(0);
  expect(proof.loads).toEqual([
    "/assets/models/characters/body-masc-1.glb", "/assets/models/characters/body-fem-1.glb",
  ]);
  expect(proof.changedDefault).toBe(0);
  expect(proof.restored).toEqual(proof.defaultRgb);
  expect(proof.femaleDefaultChanged).toBe(0);
  expect(proof.isolation).toMatchObject({
    sameGeometry: true, sameNeutralGeometry: true, separateMaterials: true, separateBones: true, separateMixers: true,
    sameClips: true, skeletalCopies: 1,
  });
  expect(proof.isolation.faceBefore.length).toBeGreaterThan(0);
  expect(proof.isolation.faceAfter).toEqual(proof.isolation.faceBefore);
  expect(proof.isolation.otherAfter).toEqual(proof.isolation.otherBefore);
  expect(proof.poses.otherAfter).toEqual(proof.poses.otherPose);
  expect(proof.poses.walking).not.toEqual(proof.poses.otherPose);
  for (const { material, expected } of Object.values(proof.colors)) {
    for (const [i, value] of material.entries()) expect(value).toBeCloseTo(expected[i], 6);
  }
  const mean = rgb => rgb.reduce((a, b) => a + b, 0) / 3;
  expect(mean(proof.colors.light.rgb)).toBeGreaterThan(mean(proof.defaultRgb) + 12);
  expect(mean(proof.colors.dark.rgb)).toBeLessThan(mean(proof.colors.light.rgb) - 40);
  expect(proof.colors.coral.rgb[0] - proof.colors.coral.rgb[2]).toBeGreaterThan(30);
  expect(proof.disposal).toMatchObject({
    bound: true, busy: true, hadTexture: true, textureDisposed: 1, ownedMaterialDisposed: 1,
    boneTextureAfter: null, stillBound: false, sharedGeometryDisposed: 0,
  });
  expect(mean(proof.disposal.retainedPixels)).toBeGreaterThan(10);
  expect(proof.lifecycles).toHaveLength(24);
  for (const { peak, after } of proof.lifecycles) {
    expect(peak.geometries).toBe(proof.baseline.geometries);
    expect(peak.textures).toBe(proof.baseline.textures + 1);
    expect(after).toEqual(proof.baseline);
  }
  expect(proof.femaleBody).toBe("fem");
  expect(proof.femalePixel[0] - proof.femalePixel[2]).toBeGreaterThan(20);
  expect(proof.cacheGeometryDisposed).toBe(1);
  expect(proof.neutralGeometryDisposed).toBe(1);
  expect(proof.final).toEqual({ geometries: 0, textures: 0, programs: 0 });

});

test("the local preview swaps both bodies and uses the prototype when a foundation is missing @webgl", async ({ page }) => {
  const bad = [];
  page.on("pageerror", e => bad.push(e.message));
  await page.goto(preview);
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByLabel("Body").selectOption("fem");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByLabel("Shirt color").selectOption("coral");
  if (process.env.CHAR_APPEARANCE_OUTPUT) {
    fs.mkdirSync(process.env.CHAR_APPEARANCE_OUTPUT, { recursive: true });
    await page.screenshot({ path: path.join(process.env.CHAR_APPEARANCE_OUTPUT, "appearance-preview.png"), fullPage: true });
  }
  await page.getByRole("button", { name: "Close preview" }).click();
  await expect(page.getByRole("status")).toHaveText("Preview closed. Reference still active.");
  await page.getByRole("button", { name: "Reopen preview" }).click();
  await expect(page.getByRole("status")).toHaveText("Ready");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Close preview" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.route("**/body-masc-1.glb", r => r.fulfill({ status: 404 }));
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("Foundation unavailable. Showing the humanoid prototype.");
  await page.route("**/humanoid-proto-1.glb", r => r.fulfill({ status: 404 }));
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("Preview assets unavailable.");
  expect(bad).toEqual([]);
});

test("the foundation blinks at a resting rate, and its lids still close over a masked and patched skin @webgl", async ({ page }) => {
  await page.route("**/character-preview/preview.js", route => route.fulfill({ contentType: "text/javascript", body: "" }));
  expect((await page.goto(preview)).status()).toBe(200);
  const proof = await page.evaluate(async previewPath => {
    const { createAppearanceCache, BLINK } = await import(previewPath + "appearance.js");
    const gltf = new THREE.GLTFLoader();
    const cache = createAppearanceCache(url => gltf.loadAsync(url));
    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    renderer.setSize(120, 200);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1));
    const camera = new THREE.OrthographicCamera(-.45, .45, 1.85, -.05, .1, 10);
    camera.position.set(0, .9, 3);
    const gl = renderer.getContext();
    // Pixels that are not the clear colour: a skin drawn shrunken while the lids close would lose most of them.
    const coverage = () => {
      renderer.render(scene, camera);
      const data = new Uint8Array(120 * 200 * 4);
      gl.readPixels(0, 0, 120, 200, gl.RGBA, gl.UNSIGNED_BYTE, data);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] || data[i + 1] || data[i + 2]) n++;
      return n;
    };
    const result = {};
    for (const body of ["masc", "fem"]) {
      const actor = await cache.create({ body });
      scene.add(actor.root);
      const lids = [];
      actor.root.traverse(o => { if (o.morphTargetDictionary?.Blink !== undefined) lids.push(o); });
      const weight = () => Math.max(...lids.map(o => o.morphTargetInfluences[o.morphTargetDictionary.Blink]));
      // One simulated minute at 60 frames a second, in Idle.
      actor.play("Idle");
      const starts = [], peaks = [];
      let last = 0, peak = 0;
      for (let frame = 1; frame <= 3600; frame++) {
        actor.update(1 / 60);
        const w = weight();
        if (w > 0 && last === 0) starts.push(frame / 60);
        if (w > 0) peak = Math.max(peak, w);
        if (w === 0 && last > 0) { peaks.push(peak); peak = 0; }
        last = w;
      }
      const gaps = starts.slice(1).map((t, i) => t - starts[i]);
      // Shorts show the legs (patches), and the overshirt removes the upper arms' skin: the body skin is rebuilt.
      const skin = lids.find(o => o.material.name.startsWith("Body_"));
      const own = skin.geometry, ownCount = own.getAttribute("position").count;
      await actor.setOutfit({ bottom: "shorts", outer: "overshirt" });
      const g = skin.geometry, target = g.morphAttributes.position?.[0];
      let patchOffset = 0;
      for (let i = 0; i < (target?.count || 0); i++) {
        const d = Math.abs(target.getX(i)) + Math.abs(target.getY(i)) + Math.abs(target.getZ(i));
        if (i >= ownCount) patchOffset = Math.max(patchOffset, d);
      }
      const set = w => lids.forEach(o => { o.morphTargetInfluences[o.morphTargetDictionary.Blink] = w; });
      actor.root.position.x = 0;
      set(0);
      const open = coverage();
      set(1);
      const shut = coverage();
      set(0);
      result[body] = { lids: lids.length, first: starts[0], blinks: starts.length, minGap: Math.min(...gaps),
        maxGap: Math.max(...gaps), peaks: [Math.min(...peaks), Math.max(...peaks)], rebuilt: g !== own,
        patched: g.getAttribute("position").count > ownCount, relative: g.morphTargetsRelative, targetCount: target?.count,
        positionCount: g.getAttribute("position").count, patchOffset, open, shut };
      actor.dispose();
    }
    cache.dispose();
    renderer.dispose();
    return { result, BLINK, error: gl.getError() };
  }, preview);
  const { close, hold, open } = proof.BLINK;
  for (const body of ["masc", "fem"]) {
    const r = proof.result[body];
    expect(r.lids, body).toBe(2);
    expect(r.first).toBeGreaterThanOrEqual(proof.BLINK.gap[0]);
    expect(r.blinks).toBeGreaterThanOrEqual(8);
    expect(r.blinks).toBeLessThanOrEqual(28);
    expect(r.minGap).toBeGreaterThanOrEqual(proof.BLINK.gap[0] + close + hold + open - .02);
    expect(r.maxGap).toBeLessThanOrEqual(proof.BLINK.gap[1] + close + hold + open + .02);
    expect(r.peaks[0]).toBeGreaterThan(.9);
    expect(r.rebuilt && r.patched).toBe(true);
    expect(r.relative).toBe(true);
    expect(r.targetCount).toBe(r.positionCount);
    expect(r.patchOffset).toBe(0);
    expect(r.shut).toBeGreaterThan(r.open * .98);
    expect(r.shut).toBeLessThan(r.open * 1.02);
  }
  expect(proof.error).toBe(0);
});
