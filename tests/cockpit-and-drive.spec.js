// Regressions for cockpit view completeness (especially low-slung supercars like Orsini Vale Lucciora)
// and accelerating/braking physics & input edge cases.
const { test, expect } = require("./support/game");

test.describe("cockpit view and accelerating/braking", () => {
  test.beforeEach(async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
  });

  test("Lucciora and every car shape have a complete, unclipped cockpit with clean pillars, gauges, wheel, and header", async ({ game }) => {
    const r = await game.eval(() => {
      const T = __T, P = T.P;
      const samples = [
        ["huracan", "super"],
        ["gtr", "gt"],
        ["golf", "hatch"],
        ["mustang", "muscle"],
        ["mx5", "roadster"],
        ["van", "sedan"],
        ["rrsport", "suv"],
      ];
      const results = [];
      for (const [id, shape] of samples) {
        T.attachCar(id);
        const hw = T.EDGES.filter(e => e.type === "highway").sort((a, b) => b.len - a.len)[0];
        const q = T.edgePos(hw, 120);
        P.x = q.x; P.z = q.z; P.h = Math.atan2(q.dx, q.dz);
        P.vx = q.dx * (167 / 3.6); P.vz = q.dz * (167 / 3.6);
        P.steer = 0; P.steerS = 0;
        T.camMode = 3;
        T.snapCam();
        T.driveUpdate(1 / 60);
        T.pc.G.updateMatrixWorld(true);
        T.camera.updateMatrixWorld();

        const pr = T.PROF[shape], eye = T.pc.eye, near = T.camera.near;
        const proj = (lx, ly, lz) => {
          const w = T.pc.G.localToWorld(new THREE.Vector3(lx, ly, lz));
          const p = w.clone().project(T.camera);
          return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), dz: +(lz - eye.z).toFixed(3) };
        };

        // Steering wheel rim top in car local space
        const sw = T.pc.steerWheel;
        const wheelTopLocal = T.pc.G.worldToLocal(sw.localToWorld(new THREE.Vector3(0, 0.155, 0)));
        const wheelTop = proj(wheelTopLocal.x, wheelTopLocal.y, wheelTopLocal.z);

        // Gauge plane & dashboard check
        let gaugeMesh = null;
        let hasTexturedPillar = false;
        T.pc.inside.traverse(o => {
          if (!o.isMesh) return;
          if (o.geometry && o.geometry.type === "PlaneGeometry") gaugeMesh = o;
          if (o.material === T.pc.bodyM && o.material.map) hasTexturedPillar = true;
        });
        const gBox = new THREE.Box3().setFromObject(gaugeMesh);
        const gBotLocal = T.pc.G.worldToLocal(new THREE.Vector3(gBox.min.x, gBox.min.y, (gBox.min.z + gBox.max.z) / 2));
        const gTopLocal = T.pc.G.worldToLocal(new THREE.Vector3(gBox.max.x, gBox.max.y, (gBox.min.z + gBox.max.z) / 2));
        const gBot = proj(eye.x, gBotLocal.y, gBotLocal.z);
        const gTop = proj(eye.x, gTopLocal.y, gTopLocal.z);

        // Header front edge and headliner near-plane coverage
        const hdr = proj(eye.x, pr.roof - 0.03, pr.open ? pr.roofF + 0.03 : pr.roofF);
        const headlinerBack = pr.open ? null : proj(eye.x, pr.roof - 0.03, eye.z + near + 0.02);

        // Paint sync check on cockpit material
        T.pc.paint(0x11aa44);
        const wantHex = new THREE.Color(0x11aa44).getHex();
        const paintSynced = !!T.pc.cockpitM && T.pc.cockpitM.color.getHex() === wantHex && !T.pc.cockpitM.map;

        results.push({
          id, shape, near,
          insideVis: T.pc.inside.visible,
          shellVis: T.pc.shell.visible,
          wheelTop, gBot, gTop, hdr, headlinerBack,
          hasTexturedPillar, paintSynced,
        });
      }

      // Leaving cockpit restores camera.near = 0.25
      T.keys.b = true;
      T.driveUpdate(1 / 60);
      const rearNear = T.camera.near;
      T.keys.b = false;
      T.camMode = 0;
      T.driveUpdate(1 / 60);
      const chaseNear = T.camera.near;

      return { results, rearNear, chaseNear };
    });

    expect(r.rearNear).toBeCloseTo(0.25, 3);
    expect(r.chaseNear).toBeCloseTo(0.25, 3);
    for (const c of r.results) {
      expect(c.near, `${c.id}: cockpit camera near plane`).toBeCloseTo(0.16, 3);
      expect(c.insideVis, `${c.id}: interior visible`).toBe(true);
      expect(c.shellVis, `${c.id}: outer shell hidden`).toBe(false);
      expect(c.hasTexturedPillar, `${c.id}: no exterior-textured A-pillar`).toBe(false);
      expect(c.paintSynced, `${c.id}: cockpit paint material syncs cleanly`).toBe(true);
      expect(c.wheelTop.dz, `${c.id}: steering wheel rim clear of near plane`).toBeGreaterThan(c.near + 0.15);
      expect(c.wheelTop.y, `${c.id}: steering wheel top visible in viewport`).toBeGreaterThan(-0.9);
      expect(c.wheelTop.y, `${c.id}: steering wheel below horizon`).toBeLessThan(-0.1);
      expect(c.gBot.y, `${c.id}: gauge bottom in viewport`).toBeGreaterThan(-0.85);
      expect(c.gTop.y, `${c.id}: gauge top below horizon`).toBeLessThan(0);
      expect(c.hdr.dz, `${c.id}: header clear of near plane`).toBeGreaterThan(c.near + 0.15);
      expect(c.hdr.y, `${c.id}: header well above horizon even at 167 km/h`).toBeGreaterThan(0.45);
      if (c.headlinerBack) {
        expect(c.headlinerBack.y, `${c.id}: headliner reaches past top edge (no sky leak)`).toBeGreaterThan(1.0);
      }
    }
  });

  test("accelerating and braking: no post-release surge, W+S stops cleanly, hill-hold allows reverse, and braking keeps aero drag", async ({ game }) => {
    const r = await game.eval(() => {
      const T = __T, P = T.P;
      const fwd = () => P.vx * Math.sin(P.h) + P.vz * Math.cos(P.h);
      const placeHw = (speedMs) => {
        T.attachCar("huracan");
        const hw = T.EDGES.filter(e => e.type === "highway").sort((a, b) => b.len - a.len)[0];
        const q = T.edgePos(hw, 100);
        P.x = q.x; P.z = q.z; P.h = Math.atan2(q.dx, q.dz);
        P.vx = q.dx * speedMs; P.vz = q.dz * speedMs;
        P.r = P.steer = P.steerS = P.thr = P.brkT = 0;
        P.brkHold = false; P.aBrk = false; P.asSat = false; P.laneT = null;
        P.air = false;
        for (const k in T.keys) T.keys[k] = false;
        // Keep traffic off this stretch: a random highway car during the 250 km/h
        // coast sample can cut speed by ~100 km/h while the matching brake sample
        // stays clear, so brake looks slower than coast (flake on #229 CI).
        for (const t of T.TRAFFIC) {
          t.e = null;
          t.lost = false; // else spawnTraffic brings it back mid-sample
          t.wx = 1e6;
          t.wz = 1e6;
          if (t.c && t.c.G) t.c.G.visible = false;
        }
      };
      T.save.assist = false;
      T.save.auto = false;

      // 1. Releasing W after full acceleration must not continue accelerating
      placeHw(15);
      T.keys.w = true;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const beforeRelease = fwd() * 3.6;
      T.keys.w = false;
      let peakAfterRelease = beforeRelease;
      for (let i = 0; i < 20; i++) {
        T.driveUpdate(1 / 60);
        peakAfterRelease = Math.max(peakAfterRelease, fwd() * 3.6);
      }

      // 2. Brief S tap after W followed by releasing both must not surge forward
      placeHw(20);
      T.keys.w = true;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      T.keys.w = false; T.keys.s = true;
      T.driveUpdate(1 / 60);
      const afterTap = fwd() * 3.6;
      T.keys.s = false;
      let peakAfterTap = afterTap;
      for (let i = 0; i < 20; i++) {
        T.driveUpdate(1 / 60);
        peakAfterTap = Math.max(peakAfterTap, fwd() * 3.6);
      }

      // 3. Simultaneous W + S at standstill holds stopped (never reverses) and HUD does not show REVERSE
      placeHw(0);
      T.keys.w = true; T.keys.s = true;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const wsStandstill = fwd() * 3.6;
      const wsLabel = document.getElementById("bB").textContent;

      // 4. Reversing, then holding W + S together brakes toward 0 (never accelerates further backwards)
      placeHw(-5);
      T.keys.s = true; T.keys.w = true;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const wsFromReverse = fwd() * 3.6;
      T.keys.w = false; T.keys.s = false;

      // 5. Brake lights stay bright while holding brake stopped (P.brkHold)
      placeHw(10);
      T.keys.s = true;
      for (let i = 0; i < 180; i++) T.driveUpdate(1 / 60);
      const heldStopSpeed = Math.abs(fwd());
      const lit = { color: new THREE.Color() };
      setRearLights(lit, 0, true);
      const brakeLightMatches = T.pc.tailM.color.equals(lit.color) && lit.color.r > 1;
      T.keys.s = false;

      // 6. High-speed braking beats coasting even at 250 km/h (aero drag stays active)
      placeHw(250 / 3.6);
      for (let i = 0; i < 30; i++) T.driveUpdate(1 / 60);
      const coast250 = fwd() * 3.6;
      placeHw(250 / 3.6);
      T.keys.s = true;
      for (let i = 0; i < 30; i++) T.driveUpdate(1 / 60);
      const brake250 = fwd() * 3.6;
      T.keys.s = false;

      // 7. Hill-hold at standstill on steepest downhill AND uphill slopes
      let steepDown = null, steepUp = null;
      for (const e of T.EDGES) {
        for (let s = 10; s < e.len - 10; s += 20) {
          const q = T.edgePos(e, s);
          for (const dir of [1, -1]) {
            const h = Math.atan2(q.dx * dir, q.dz * dir);
            const fx = Math.sin(h), fz = Math.cos(h);
            const sl = (T.groundH(q.x + fx * 2, q.z + fz * 2) - T.groundH(q.x - fx * 2, q.z - fz * 2)) / 4;
            if (!steepDown || sl < steepDown.sl) steepDown = { sl, x: q.x, z: q.z, h };
            if (!steepUp || sl > steepUp.sl) steepUp = { sl, x: q.x, z: q.z, h };
          }
        }
      }
      P.x = steepDown.x; P.z = steepDown.z; P.h = steepDown.h; P.vx = P.vz = 0;
      P.thr = P.brkT = 0; P.brkHold = false;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const hillCreep = fwd() * 3.6;
      T.keys.s = true;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const hillReverse = fwd() * 3.6;
      T.keys.s = false;

      P.x = steepUp.x; P.z = steepUp.z; P.h = steepUp.h; P.vx = P.vz = 0;
      P.thr = P.brkT = 0; P.brkHold = false;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const uphillRollback = fwd() * 3.6;
      T.keys.w = true;
      for (let i = 0; i < 60; i++) T.driveUpdate(1 / 60);
      const uphillLaunch = fwd() * 3.6;
      T.keys.w = false;

      // 8. resetToRoad clears stale throttle/brake state
      placeHw(10);
      P.thr = 0.9; P.brkT = 0.8; P.brkHold = true; P.aBrk = true;
      T.resetToRoad(false);
      const afterReset = { thr: P.thr, brkT: P.brkT, brkHold: P.brkHold, aBrk: P.aBrk };

      // 9. Pressing brake cuts P.thr immediately (even if gas was at 1.0)
      placeHw(25);
      P.thr = 1;
      T.keys.s = true;
      T.driveUpdate(1 / 60);
      const thrAfterBrake = P.thr;
      T.keys.s = false;

      return {
        releaseDelta: +(peakAfterRelease - beforeRelease).toFixed(3),
        tapDelta: +(peakAfterTap - afterTap).toFixed(3),
        wsStandstill: +wsStandstill.toFixed(3),
        wsLabel,
        wsFromReverse: +wsFromReverse.toFixed(3),
        heldStopSpeed: +heldStopSpeed.toFixed(3),
        brakeLightMatches,
        coast250: +coast250.toFixed(1),
        brake250: +brake250.toFixed(1),
        hillCreep: +hillCreep.toFixed(3),
        hillReverse: +hillReverse.toFixed(1),
        uphillRollback: +uphillRollback.toFixed(3),
        uphillLaunch: +uphillLaunch.toFixed(1),
        afterReset,
        thrAfterBrake,
      };
    });

    expect(r.releaseDelta, "no acceleration after releasing W").toBeLessThanOrEqual(0);
    expect(r.tapDelta, "no surge after tapping S and releasing").toBeLessThanOrEqual(0);
    expect(Math.abs(r.wsStandstill), "W+S at standstill stays stopped").toBeLessThan(0.05);
    expect(r.wsLabel, "HUD does not label brake as REVERSE when W+S held").toBe("BRAKE");
    expect(Math.abs(r.wsFromReverse), "W+S from reverse stops instead of reversing faster").toBeLessThan(0.05);
    expect(r.heldStopSpeed, "holding S stops the car").toBeLessThan(0.05);
    expect(r.brakeLightMatches, "brake lights stay bright while holding brake stopped").toBe(true);
    expect(r.brake250, "250 km/h braking slows much faster than coasting").toBeLessThan(r.coast250 - 10);
    expect(Math.abs(r.hillCreep), "hill-hold prevents creeping from rest on steep downhill").toBeLessThan(0.01);
    expect(r.hillReverse, "fresh S press on steep downhill reverses cleanly").toBeLessThan(-10);
    expect(Math.abs(r.uphillRollback), "hill-hold prevents rolling back from rest on steep uphill").toBeLessThan(0.01);
    expect(r.uphillLaunch, "W launches cleanly from rest on steep uphill").toBeGreaterThan(20);
    expect(r.afterReset).toEqual({ thr: 0, brkT: 0, brkHold: false, aBrk: false });
    expect(r.thrAfterBrake, "pressing brake cuts throttle immediately").toBe(0);
  });
});
