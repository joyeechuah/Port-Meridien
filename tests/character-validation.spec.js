// Structural regression checks for the modular wardrobe. They read the shipped GLBs and the runtime
// builder, discover styles from the catalogue, and compare every combination with an independent oracle.
// The Blender harness (tools/blender/validate_wardrobe.py) covers animated clipping; this file also checks
// that its committed results still describe the shipped assets and agree with three.js skinning.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { test, expect } = require("@playwright/test");
const root = path.join(__dirname, "..");
const rules = JSON.parse(fs.readFileSync(path.join(root, "tools/blender/wardrobe_validation_rules.json"), "utf8"));
const resultsFile = path.join(root, "docs/character-validation/results.json");

function glb(rel) {
  const raw = fs.readFileSync(path.join(root, rel));
  const end = 20 + raw.readUInt32LE(12);
  return { raw, json: JSON.parse(raw.toString("utf8", 20, end)), sha: crypto.createHash("sha256").update(raw).digest("hex") };
}

// Integer accessor values (JOINTS_0 carries no min/max in these files).
function accessorValues({ raw, json }, index) {
  const a = json.accessors[index], view = json.bufferViews[a.bufferView];
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const size = { 5121: 1, 5123: 2, 5125: 4 }[a.componentType];
  const binStart = 20 + raw.readUInt32LE(12) + 8;
  const start = binStart + (view.byteOffset || 0) + (a.byteOffset || 0), stride = view.byteStride || width * size;
  const read = { 1: "readUInt8", 2: "readUInt16LE", 4: "readUInt32LE" }[size];
  const out = [];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < width; k++) out.push(raw[read](start + i * stride + k * size));
  return out;
}

function layout({ json }, prim) {
  return Object.fromEntries(Object.entries(prim.attributes).sort().map(([k, i]) => {
    const a = json.accessors[i];
    return [k, [a.componentType, a.type, !!a.normalized]];
  }));
}

test("pack meshes share the foundation's attribute formats, rig and slot names", () => {
  for (const body of rules.bodies) {
    const found = glb(rules.foundation.replace("{body}", body)), pack = glb(rules.pack.replace("{body}", body));
    const skin = found.json.meshes.find(m => /^Body_/.test(m.name));
    const skinLayout = layout(found, skin.primitives[0]);
    const nodes = pack.json.nodes;
    const joints = pack.json.skins[0].joints.map(i => nodes[i].name);
    expect(joints).toEqual(found.json.skins[0].joints.map(i => found.json.nodes[i].name));
    for (const mesh of pack.json.meshes) {
      const slot = Object.entries(rules.slots.prefixes).find(([prefix]) => mesh.name.startsWith(prefix));
      expect(slot, `${body} ${mesh.name} has a slot prefix`).toBeTruthy();
      expect(mesh.primitives, `${body} ${mesh.name}`).toHaveLength(1);
      // skinMask concatenates patch arrays onto the skin arrays: their formats must match exactly. Garments keep float
      // positions and the skin's joint format, and store normals, colours and weights as normalised bytes
      // (tools/blender/glb_quantize.py), which wardrobe.js turns back into floats when the pack loads.
      const expected = mesh.name.startsWith("Skin_") ? skinLayout : { ...skinLayout,
        COLOR_0: [5121, "VEC3", true], NORMAL: [5120, "VEC3", true], WEIGHTS_0: [5121, "VEC4", true] };
      expect(layout(pack, mesh.primitives[0]), `${body} ${mesh.name} attribute formats`).toEqual(expected);
      const used = Math.max(...accessorValues(pack, mesh.primitives[0].attributes.JOINTS_0));
      expect(used, `${body} ${mesh.name} joint indices`).toBeLessThan(joints.length);
    }
  }
});

test("the committed Blender validation results describe the shipped assets and have no open failures", () => {
  const results = JSON.parse(fs.readFileSync(resultsFile, "utf8"));
  expect(results.quick).toBe(false);
  // Hashed with LF line endings, so a Windows checkout (core.autocrlf) and Linux CI agree.
  const rulesText = fs.readFileSync(path.join(root, "tools/blender/wardrobe_validation_rules.json"), "utf8").replace(/\r\n/g, "\n");
  expect(results.rules_sha256).toBe(crypto.createHash("sha256").update(rulesText).digest("hex"));
  expect(Object.keys(results.bodies).sort()).toEqual([...rules.bodies].sort());
  for (const [body, r] of Object.entries(results.bodies)) {
    for (const [rel, sha] of Object.values(r.assets)) expect(glb(rel).sha, `${rel}: re-run tools/blender/validate_wardrobe.py`).toBe(sha);
    expect(r.failures, `${body} open validation failures`).toEqual([]);
    expect(Object.values(results.fixtures).every(Boolean)).toBe(true);
    expect(Object.values(r.asset_fixtures).every(f => f.detected)).toBe(true);
    for (const pair of r.pairs.filter(p => p.kind === "contain")) expect(pair.probes, `${body} ${pair.id} probes`).toBeGreaterThan(0);
  }
  // Every reviewed exception is still needed, says why, and names a class.
  for (const e of rules.known.entries) {
    expect(["hidden", "authored", "defect"], `${e.body} ${e.id}`).toContain(e.class);
    expect(e.reason.length, `${e.body} ${e.id} reason`).toBeGreaterThan(20);
    const pair = results.bodies[e.body].pairs.find(p => p.id === e.id);
    expect(pair?.checks?.[e.check], `${e.body} ${e.id} ${e.check}`).toBe("known");
  }
});

test("every catalogue combination shows the right slots, skin variant, rig and palette ownership", async ({ page }) => {
  test.setTimeout(240_000);
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const report = await page.evaluate(async rules => {
    const { createAppearanceCache } = await import("/tools/character-preview/appearance.js");
    const { CATALOGUE, COASTAL_COLORS } = await import("/tools/character-preview/wardrobe.js");
    const loader = new THREE.GLTFLoader();
    const cache = createAppearanceCache(url => loader.loadAsync(url));
    const packs = {};
    const problems = [];
    const foundationNames = rules.slots.foundation;
    const originalOf = Object.fromEntries(Object.entries(foundationNames).map(([name, slot]) => [slot, name]));
    const isBody = mesh => mesh.isSkinnedMesh && /^Body_(Masc|Fem)Surface$/.test(mesh.material.name);
    const bodyOf = actor => {
      const found = [];
      actor.root.traverse(o => { if (isBody(o)) found.push(o); });
      return found;
    };
    const slots = Object.keys(CATALOGUE);
    const combos = slots.reduce((acc, slot) => acc.flatMap(c => ["default", ...Object.keys(CATALOGUE[slot])].map(k => ({ ...c, [slot]: k }))), [{}]);
    let checked = 0;
    for (const body of rules.bodies) {
      const actor = await cache.create({ body }), other = await cache.create({ body });
      const pack = packs[body] = await loader.loadAsync("/" + rules.pack.replace("{body}", body));
      const packMesh = name => pack.scene.getObjectByName(name);
      const [skin, ...extra] = bodyOf(actor);
      if (!skin || extra.length) problems.push(`${body}: expected one body skin mesh by material, found ${extra.length + !!skin}`);
      const base = skin.geometry, basePos = base.getAttribute("position"), baseTris = base.index.count / 3;
      const bind = actor.root.getObjectByName("TopGarment").bindMatrix;
      // Predicted arm removal for each outer style from the rules, and its bone ownership.
      const bones = skin.skeleton.bones.map(b => b.name), si = base.getAttribute("skinIndex"), sw = base.getAttribute("skinWeight");
      const maskedBy = {};
      for (const [outer, mask] of Object.entries(rules.arm_masks)) {
        if (outer === "_about") continue;
        const masked = maskedBy[outer] = [];
        for (let t = 0; t < base.index.count; t += 3) {
          const vs = [0, 1, 2].map(k => base.index.getX(t + k));
          if (vs.every(i => Math.abs(basePos.getX(i)) > mask.abs_x_above && basePos.getY(i) >= mask.y_from && basePos.getY(i) < mask.y_below)) masked.push(vs);
        }
        for (const vs of masked) for (const i of vs) for (let k = 0; k < 4; k++) {
          const component = (attr, n) => [attr.getX, attr.getY, attr.getZ, attr.getW][k].call(attr, n);
          const bone = bones[component(si, i)];
          if (component(sw, i) > 0 && !/^(UpperArm|Forearm|Hand|Shoulder)\.?[LR]$/.test(bone)) problems.push(`${body}: ${outer} masked vertex ${i} follows ${bone}`);
        }
        if (!masked.length) problems.push(`${body}: ${outer} arm mask selects nothing`);
      }
      for (const combo of combos) {
        await actor.setOutfit(combo);
        checked++;
        const tag = `${body} ${JSON.stringify(combo)}`;
        const chosen = Object.fromEntries(slots.filter(s => combo[s] !== "default").map(s => [s, CATALOGUE[s][combo[s]]]));
        const expected = new Set();
        for (const slot of slots) {
          let style = chosen[slot];
          if (slot === "top" && chosen.outer) style = chosen.top ? chosen.top + rules.slots.inner_suffix : rules.slots.default_inner;
          if (style) expected.add(style);
          else if (originalOf[slot]) expected.add(originalOf[slot]);
        }
        const visible = new Set(), meshes = [];
        actor.root.traverseVisible(o => { if (o.isSkinnedMesh && !isBody(o) && !/FaceDetails/.test(o.material.name)) { visible.add(o.name); meshes.push(o); } });
        const missing = [...expected].filter(n => !visible.has(n)), surplus = [...visible].filter(n => !expected.has(n));
        if (missing.length || surplus.length) problems.push(`${tag}: missing ${missing} surplus ${surplus}`);
        for (const m of meshes) {
          if (m.skeleton !== skin.skeleton) problems.push(`${tag}: ${m.name} is not on the instance rig`);
          if (!m.bindMatrix.equals(bind)) problems.push(`${tag}: ${m.name} bind matrix differs`);
        }
        // Skin variant: arm faces removed only under outerwear, and every patch whose worn_with lists hold, in rules
        // order, appended to the skin. A top under outerwear counts as its _Inner style, and None is no outerwear.
        const wornIn = slot => [...expected].find(n => (n.endsWith(rules.slots.inner_suffix) ? "top" : rules.slots.prefixes[Object.keys(rules.slots.prefixes).find(p => n.startsWith(p))] || foundationNames[n]) === slot) || "None";
        const patchNames = Object.entries(rules.worn_with.patches).filter(([name, need]) => name !== "_about" &&
          Object.entries(need).every(([slot, names]) => names.includes(wornIn(slot)))).map(([name]) => name);
        const patches = patchNames.map(packMesh);
        const g = skin.geometry;
        const wantTris = baseTris - (chosen.outer ? maskedBy[chosen.outer].length : 0) + patches.reduce((n, p) => n + p.geometry.index.count / 3, 0);
        if (g.index.count / 3 !== wantTris) problems.push(`${tag}: skin has ${g.index.count / 3} triangles, expected ${wantTris}`);
        if ((g === base) !== (!chosen.outer && !patches.length)) problems.push(`${tag}: skin geometry variant`);
        if (patches.length) {
          const gp = g.getAttribute("position");
          for (const name of ["position", "normal", "color", "skinIndex", "skinWeight"]) {
            const a = g.getAttribute(name), b = base.getAttribute(name);
            if (a.array.constructor !== b.array.constructor || a.itemSize !== b.itemSize || a.normalized !== b.normalized) problems.push(`${tag}: ${name} format changed`);
          }
          let k = basePos.count;
          patches.forEach((patch, n) => {
            const pp = patch.geometry.getAttribute("position");
            for (const i of [0, pp.count - 1]) if (Math.abs(gp.getY(k + i) - pp.getY(i)) > 1e-6) problems.push(`${tag}: ${patchNames[n]} not appended to the skin`);
            k += pp.count;
          });
          if (k !== gp.count) problems.push(`${tag}: skin has ${gp.count - k} vertices beyond its patches`);
        }
        // Exposed band between the lowest visible bottom hem and the shoe top must be skin.
        const minY = m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.min.y; };
        const maxY = m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y; };
        const bottom = meshes.find(m => m.name === (chosen.bottom || originalOf.bottom)), shoe = meshes.find(m => m.name === (chosen.shoes || originalOf.shoes));
        const hem = minY(bottom), top = maxY(shoe);
        if (hem > top + .001) {
          if (!patches.some(p => minY(p) <= top && maxY(p) >= hem)) problems.push(`${tag}: ${(hem - top).toFixed(3)} m of leg between ${bottom.name} and ${shoe.name} has no skin`);
        }
      }
      // Garment and palette independence on the full layered outfit.
      const full = Object.fromEntries(slots.map(s => [s, Object.keys(CATALOGUE[s])[0]]));
      const colors = Object.keys(COASTAL_COLORS);
      await actor.setOutfit(full, Object.fromEntries(slots.map((s, i) => [s, colors[i % colors.length]])));
      await other.setOutfit(full, Object.fromEntries(slots.map((s, i) => [s, colors[(i + 3) % colors.length]])));
      const shown = a => { const out = {}; a.root.traverseVisible(o => { if (o.isSkinnedMesh && !isBody(o) && !/FaceDetails/.test(o.material.name)) out[o.name] = o; }); return out; };
      const A = shown(actor), B = shown(other);
      for (const name of Object.keys(A)) {
        if (!B[name]) continue;
        if (A[name].material === B[name].material) problems.push(`${body}: ${name} shares a material across instances`);
        if (A[name].geometry !== B[name].geometry) problems.push(`${body}: ${name} geometry is not shared`);
        if (name !== "Top_Default_Inner" && A[name].material.color.equals(B[name].material.color)) problems.push(`${body}: ${name} colours did not diverge`);
      }
      const before = Object.fromEntries(Object.entries(B).map(([n, m]) => [n, m.material.color.clone()]));
      actor.setShirtPalette("coral");
      await actor.setOutfit(full, { hair: colors[1] });
      for (const [n, m] of Object.entries(B)) if (!m.material.color.equals(before[n])) problems.push(`${body}: ${n} on the other instance changed`);
      actor.dispose();
      other.dispose();
    }
    for (const p of Object.values(packs)) p.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
    cache.dispose();
    return { problems, checked, combos: combos.length };
  }, rules);
  test.info().annotations.push({ type: "combinations", description: `${report.checked} (${report.combos} per body)` });
  expect(report.problems).toEqual([]);
  expect(report.checked).toBe(report.combos * rules.bodies.length);
  expect(report.combos).toBeGreaterThanOrEqual(48);
});

test("three.js skinning matches the Blender-evaluated probe positions in clips, crossfades and aim", async ({ page }) => {
  const results = JSON.parse(fs.readFileSync(resultsFile, "utf8"));
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const worst = await page.evaluate(async ({ rules, probes }) => {
    const loader = new THREE.GLTFLoader();
    // Read the garments' byte attributes as the game does: wardrobe.js turns them into floats when a pack loads.
    const { dequantize } = await import("/tools/character-preview/wardrobe.js");
    // GLTFLoader strips dots from node names (UpperArm.R -> UpperArmR), as the game's rig sees them.
    const aim = Object.fromEntries(Object.entries(rules.sampling.aim).filter(([k]) => k !== "_about")
      .map(([k, v]) => [THREE.PropertyBinding.sanitizeNodeName(k), v]));
    let worst = 0, count = 0;
    for (const [body, rows] of Object.entries(probes)) {
      const found = await loader.loadAsync("/" + rules.foundation.replace("{body}", body));
      const pack = await loader.loadAsync("/" + rules.pack.replace("{body}", body));
      pack.scene.traverse(o => { if (o.isSkinnedMesh) for (const name of ["normal", "color", "skinWeight"]) dequantize(o.geometry, name); });
      const clips = Object.fromEntries(found.animations.map(c => [c.name, c]));
      const scenes = [found.scene, pack.scene];
      const mixers = scenes.map(s => new THREE.AnimationMixer(s));
      const rest = scenes.map(s => { const q = {}; s.traverse(o => { if (o.isBone) q[o.name] = o.quaternion.clone(); }); return q; });
      for (const row of rows) {
        mixers.forEach((mixer, n) => {
          mixer.stopAllAction();
          const [a, ta, b, tb, w] = row.spec;
          const play = (name, t, weight) => { const act = mixer.clipAction(clips[name]); act.reset().play(); act.time = t; act.setEffectiveWeight(weight); };
          if (row.kind === "fade") { play(a, ta, 1 - w); play(b, tb, w); }
          else play(a, ta, 1);
          mixer.update(0);
          if (row.kind === "aim") scenes[n].traverse(o => {
            if (o.isBone && aim[o.name]) o.quaternion.copy(rest[n][o.name]).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...aim[o.name])));
          });
          scenes[n].updateMatrixWorld(true);
        });
        const mesh = found.scene.getObjectByName(row.mesh) || pack.scene.getObjectByName(row.mesh);
        const v = new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute("position"), row.vertex);
        mesh.boneTransform(row.vertex, v);
        v.applyMatrix4(mesh.matrixWorld);
        worst = Math.max(worst, v.distanceTo(new THREE.Vector3(...row.position)));
        count++;
      }
    }
    return { worst, count };
  }, { rules, probes: results.probes });
  test.info().annotations.push({ type: "skinning", description: `${worst.count} probes, worst ${(worst.worst * 1000).toFixed(3)} mm` });
  expect(worst.count).toBeGreaterThan(50);
  expect(worst.worst).toBeLessThan(.0005);
});

// Sit: the kneecap (Skin_Legs ring ~y 0.535) must not poke ahead of the coastal skirt's front hem. The hem is
// skinned only to the thighs and stops above the knee, so without Shin weight on the front the kneecap leads by
// ~75 mm in Sit while chinos (knee-weighted like the body) stay covered.
test("in Sit the skirt covers the kneecap; chinos still do", async ({ page }) => {
  await page.route("**/character-preview/preview.js", r => r.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto("/tools/character-preview/");
  const report = await page.evaluate(async () => {
    const { createAppearanceCache } = await import("/tools/character-preview/appearance.js");
    const { dequantize } = await import("/tools/character-preview/wardrobe.js");
    const loader = new THREE.GLTFLoader();
    const cache = createAppearanceCache(url => loader.loadAsync(url));
    const out = [];
    for (const body of ["fem", "masc"]) {
      const pack = await loader.loadAsync(`/tools/character-preview/packs/wardrobe-${body}-1.glb`);
      pack.scene.traverse(o => { if (o.isSkinnedMesh) for (const n of ["normal", "color", "skinWeight"]) dequantize(o.geometry, n); });
      const patchLegs = pack.scene.getObjectByName("Skin_Legs");
      const nPatch = patchLegs.geometry.getAttribute("position").count;
      for (const bottom of ["skirt", "chinos"]) {
        const actor = await cache.create({ body });
        await actor.setOutfit({ bottom, shoes: "sneakers" });
        actor.play("Sit");
        actor.update(0);
        actor.root.updateMatrixWorld(true);
        const cloth = actor.root.getObjectByName(bottom === "skirt" ? "Bottom_Skirt" : "Bottom_Chinos");
        let bodyMesh = null;
        actor.root.traverse(o => { if (o.isSkinnedMesh && /^Body_/.test(o.material?.name || "")) bodyMesh = o; });
        const v = new THREE.Vector3();
        const posed = (mesh, i) => {
          v.fromBufferAttribute(mesh.geometry.getAttribute("position"), i);
          mesh.boneTransform(i, v);
          return v.clone();
        };
        // With the skirt (or shorts), Skin_Legs is appended onto the body skin — last nPatch verts.
        // Chinos cover the knees themselves; use the trousers' own front knee band as the cloth probe, and
        // Skin_Legs from the pack bound through the actor for a comparable kneecap when the patch is absent.
        const pos = bodyMesh.geometry.getAttribute("position");
        let kneeI = -1, kneeZ = -Infinity, kneeSrc = bodyMesh;
        if (bottom === "skirt" && pos.count >= nPatch) {
          const start = pos.count - nPatch;
          for (let i = start; i < pos.count; i++) {
            const y = pos.getY(i), z = pos.getZ(i);
            if (y > 0.52 && y < 0.56 && z > kneeZ) { kneeZ = z; kneeI = i; }
          }
        } else {
          // Bind Skin_Legs onto the actor skeleton for a kneecap sample while wearing chinos.
          const sample = patchLegs.clone();
          sample.bind(bodyMesh.skeleton, bodyMesh.bindMatrix);
          sample.updateMatrixWorld(true);
          kneeSrc = sample;
          const pp = sample.geometry.getAttribute("position");
          for (let i = 0; i < pp.count; i++) {
            const y = pp.getY(i), z = pp.getZ(i);
            if (y > 0.52 && y < 0.56 && z > kneeZ) { kneeZ = z; kneeI = i; }
          }
        }
        if (kneeI < 0) { out.push({ body, bottom, error: "no kneecap vert" }); actor.dispose(); continue; }
        const knee = posed(kneeSrc, kneeI);
        const gp = cloth.geometry.getAttribute("position");
        let hemZ = -Infinity;
        for (let i = 0; i < gp.count; i++) {
          const p = posed(cloth, i);
          if (Math.abs(p.x - knee.x) < 0.14 && Math.abs(p.y - knee.y) < 0.10 && p.z > hemZ) hemZ = p.z;
        }
        if (!Number.isFinite(hemZ) || hemZ === -Infinity) {
          for (let i = 0; i < gp.count; i++) {
            const p = posed(cloth, i);
            if (p.y < 0.72 && p.z > hemZ) hemZ = p.z;
          }
        }
        out.push({
          body, bottom, kneeI,
          lead: +(knee.z - hemZ).toFixed(4),
          knee: [+knee.x.toFixed(3), +knee.y.toFixed(3), +knee.z.toFixed(3)],
          hemZ: +hemZ.toFixed(3),
        });
        actor.dispose();
      }
    }
    cache.dispose();
    return out;
  });
  test.info().annotations.push({ type: "skirt-sit", description: JSON.stringify(report) });
  for (const row of report) {
    expect(row.error, `${row.body} ${row.bottom}`).toBeUndefined();
    // Kneecap may sit slightly proud of cloth (~a few mm) but not dozens of mm through the front.
    expect(row.lead, `${row.body} ${row.bottom} kneecap ${row.lead} m ahead of cloth`).toBeLessThanOrEqual(0.008);
  }
});
