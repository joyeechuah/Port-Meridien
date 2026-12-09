// Playtest 3 on a phone: the pistol was a black brick standing square to the forearm (straight up when aiming), a run
// was a leap into the splits with both feet off the ground, and lamp posts came between the camera and you. These
// check the pistol's carry and aim, the stride, the camera's framing and the ?debug overlay.
const { test, expect } = require("./support/game");

async function onFoot(game, opts) {
  await game.open(opts);
  await game.driveOut();
  await game.park();
  await game.key("f");
}

test.describe("on foot (playtest 3)", () => {
  test("a run keeps the lower sole on the ground, the stride short and the arms swinging against the legs", async ({ game }) => {
    await onFoot(game);
    const r = await game.eval(() => {
      const T = __T, F = T.FOOT, m = F.m, box = new THREE.Box3();
      const keep = { v: F.v, ph: F.ph };
      const lowest = () => {
        m.G.updateMatrixWorld(true);
        return Math.min(...m.legs.map(l => box.setFromObject(l).min.y)) - F.y;
      };
      Object.assign(F, { v: 0, ph: 0 });
      T.footPlace(0);
      const rest = lowest();
      const out = [];
      for (const v of [1.9, 5.4]) {
        for (let i = 0; i < 48; i++) {
          Object.assign(F, { v, ph: (i / 48) * Math.PI * 2 });
          T.footPlace(0);
          out.push({
            v, ph: F.ph, sole: lowest() - rest, swing: Math.max(...m.legs.map(l => Math.abs(l.rotation.x))),
            // arms[0] and legs[0] are on the same side: they swing opposite ways
            sameWay: m.arms[0].rotation.x * m.legs[0].rotation.x, hips: m.G.position.y - F.y,
          });
        }
      }
      Object.assign(F, keep);
      T.footPlace(0);
      return out;
    });
    for (const p of r) {
      const at = `v ${p.v} phase ${p.ph.toFixed(2)}`;
      // the lower heel or toe stays where a standing sole is, neither lifted off the paving nor sunk into it
      expect(Math.abs(p.sole), `lowest sole ${at}`).toBeLessThan(0.006);
      expect(p.swing, `leg swing ${at}`).toBeLessThanOrEqual(0.56);
      expect(p.sameWay, `arm against leg ${at}`).toBeLessThanOrEqual(1e-9);
      // the hips drop as the legs part; they rise only the 2 cm or so that keeps the back foot's tipped-down toe out
      // of the paving, never bounce up with each step
      expect(p.hips, `hips ${at}`).toBeLessThan(0.03);
    }
  });

  test("the pistol is carried low pointing at the ground ahead, comes up along the aim with FIRE, and flashes at its muzzle", async ({ game }) => {
    await onFoot(game);
    const r = await game.eval(() => {
      const T = __T, F = T.FOOT;
      const setFire = (held) => { if (CHAR_GLB.ready) GP.fire = held; else T.keys.g = held; };
      save.armed = true;
      save.flash = true;
      GUN.ammo = GUN.max;
      const barrel = () => {
        GUN.m.updateMatrixWorld(true);
        const d = new THREE.Vector3(0, 0, 1).applyQuaternion(GUN.m.getWorldQuaternion(new THREE.Quaternion()));
        return { up: d.y, ahead: d.x * Math.sin(F.h) + d.z * Math.cos(F.h) };
      };
      const step = n => { for (let i = 0; i < n; i++) T.driveUpdate(1 / 60); };
      step(10);
      const carried = { ...barrel(), seen: GUN.m.visible };
      setFire(true);
      const flashes = [];
      for (let i = 0; i < 60; i++) {
        step(1);
        if (GUN.flash.visible) flashes.push(GUN.flash.getWorldPosition(new THREE.Vector3()).distanceTo(gunMuzzleAt()));
      }
      const aimed = barrel();
      setFire(false);
      step(Math.ceil(FOOT_AIM_RELEASE * 60) + 15);
      const lowered = barrel();
      return { carried, aimed, lowered, flashes };
    });
    expect(r.carried.seen).toBe(true);
    // carried: barrel well below level and toward the ground ahead, not square to the forearm or up
    expect(r.carried.up).toBeLessThan(-0.7);
    expect(r.carried.ahead).toBeGreaterThan(0.2);
    // aiming: along the aim, level
    expect(r.aimed.ahead).toBeGreaterThan(0.95);
    expect(Math.abs(r.aimed.up)).toBeLessThan(0.2);
    // shots flash at the muzzle
    expect(r.flashes.length).toBeGreaterThan(0);
    for (const d of r.flashes) expect(d).toBeLessThan(0.01);
    // and about half a second after letting go it is carried low again
    expect(r.lowered.up).toBeLessThan(-0.7);
  });

  test("the camera sits 3.8 m back and 1.9 m up, looking slightly down with you in the lower middle", async ({ game }) => {
    await onFoot(game);
    const r = await game.eval(() => {
      const T = __T, F = T.FOOT, HOUSE = T.HOUSE, camera = T.camera;
      F.x = HOUSE.x - 22;
      F.z = HOUSE.z;
      F.y = footGround(F.x, F.z);
      F.h = F.cy = Math.PI / 2;
      F.v = 0;
      footCam(0, true);
      for (let i = 0; i < 90; i++) T.driveUpdate(1 / 60);
      camera.updateMatrixWorld(true);
      const look = camera.getWorldDirection(new THREE.Vector3());
      const chest = new THREE.Vector3(F.x, F.y + FOOT_CAM.pivot, F.z).project(camera);
      const feet = new THREE.Vector3(F.x, F.y, F.z).project(camera);
      return {
        back: Math.hypot(camera.position.x - F.x, camera.position.z - F.z),
        up: camera.position.y - F.y,
        lookDown: look.y,
        behind: Math.abs(Math.atan2(Math.sin(F.cy - F.h), Math.cos(F.cy - F.h))),
        chestY: chest.y, chestX: chest.x, feetY: feet.y,
      };
    });
    expect(r.back).toBeGreaterThan(3.5);
    expect(r.back).toBeLessThan(4.0);
    expect(r.up).toBeGreaterThan(1.75);
    expect(r.up).toBeLessThan(2.05);
    expect(r.lookDown).toBeLessThan(-0.02);
    expect(r.lookDown).toBeGreaterThan(-0.3);
    expect(r.behind).toBeLessThan(0.05);
    // you stand in the lower middle: centred across, the chest in the middle third and the feet in the lower third,
    // on the screen (normalised device y), with the road ahead above you
    expect(Math.abs(r.chestX)).toBeLessThan(0.1);
    expect(Math.abs(r.chestY)).toBeLessThan(1 / 3);
    expect(r.feetY).toBeLessThan(-1 / 3);
    expect(r.feetY).toBeGreaterThan(-0.8);
  });

  test("a lamp post behind you pulls the camera in front of it, and it eases back out as you walk on", async ({ game }) => {
    await onFoot(game);
    const r = await game.eval(() => {
      const T = __T, F = T.FOOT, camera = T.camera;
      // the nearest lamp post (a 0.3 m circle) with open, level ground from 1.8 m to 18 m away from it
      const posts = [];
      obstaclesNear(F.x, F.z, 150, o => { if (o.c && Math.abs(o.r - 0.3) < 1e-6) posts.push(o); });
      posts.sort((a, b) => Math.hypot(a.x - F.x, a.z - F.z) - Math.hypot(b.x - F.x, b.z - F.z));
      let pick = null;
      for (const o of posts) {
        for (let k = 0; k < 8 && !pick; k++) {
          const a = (k * Math.PI) / 4, open = [];
          for (let d = 1.8; d <= 18; d += 0.5) open.push(!solidNear(o.x + Math.sin(a) * d, o.z + Math.cos(a) * d, 0.5));
          const flat = Math.abs(footGround(o.x + Math.sin(a) * 1.8, o.z + Math.cos(a) * 1.8) - footGround(o.x + Math.sin(a) * 18, o.z + Math.cos(a) * 18)) < 0.3;
          if (open.every(Boolean) && flat) pick = { o, a };
        }
        if (pick) break;
      }
      if (!pick) return { posts: posts.length };
      const { o, a } = pick;
      F.x = o.x + Math.sin(a) * 1.8;
      F.z = o.z + Math.cos(a) * 1.8;
      F.y = footGround(F.x, F.z);
      F.h = F.cy = a;
      F.v = 0;
      footCam(0, true);
      for (let i = 0; i < 20; i++) T.driveUpdate(1 / 60);
      const cam = () => Math.hypot(camera.position.x - F.x, camera.position.z - F.z);
      const near = { back: cam(), boom: F.boom, postFromYou: Math.hypot(o.x - F.x, o.z - F.z) };
      let maxOut = 0, last = F.boom;
      // run on for 2.5 s, well clear of the post
      T.keys.w = T.keys.shift = true;
      for (let i = 0; i < 150; i++) {
        T.driveUpdate(1 / 60);
        maxOut = Math.max(maxOut, F.boom - last);
        last = F.boom;
      }
      T.keys.w = T.keys.shift = false;
      return { posts: posts.length, near, far: F.boom, maxOut, postFromYou: Math.hypot(o.x - F.x, o.z - F.z) };
    });
    expect(r.near, `no lamp post with open ground beside it among ${r.posts}`).toBeTruthy();
    // the camera stays between you and the post, clear of it
    expect(r.near.back).toBeLessThan(r.near.postFromYou - 0.3);
    // then eases out, a little each frame, to its full distance
    expect(r.maxOut).toBeLessThan(0.1);
    expect(r.postFromYou).toBeGreaterThan(10);
    expect(r.far).toBeGreaterThan(3.5);
  });

  test("?debug shows the stick, the input and camera yaws, your heading, the aim and a ray along the barrel", async ({ game, page }) => {
    await onFoot(game, { path: "/index.html?debug" });
    const r = await game.eval(() => {
      const T = __T;
      save.armed = true;
      for (let i = 0; i < 20; i++) T.driveUpdate(1 / 60);
      const el = document.getElementById("footDebug");
      GUN.m.updateMatrixWorld(true);
      return { text: el && el.textContent, shown: !!el && el.style.display !== "none", ray: !!GUN.ray && GUN.ray.visible && GUN.ray.parent === GUN.m };
    });
    expect(r.shown).toBe(true);
    for (const label of ["stick x", "input yaw", "camera yaw", "you", "aiming"]) expect(r.text).toContain(label);
    expect(r.ray).toBe(true);
    // and without ?debug there is neither
    await onFoot(game);
    const plain = await page.evaluate(() => ({ panel: !!document.getElementById("footDebug"), ray: !!GUN.ray }));
    expect(plain).toEqual({ panel: false, ray: false });
  });
});
