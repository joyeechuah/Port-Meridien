const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const root = path.resolve(__dirname, "..");
const files = ["humanoid-proto-1", "body-masc-1", "body-fem-1"];
const assets = files.map(name => "/assets/models/characters/" + name + ".glb");
const names = ["Prototype", "Body_Masc", "Body_Fem"];

async function openPreview(page) {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const core = fs.readFileSync(path.join(root, "js/core.js"), "utf8");
  const three = html.match(/<script src="vendor\/three\.min\.js" integrity="[^"]+"><\/script>/)[0]
    .replace('src="vendor/', 'src="/vendor/');
  const loader = core.match(/MODEL_LOADER=\{src:"([^"]+)",sri:"([^"]+)"/);
  await page.route("**/character-foundation-preview", route => route.fulfill({
    contentType: "text/html",
    body: [
      '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; object-src \'none\'; base-uri \'none\'">',
      three, '<script src="/' + loader[1] + '" integrity="' + loader[2] + '"></script>',
    ].join("\n"),
  }));
  await page.goto("/character-foundation-preview");
}

test("Character Foundation rigs render and cross-fade through the real r128 GLTFLoader @webgl", async ({ page }, info) => {
  await openPreview(page);
  const result = await page.evaluate(async ({ assets, names, previews }) => {
    const T = THREE;
    const loader = new T.GLTFLoader();
    const gltfs = await Promise.all(assets.map(url => loader.loadAsync(url)));
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.17;
    renderer.setSize(300, 310);
    const scene = new T.Scene();
    scene.background = new T.Color(0x243337);
    scene.add(new T.HemisphereLight(0xf4f4fc, 0x93aaab, 1.35));
    const light = (color, intensity, x, y, z) => {
      const key = new T.DirectionalLight(color, intensity);
      key.position.set(x, y, z);
      scene.add(key);
    };
    light(0xffe8d4, 2.0, -2.4, 4, 4);
    light(0xdfeefa, 1.05, 3, 1.5, 2);
    light(0xcbe7fb, 1.95, 1, 3, -4);
    const ground = new T.Mesh(new T.PlaneGeometry(100, 100),
      new T.MeshStandardMaterial({ color: 0x354649, roughness: .95 }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const seat = new T.Mesh(new T.BoxGeometry(.68, .07, .34),
      new T.MeshStandardMaterial({ color: 0x566765, roughness: .9 }));
    scene.add(seat);
    const cam = new T.PerspectiveCamera(30, 300 / 310, .02, 20);
    const checks = [];
    const sheets = [];
    const point = new T.Vector3();

    function bounds(meshes) {
      const box = new T.Box3();
      for (const mesh of meshes) {
        const p = mesh.geometry.getAttribute("position");
        for (let index = 0; index < p.count; index++) {
          point.fromBufferAttribute(p, index);
          mesh.boneTransform(index, point);
          point.applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(point);
        }
      }
      return [box.min.toArray(), box.max.toArray()];
    }

    const poses = [
      ["Front", "", 0, 0], ["Profile", "", 0, 90], ["Rear", "", 0, 180], ["Three-quarter", "Idle", .42, 32],
      ["Face", "", 0, 14, true], ["Walk", "Walk", .22, 34], ["Run", "Run", .19, 56], ["Seated", "Sit", .48, 56],
    ];
    for (let i = 0; i < gltfs.length; i++) {
      const { scene: model, animations } = gltfs[i];
      scene.add(model);
      const meshes = [];
      model.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
      const bones = meshes[0].skeleton.bones;
      const mixer = new T.AnimationMixer(model);
      const actions = Object.fromEntries(animations.map(clip => [clip.name, mixer.clipAction(clip)]));
      const update = () => model.updateMatrixWorld(true);
      function pose(name, time) {
        mixer.stopAllAction();
        for (const m of meshes) m.skeleton.pose();
        if (name) {
          actions[name].reset().play();
          mixer.setTime(time);
        }
        update();
      }
      pose("", 0);
      const rest = bounds(meshes);
      const rig = bones.map(b => [b.name, b.position.toArray(), b.quaternion.toArray(), b.scale.toArray()]);
      const hand = bones.find(b => /^Hand\.?R$/.test(b.name));
      const arm = bones.find(b => /^UpperArm\.?R$/.test(b.name));
      const forearm = bones.find(b => /^Forearm\.?R$/.test(b.name));
      const socket = new T.Object3D();
      socket.position.set(0, .06, .02);
      socket.rotation.set(-Math.PI / 2, 0, 0);
      hand.add(socket);
      const handRest = socket.getWorldPosition(new T.Vector3());
      arm.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(-1.48, 0, 0)));
      forearm.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(-.08, 0, 0)));
      update();
      const aimY = socket.getWorldPosition(new T.Vector3()).y;
      const aimTravel = handRest.distanceTo(socket.getWorldPosition(new T.Vector3()));
      const feet = meshes.filter(m => m.name === "Footwear");
      const sampled = Object.fromEntries(Object.entries(actions).map(([name, action]) => [name,
        Array.from({ length: 24 }, (_, t) => {
          pose(name, action.getClip().duration * t / 24);
          return bounds(feet)[0][1];
        }),
      ]));
      const crossFade = [];
      for (const [a, b] of [["Idle", "Walk"], ["Walk", "Run"], ["Run", "Sit"], ["Sit", "Idle"]]) {
        pose(a, .13);
        actions[b].reset().play();
        actions[a].crossFadeTo(actions[b], .18, false);
        const h = [];
        for (let t = 0; t < 12; t++) {
          mixer.update(1 / 60);
          update();
          h.push(hand.getWorldPosition(new T.Vector3()).toArray());
        }
        crossFade.push(Math.max(...h.slice(1).map((v, k) => Math.hypot(...v.map((x, j) => x - h[k][j])))));
      }
      pose("", 0);
      seat.visible = false;
      cam.position.set(0, 1.0, 3.55);
      cam.lookAt(0, .89, 0);
      ground.visible = false;
      renderer.render(scene, cam);
      const drawCalls = renderer.info.render.calls;
      ground.visible = true;
      checks.push({ rest, rig, drawCalls, aimY, aimTravel, sampled, crossFade,
        clips: Object.fromEntries(animations.map(c => [c.name, c.duration])) });

      if (previews) {
        const sheet = document.createElement("canvas");
        sheet.width = 1200;
        sheet.height = 724;
        const ctx = sheet.getContext("2d");
        ctx.fillStyle = "#162225";
        ctx.fillRect(0, 0, sheet.width, sheet.height);
        ctx.fillStyle = "#f1eee5";
        ctx.font = "600 26px Segoe UI";
        ctx.fillText(names[i], 18, 39);
        ctx.fillStyle = "#a9b9ba";
        ctx.font = "15px Segoe UI";
        ctx.fillText("Port Meridien / Character Foundation", 18, 62);
        for (const [cell, [label, animation, time, angle, face]] of poses.entries()) {
          pose(animation, time);
          const yaw = angle * Math.PI / 180;
          const distance = face ? .60 : 3.63;
          const targetY = face ? 1.620 : .85;
          cam.position.set(Math.sin(yaw) * distance, targetY + (face ? .012 : .095), Math.cos(yaw) * distance);
          cam.lookAt(0, targetY, face ? .016 : 0);
          // The seat in this reference is a visual fixture on the clip's
          // authored surface. The game uses its own bench and helm offsets.
          seat.visible = animation === "Sit";
          ground.position.y = seat.visible ? -.39 : -.0005;
          seat.position.set(0, .417, -.088);
          renderer.render(scene, cam);
          const x = cell % 4 * 300, y = 76 + Math.floor(cell / 4) * 322;
          ctx.drawImage(renderer.domElement, x, y, 300, 310);
          ctx.fillStyle = "#142123";
          ctx.fillRect(x + 9, y + 279, ctx.measureText(label).width + 19, 22);
          ctx.fillStyle = "#f1eee5";
          ctx.font = "15px Segoe UI";
          ctx.fillText(label, x + 18, y + 295);
        }
        sheets.push(sheet.toDataURL("image/png").split(",")[1]);
      }
      scene.remove(model);
    }
    const error = renderer.getContext().getError();
    renderer.dispose();
    return { rev: T.REVISION, checks, sheets, error };
  }, { assets, names, previews: Boolean(process.env.CHAR_FOUNDATION_PREVIEWS) });

  if (process.env.CHAR_FOUNDATION_PREVIEWS) {
    fs.mkdirSync(process.env.CHAR_FOUNDATION_PREVIEWS, { recursive: true });
    fs.writeFileSync(path.join(process.env.CHAR_FOUNDATION_PREVIEWS, "rig-and-pose-measurements.json"), JSON.stringify(result.checks, null, 2));
    for (const [i, png] of result.sheets.entries()) {
      fs.writeFileSync(path.join(process.env.CHAR_FOUNDATION_PREVIEWS, files[i] + ".png"), Buffer.from(png, "base64"));
    }
  }
  await info.attach("rig-and-pose-measurements.json", {
    body: Buffer.from(JSON.stringify(result.checks, null, 2)), contentType: "application/json",
  });
  expect(result.rev).toBe("128");
  expect(result.error).toBe(0);
  const [prototype, ...foundation] = result.checks;
  for (const body of foundation) {
    expect(body.rig).toEqual(prototype.rig);
    expect(body.clips).toEqual(prototype.clips);
    expect(body.drawCalls).toBe(6);
    expect(body.rest[0][1]).toBeCloseTo(0, 5);
    expect(body.rest[1][1]).toBeGreaterThanOrEqual(1.74);
    expect(body.rest[1][1]).toBeLessThanOrEqual(1.76);
    expect(body.aimY).toBeCloseTo(prototype.aimY, 5);
    expect(body.aimTravel).toBeGreaterThan(.30);
    expect(Math.max(...body.crossFade)).toBeLessThan(.10);
    for (const name of ["Idle", "Walk"]) {
      expect(Math.min(...body.sampled[name])).toBeGreaterThanOrEqual(-.005);
      expect(Math.max(...body.sampled[name])).toBeLessThanOrEqual(.015);
    }
    expect(Math.min(...body.sampled.Run)).toBeGreaterThanOrEqual(-.005);
    expect(Math.max(...body.sampled.Run)).toBeGreaterThan(.07);
    expect(body.sampled.Sit[0]).toBeCloseTo(prototype.sampled.Sit[0], 2);
  }
});

// Review sheets for the base-character look pass: the Studio's straight-on views of each clip, where a wide stance
// and hidden hands show, and the face large enough to judge the eyes, nose and lips (open, and closed by the Blink
// morph when the body has one). Written only when CHAR_FOUNDATION_PREVIEWS names a directory.
test("Character Foundation look sheets @webgl", async ({ page }) => {
  test.skip(!process.env.CHAR_FOUNDATION_PREVIEWS, "set CHAR_FOUNDATION_PREVIEWS to write the sheets");
  await openPreview(page);
  const sheets = await page.evaluate(async ({ assets, names }) => {
    const T = THREE;
    const loader = new T.GLTFLoader();
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.17;
    const scene = new T.Scene();
    scene.background = new T.Color(0x243337);
    scene.add(new T.HemisphereLight(0xf4f4fc, 0x93aaab, 1.35));
    for (const [color, intensity, x, y, z] of [[0xffe8d4, 2.0, -2.4, 4, 4], [0xdfeefa, 1.05, 3, 1.5, 2], [0xcbe7fb, 1.95, 1, 3, -4]]) {
      const key = new T.DirectionalLight(color, intensity);
      key.position.set(x, y, z);
      scene.add(key);
    }
    const ground = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshStandardMaterial({ color: 0x354649, roughness: .95 }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const seat = new T.Mesh(new T.BoxGeometry(.68, .07, .34), new T.MeshStandardMaterial({ color: 0x566765, roughness: .9 }));
    seat.position.set(0, .417, -.088);
    scene.add(seat);
    const out = [];
    for (const [i, url] of assets.entries()) {
      const { scene: model, animations } = await loader.loadAsync(url);
      scene.add(model);
      const meshes = [];
      model.traverse(o => {
        if (!o.isSkinnedMesh) return;
        o.frustumCulled = false;
        meshes.push(o);
      });
      const mixer = new T.AnimationMixer(model);
      const blink = value => meshes.forEach(m => {
        const k = m.morphTargetDictionary?.Blink;
        if (k !== undefined) m.morphTargetInfluences[k] = value;
      });
      const hasBlink = meshes.some(m => m.morphTargetDictionary?.Blink !== undefined);
      function pose(name, time) {
        mixer.stopAllAction();
        for (const m of meshes) m.skeleton.pose();
        if (name) {
          const clip = animations.find(c => c.name === name);
          mixer.clipAction(clip).reset().play();
          mixer.setTime(clip.duration * time);
        }
        model.updateMatrixWorld(true);
      }
      const cells = [
        ["Idle front", "Idle", .25, 0], ["Walk front", "Walk", .25, 0], ["Walk front, passing", "Walk", .5, 0],
        ["Run front", "Run", .25, 0], ["Run side", "Run", .25, 90], ["Walk side", "Walk", .25, 90],
        ["Sit front", "Sit", .25, 0], ["Sit angled", "Sit", .25, 32],
      ];
      const cw = 300, ch = 360, face = 600;
      const sheet = document.createElement("canvas");
      sheet.width = cw * 4 + face;
      sheet.height = 70 + ch * 3;
      const ctx = sheet.getContext("2d");
      ctx.fillStyle = "#162225";
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      ctx.fillStyle = "#f1eee5";
      ctx.font = "600 26px Segoe UI";
      ctx.fillText(names[i], 18, 39);
      ctx.fillStyle = "#a9b9ba";
      ctx.font = "15px Segoe UI";
      ctx.fillText("Port Meridien / Character Foundation look sheet", 18, 60);
      const label = (text, x, y) => {
        ctx.font = "15px Segoe UI";
        ctx.fillStyle = "#142123";
        ctx.fillRect(x + 9, y - 16, ctx.measureText(text).width + 19, 22);
        ctx.fillStyle = "#f1eee5";
        ctx.fillText(text, x + 18, y);
      };
      // The Studio's orthographic framing, one character per cell.
      renderer.setSize(cw, ch);
      const ortho = new T.OrthographicCamera(-.78, .78, .98, -.89, .02, 100);
      for (const [cell, [text, name, time, angle]] of cells.entries()) {
        pose(name, time);
        const sit = name === "Sit";
        seat.visible = sit;
        ground.position.y = sit ? -.39 : -.0005;
        const yaw = angle * Math.PI / 180;
        const drop = sit ? .2 : 0;
        ortho.position.set(Math.sin(yaw) * 5.8, 1.44 - drop, Math.cos(yaw) * 5.8);
        ortho.lookAt(0, .9 - drop, 0);
        renderer.render(scene, ortho);
        const x = cell % 4 * cw, y = 70 + Math.floor(cell / 4) * ch;
        ctx.drawImage(renderer.domElement, x, y, cw, ch);
        label(text, x, y + ch - 12);
      }
      // The face: the head straight on and from the side, and the eyes open and closed by the Blink morph.
      seat.visible = false;
      ground.position.y = -.0005;
      pose("", 0);
      const cam = new T.PerspectiveCamera(24, 1, .02, 20);
      const shoot = (yaw, distance, size, y = 1.615, fov = 24) => {
        renderer.setSize(size[0], size[1]);
        cam.fov = fov;
        cam.aspect = size[0] / size[1];
        cam.updateProjectionMatrix();
        cam.position.set(Math.sin(yaw) * distance, y + .005, Math.cos(yaw) * distance);
        cam.lookAt(0, y, .02);
        renderer.render(scene, cam);
        return renderer.domElement;
      };
      const half = face / 2;
      ctx.drawImage(shoot(.12, .82, [half, ch]), cw * 4, 70);
      label("Face", cw * 4, 70 + ch - 12);
      ctx.drawImage(shoot(.85, .82, [half, ch]), cw * 4 + half, 70);
      label("Face angled", cw * 4 + half, 70 + ch - 12);
      ctx.drawImage(shoot(.12, .40, [face, ch / 2], 1.618, 7), cw * 4, 70 + ch);
      label("Eyes open", cw * 4, 70 + ch * 1.5 - 12);
      blink(1);
      ctx.drawImage(shoot(.12, .40, [face, ch / 2], 1.618, 7), cw * 4, 70 + ch * 1.5);
      label(hasBlink ? "Blink" : "No blink", cw * 4, 70 + ch * 2 - 12);
      blink(0);
      // Close views of the left arm and hand, standing and seated.
      const near = [
        ["Arm", "Idle", .25, [.75, 1.05, 1.25], [.22, 1.02, 0], 30],
        ["Hand, outside", "Idle", .25, [.72, .80, .10], [.24, .80, .03], 30],
        ["Hand, front", "Idle", .25, [.30, .82, .60], [.24, .80, .03], 30],
        ["Sit hands", "Sit", .25, [0, 1.0, 1.25], [0, .62, .2], 30],
      ];
      for (const [cell, [text, name, time, from, at, fov]] of near.entries()) {
        pose(name, time);
        seat.visible = name === "Sit";
        ground.position.y = seat.visible ? -.39 : -.0005;
        renderer.setSize(cw, ch);
        cam.fov = fov;
        cam.aspect = cw / ch;
        cam.updateProjectionMatrix();
        cam.position.set(...from);
        cam.lookAt(...at);
        renderer.render(scene, cam);
        const x = cell * cw, y = 70 + ch * 2;
        ctx.drawImage(renderer.domElement, x, y, cw, ch);
        label(text, x, y + ch - 12);
      }
      out.push(sheet.toDataURL("image/png").split(",")[1]);
      scene.remove(model);
    }
    renderer.dispose();
    return out;
  }, { assets: assets.slice(1), names: names.slice(1) });
  fs.mkdirSync(process.env.CHAR_FOUNDATION_PREVIEWS, { recursive: true });
  for (const [i, png] of sheets.entries()) {
    fs.writeFileSync(path.join(process.env.CHAR_FOUNDATION_PREVIEWS, files[i + 1] + "-look.png"), Buffer.from(png, "base64"));
  }
});
