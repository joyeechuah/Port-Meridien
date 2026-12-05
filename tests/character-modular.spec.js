const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { validateBytes } = require("gltf-validator");
const { test, expect } = require("@playwright/test");
const root = path.join(__dirname, "..");
const bodies = ["masc", "fem"];
// Every style in CATALOGUE (tools/character-preview/wardrobe.js), each top's _Inner panel, and the skin patches.
const names = ["Hair_Crop", "Hair_Ponytail", "Hair_Swept", "Hair_Parted", "Hair_Bob", "Hair_Curly",
  "Top_Breton", "Top_Camp", "Top_Polo", "Top_Sleeveless", "Top_Breton_Inner", "Top_Camp_Inner", "Top_Polo_Inner",
  "Top_Sleeveless_Inner", "Top_Default_Inner", "Outer_Overshirt", "Outer_Bomber", "Bottom_Shorts", "Bottom_Chinos",
  "Bottom_Skirt", "Shoes_Loafers", "Shoes_Sneakers", "Shoes_Boat", "Skin_Legs", "Skin_Ankles", "Skin_Thighs",
  "Skin_Shoulders"];

function decode(file) {
  const raw = fs.readFileSync(file);
  expect(raw.toString("ascii", 0, 4)).toBe("glTF");
  expect(raw.readUInt32LE(4)).toBe(2);
  expect(raw.readUInt32LE(8)).toBe(raw.length);
  const end = 20 + raw.readUInt32LE(12);
  return { raw, json: JSON.parse(raw.toString("utf8", 20, end)), data: raw.subarray(end + 8) };
}

function floatData({json, data}, index, components) {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView];
  expect(a.componentType).toBe(5126);
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  return data.subarray(start, start + a.count * components * 4);
}

function rig({json}) {
  const parents = new Map(json.nodes.flatMap((n, i) => (n.children || []).map(j => [j, i])));
  return json.skins[0].joints.map(i => {
    // glTF stores these as float32. The pack's quantizer writes each as the shortest decimal that reads back as the
    // same float32, so compare float32 values rather than the JSON text.
    const f32 = v => v && v.map(Math.fround);
    const {name, translation, rotation, scale} = json.nodes[i];
    return {name, translation: f32(translation), rotation: f32(rotation), scale: f32(scale), parent: json.nodes[parents.get(i)]?.name};
  });
}

test("modular packs match their manifest, foundation rigs and asset limits", async () => {
  const inventory = fs.readFileSync(path.join(root, "docs/ASSET_INVENTORY.md"), "utf8");
  const dir = path.join(root, "tools/character-preview/packs");
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  for (const body of bodies) {
    const pack = decode(path.join(dir, "wardrobe-" + body + "-1.glb"));
    const base = decode(path.join(root, "assets/models/characters/body-" + body + "-1.glb"));
    const {json, raw} = pack;
    const sha = crypto.createHash("sha256").update(raw).digest("hex");
    expect(manifest[body]).toMatchObject({sha256:sha,bytes:raw.length});
    expect(inventory).toContain(sha);
    expect(raw.length).toBeLessThanOrEqual(180_000);
    const {issues} = await validateBytes(raw, {uri:"wardrobe-" + body + "-1.glb"});
    expect(issues).toMatchObject({numErrors:0, numWarnings:0});
    expect(base.raw.length).toBeLessThanOrEqual(205_000);
    // Garment normals are bytes (KHR_mesh_quantization, which r128's GLTFLoader decodes); nothing else is allowed.
    for (const key of ["extensionsUsed", "extensionsRequired"]) expect(json[key]).toEqual(["KHR_mesh_quantization"]);
    for (const key of ["images", "textures", "animations"]) expect(json[key] || []).toEqual([]);
    expect(json.buffers).toHaveLength(1);
    expect(json.buffers[0].uri).toBeUndefined();
    expect(json.skins).toHaveLength(1);
    expect(json.skins[0].joints).toHaveLength(19);
    expect(rig(pack)).toEqual(rig(base));
    expect(floatData(pack, json.skins[0].inverseBindMatrices, 16)).toEqual(floatData(base, base.json.skins[0].inverseBindMatrices, 16));
    expect(json.meshes.map(m => m.name).sort()).toEqual([...names].sort());
    for (const mesh of json.meshes) {
      expect(mesh.primitives).toHaveLength(1);
      const {attributes} = mesh.primitives[0];
      expect(attributes.JOINTS_1).toBeUndefined();
      expect(attributes.WEIGHTS_1).toBeUndefined();
      if (mesh.name.startsWith("Skin_")) {
        const values = floatData(pack, attributes.WEIGHTS_0, 4);
        let error = 0, minimum = 1;
        for (let i = 0; i < values.length; i += 16) {
          const w = [0, 4, 8, 12].map(j => values.readFloatLE(i + j));
          error = Math.max(error, Math.abs(w.reduce((a, b) => a + b, 0) - 1));
          minimum = Math.min(minimum, ...w);
        }
        expect(error).toBeLessThan(.00001);
        expect(minimum).toBeGreaterThanOrEqual(0);
      } else {
        // normalised bytes: every vertex's four weights sum to exactly 255
        const a = json.accessors[attributes.WEIGHTS_0], v = json.bufferViews[a.bufferView];
        expect([a.componentType, a.normalized]).toEqual([5121, true]);
        const start = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || 4;
        expect(stride, mesh.name + " weight stride").toBe(4);
        const bytes = pack.data.subarray(start, start + a.count * 4);
        const sums = new Set();
        for (let i = 0; i < bytes.length; i += 4) sums.add(bytes[i] + bytes[i + 1] + bytes[i + 2] + bytes[i + 3]);
        expect([...sums], mesh.name + " weight sums").toEqual([255]);
      }
      if (mesh.name === "Shoes_Loafers") expect(json.accessors[attributes.POSITION].min[1]).toBeCloseTo(0, 6);
    }
  }
});


test("both modular wardrobes stay within draw budgets and release instance resources @webgl", async ({page}, info) => {
  await page.route("**/character-preview/preview.js", r => r.fulfill({contentType:"text/javascript", body:""}));
  await page.goto("/tools/character-preview/");
  const actual = await page.evaluate(async capture => {
    const {createAppearanceCache} = await import("/tools/character-preview/appearance.js");
    const {CATALOGUE} = await import("/tools/character-preview/wardrobe.js");
    const choices = slot => ["default", ...Object.keys(CATALOGUE[slot])];
    const loader = new THREE.GLTFLoader();
    let packRequests = 0;
    const cache = createAppearanceCache(url => {
      if (url.includes("/packs/")) packRequests++;
      return loader.loadAsync(url);
    });
    const renderer = new THREE.WebGLRenderer({antialias:true, preserveDrawingBuffer:capture});
    renderer.setSize(160, 180);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 160/180, .01, 20);
    camera.position.set(0, .95, 3.5);
    camera.lookAt(0, .9, 0);
    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(1, 3, 4);
    scene.add(light, new THREE.AmbientLight(0xffffff, .9));
    const draw = actor => {
      scene.add(actor.root);
      renderer.render(scene, camera);
      const {calls, triangles} = renderer.info.render;
      scene.remove(actor.root);
      return {calls, triangles};
    };
    const memory = () => [renderer.info.memory.geometries, renderer.info.memory.textures, renderer.info.programs.length];
    // The body skin by its material, as the Studio finds it: the loader may put the body (with its Blink morph) after
    // the garments, so it need not be the first skinned mesh.
    const bodySkin = (root, body) => {
      const surface = "Body_" + body[0].toUpperCase() + body.slice(1) + "Surface";
      let found = null;
      root.traverse(o => { if (o.isSkinnedMesh && o.material.name === surface) found = o; });
      return found;
    };
    renderer.outputEncoding = THREE.sRGBEncoding;
    scene.background = new THREE.Color(0x22343a).convertSRGBToLinear();
    const sheet = capture ? document.createElement("canvas") : null;
    const cellWidth = 225, cellHeight = 260;
    if (sheet) { sheet.width = 4*cellWidth; sheet.height = 2*cellHeight; }
    const context = sheet?.getContext("2d");
    const used = new Set();
    const results = [];
    for (const body of ["masc", "fem"]) {
      const ref = await cache.create({body}), actor = await cache.create({body});
      const baseDraw = draw(ref);
      const base = actor.root.getObjectByName("TopGarment");
      const skin = bodySkin(actor.root, body);
      const originalSkin = skin.geometry;
      const option = {hair:"crop", top:"breton", outer:"overshirt", bottom:"shorts", shoes:"loafers"};
      const loaded = await actor.setOutfit(option, {top:"teal", outer:"olive"});
      const jacket = actor.root.getObjectByName("Outer_Overshirt");
      if (!loaded || !jacket) throw new Error("Modular outfit did not load");
      const upper = actor.root.getObjectByName("Top_Breton_Inner");
      const foot = actor.root.getObjectByName("Shoes_Loafers");
      const masked = skin.geometry !== originalSkin && skin.material.name.includes("Body");
      const hidden = !base.visible && !actor.root.getObjectByName("Hair").visible && !actor.root.getObjectByName("BottomGarment").visible;
      const independent = base.skeleton !== ref.root.getObjectByName("TopGarment").skeleton &&
        jacket.skeleton === base.skeleton && foot.skeleton === base.skeleton && foot.skeleton.bones.length === 19;
      let restMin = Infinity;
      actor.root.updateMatrixWorld(true);
      const pos = foot.geometry.getAttribute("position");
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        foot.boneTransform(i, v);
        restMin = Math.min(restMin, v.y);
      }
      const drawPoses = {};
      for (const clip of ["Idle", "Walk", "Run", "Sit"]) {
        actor.play(clip);
        actor.update(.36);
        drawPoses[clip] = draw(actor);
      }
      // The closest jacket triangle to the right hand's socket, with the prototype's aim quaternions and Hand.R
      // socket offset.
      const aimClearanceOf = (who, mesh) => {
        const rig = mesh.skeleton;
        const right = name => rig.bones.find(bone => bone.name.replace(".", "") === name + "R");
        rig.pose();
        const upperRest = right("UpperArm").quaternion.clone(), foreRest = right("Forearm").quaternion.clone();
        who.play("Idle");
        who.update(.1);
        right("UpperArm").quaternion.copy(upperRest).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.48,0,0)));
        right("Forearm").quaternion.copy(foreRest).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-.08,0,0)));
        who.root.updateMatrixWorld(true);
        const socket = right("Hand").localToWorld(new THREE.Vector3(0,.06,.02));
        const meshPos = mesh.geometry.getAttribute("position"), mi = mesh.geometry.index.array;
        const triangle = new THREE.Triangle(), nearest = new THREE.Vector3();
        let clearance = Infinity;
        for (let i = 0; i < mi.length; i += 3) {
          for (const [j, out] of [triangle.a, triangle.b, triangle.c].entries()) {
            const k = mi[i + j];
            out.fromBufferAttribute(meshPos, k);
            mesh.boneTransform(k, out);
            mesh.localToWorld(out);
          }
          clearance = Math.min(clearance, triangle.closestPointToPoint(socket, nearest).distanceTo(socket));
        }
        return clearance;
      };
      const aimClearance = {overshirt: aimClearanceOf(actor, jacket)};
      const bomberActor = await cache.create({body});
      await bomberActor.setOutfit({outer:"bomber"});
      aimClearance.bomber = aimClearanceOf(bomberActor, bomberActor.root.getObjectByName("Outer_Bomber"));
      bomberActor.dispose();
      const idle = actor.mixer.clipAction(actor.clips.find(clip => clip.name === "Idle"));
      const walk = actor.mixer.clipAction(actor.clips.find(clip => clip.name === "Walk"));
      walk.reset().play().crossFadeFrom(idle,.18,false);
      actor.update(.09);
      const transition = draw(actor);
      walk.stop();

      await ref.setOutfit(option, {top:"terracotta", outer:"navy"});
      const refJacket = ref.root.getObjectByName("Outer_Overshirt");
      const shared = refJacket.geometry === jacket.geometry &&
        bodySkin(ref.root, body).geometry === skin.geometry;
      const tinted = !jacket.material.color.equals(refJacket.material.color) &&
        !upper.material.color.equals(ref.root.getObjectByName("Top_Breton_Inner").material.color) &&
        jacket.material !== refJacket.material;
      let disposed = 0;
      jacket.material.addEventListener("dispose", () => disposed++);
      let maxTriangles = 0, maxDraws = 0, combinations = 0;
      for (const hair of choices("hair")) for (const top of choices("top")) {
        for (const outer of choices("outer")) for (const bottom of choices("bottom")) {
          for (const shoes of choices("shoes")) {
            combinations++;
            await actor.setOutfit({hair, top, outer, bottom, shoes});
            let calls = 0, triangles = 0;
            actor.root.traverseVisible(mesh => {
              if (!mesh.isSkinnedMesh) return;
              used.add(mesh.geometry);
              calls++;
              triangles += mesh.geometry.index.count / 3;
            });
            maxTriangles = Math.max(maxTriangles, triangles);
            maxDraws = Math.max(maxDraws, calls);
            // Warm the 3A combinations once so the lifecycle test below, which wears them, compares steady-state
            // counts. Drawing all 1,680 would take minutes in CI's software renderer.
            const warm = {hair:["default", "crop", "ponytail"], top:["default", "breton"], outer:["default", "overshirt"],
              bottom:["default", "shorts"], shoes:["default", "loafers"]};
            if (Object.entries({hair, top, outer, bottom, shoes}).every(([slot, key]) => warm[slot].includes(key))) draw(actor);
          }
        }
      }
      const steady = memory();
      const geometryBytes = [...used].reduce((sum, g) => sum + g.index.array.byteLength +
        Object.values(g.attributes).reduce((n,a) => n + a.array.byteLength, 0), 0);
      if (context) {
        await actor.setOutfit({ ...option, hair: body === "masc" ? "crop" : "ponytail" },
          body === "masc" ? {outer:"olive", bottom:"navy"} : {outer:"navy", bottom:"sand", shoes:"espresso"});
        const views = [["Idle",0,"Standing · front"],["Walk",-.62,"Walking · ¾"],
          ["Run",-Math.PI/2,"Running · side"],["Sit",Math.PI,"Sitting · rear"]];
        const y = body === "masc" ? 0 : cellHeight;
        for (const [i, [clip, angle, caption]] of views.entries()) {
          actor.root.rotation.y = angle;
          actor.play(clip);
          actor.update(.32);
          draw(actor);
          context.fillStyle = "#22343a";
          context.fillRect(i*cellWidth,y,cellWidth,cellHeight);
          context.drawImage(renderer.domElement,i*cellWidth+10,y+4,cellWidth-20,cellHeight-30);
          context.fillStyle = "#f2eee3";
          context.font = "14px sans-serif";
          context.fillText((body === "masc" ? "Masc" : "Fem") + " · " + caption,i*cellWidth+12,y+cellHeight-10);
        }
      }
      const cycles = [];
      for (let i = 0; i < 24; i++) {
        const temp = await cache.create({body});
        await temp.setOutfit({...option, hair:i % 2 ? "crop" : "ponytail"});
        draw(temp);
        temp.dispose();
        cycles.push(memory());
      }
      await actor.setOutfit({hair:"unknown", outer:"__proto__"});
      const restored = skin.geometry === originalSkin && base.visible && !actor.root.getObjectByName("Outer_Overshirt");
      await actor.setOutfit({outer:"overshirt"});
      const legacy = actor.root.getObjectByName("Top_Default_Inner");
      const legacyGeometry = legacy.geometry;
      actor.setShirtPalette("coral");
      const legacyTinted = legacy.geometry !== legacyGeometry && legacy.material.color.r > legacy.material.color.g;
      actor.setShirtPalette("default");
      const legacyRestored = legacy.geometry === legacyGeometry;
      actor.dispose();
      const retained = draw(ref);
      ref.dispose();
      results.push({body, baseDraw, drawPoses, retained, maxTriangles, maxDraws, steady, cycles,
        masked, hidden, independent, shared, tinted, disposed, restored, restMin, geometryBytes, legacyTinted, legacyRestored, aimClearance, transition,
        combinations});
    }
    cache.dispose();
    const final = memory(), error = renderer.getContext().getError();
    renderer.dispose();
    return {packRequests, results, final, error, sheet: sheet?.toDataURL("image/jpeg",.88)};
  }, Boolean(process.env.CHAR_MODULAR_OUTPUT));
  const {sheet, ...metrics} = actual;
  if (sheet) fs.writeFileSync(path.join(process.env.CHAR_MODULAR_OUTPUT, "modular-outfits.jpg"), Buffer.from(sheet.split(",")[1], "base64"));
  await info.attach("modular-metrics", {body:Buffer.from(JSON.stringify(metrics,null,2)), contentType:"application/json"});
  if (process.env.CHAR_MODULAR_OUTPUT) fs.writeFileSync(path.join(process.env.CHAR_MODULAR_OUTPUT,"runtime.json"), JSON.stringify(metrics,null,2));
  expect(actual.error).toBe(0);
  expect(actual.packRequests).toBe(2);
  for (const row of actual.results) {
    expect(row).toMatchObject({masked:true, hidden:true, independent:true, shared:true, tinted:true, restored:true, disposed:1, legacyTinted:true, legacyRestored:true});
    expect(row.aimClearance.overshirt).toBeGreaterThanOrEqual(.035);
    expect(row.aimClearance.bomber).toBeGreaterThanOrEqual(.035);
    expect(row.transition).toEqual(row.drawPoses.Idle);
    expect(row.restMin).toBeGreaterThanOrEqual(-.005);
    expect(row.restMin).toBeLessThanOrEqual(.015);
    expect(row.maxTriangles).toBeLessThanOrEqual(3200);
    expect(row.maxDraws).toBeLessThanOrEqual(7);
    expect(row.combinations).toBe(7 * 5 * 3 * 4 * 4);
    for (const pose of Object.values(row.drawPoses)) {
      expect(pose.calls).toBe(7);
      expect(pose.triangles).toBeLessThanOrEqual(3200);
    }
    expect(row.retained).toEqual(row.drawPoses.Idle);
    expect(row.cycles).toHaveLength(24);
    expect(row.cycles.every(counts => counts.every((n,i) => n === row.steady[i]))).toBe(true);
  }
  expect(actual.final).toEqual([0,0,0]);
});


test("Character Studio swaps wardrobes and shows a foundation when its pack is missing @webgl", async ({page}) => {
  test.setTimeout(120000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({width:800, height:780});
  await page.goto("/tools/character-preview/");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByText("Modular wardrobe", {exact:true}).click();
  // One colour menu beside each slot. It colours a foundation piece too, so only Outerwear's is off, while none is worn.
  for (const name of ["Hair", "Top", "Bottom", "Footwear"]) await expect(page.getByLabel(`${name} color`)).toBeEnabled();
  await expect(page.getByLabel("Outerwear color")).toBeDisabled();
  await page.locator("[data-slot=top]").selectOption("polo");
  await expect(page.getByLabel("Top color")).toBeEnabled();
  await page.getByLabel("Top color").selectOption("navy");
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.locator("[data-slot=top]").selectOption("default");
  await expect(page.getByLabel("Top color")).toBeEnabled();
  await expect(page.getByLabel("Top color")).toHaveValue("navy");
  await page.locator("[data-slot=hair]").selectOption("crop");
  await page.locator("[data-slot=top]").selectOption("breton");
  await page.locator("[data-slot=outer]").selectOption("overshirt");
  await expect(page.getByLabel("Outerwear color")).toBeEnabled();
  await page.locator("[data-slot=bottom]").selectOption("shorts");
  await page.locator("[data-slot=shoes]").selectOption("loafers");
  await expect(page.getByRole("status")).toHaveText("Ready");
  if (process.env.CHAR_MODULAR_OUTPUT) {
    await page.locator("#view").selectOption("three-quarter");
    await page.screenshot({path:path.join(process.env.CHAR_MODULAR_OUTPUT, "studio-masc.jpg"), type:"jpeg", quality:89, fullPage:true});
    await page.locator("#body").selectOption("fem");
    await page.locator("[data-slot=hair]").selectOption("ponytail");
    await page.locator("#motion").selectOption("Sit");
    await expect(page.getByRole("status")).toHaveText("Ready");
    await page.screenshot({path:path.join(process.env.CHAR_MODULAR_OUTPUT, "studio-fem.jpg"), type:"jpeg", quality:89, fullPage:true});
  }
  await page.setViewportSize({width:390, height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole("button", {name:"Close preview"}).click();
  await expect(page.getByRole("status")).toHaveText("Preview closed. Reference still active.");
  await page.getByRole("button", {name:"Reopen preview"}).click();
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.route("**/packs/*.glb", r => r.fulfill({status:404}));
  await page.reload();
  await expect(page.getByRole("status")).toHaveText("Ready");
  await page.getByText("Modular wardrobe", {exact:true}).click();
  await page.locator("[data-slot=hair]").selectOption("crop");
  await expect(page.getByRole("status")).toHaveText("Modular pack unavailable. Showing the foundation.");
  expect(errors).toEqual([]);
});
