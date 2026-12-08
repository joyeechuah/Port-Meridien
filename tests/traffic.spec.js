// Traffic: cars on the island's roads keep their distance from each other (at junctions, in queues and where new
// ones appear), take turns where roads meet, and never wait for good, even behind a parked car.
const { test, expect } = require("./support/game");

test.describe("traffic", () => {
  test("traffic cars never drive into each other, and none waits for good", async ({ game }) => {
    test.setTimeout(600_000);
    await game.open();
    await game.driveOut();
    // parked in a lane, so cars also queue behind the car and pull round it
    await game.park();
    const r = await game.eval(() => {
      const T = __T,
        dur = new Map(),
        stop = new Map(),
        out = { overlaps: 0, brushes: 0, longestOverlap: 0, longestStop: 0, seen: [] };
      // everything about one car at the moment two are found inside each other, so a rare failure says what happened
      // (one was seen in a full run on 16 Nov 2026 and not again in 8 repeats; Codex's review asked for this)
      const who = (t) => {
        const jn = t.dir > 0 ? t.e.b : t.e.a,
          f = (n) => +n.toFixed(1);
        return {
          car: T.TRAFFIC.indexOf(t),
          police: !!t.cop,
          chasing: !!t.chase,
          at: [Math.round(t.wx), Math.round(t.wz)],
          road: t.e.type + " " + T.EDGES.indexOf(t.e),
          s: f(t.s),
          dir: t.dir,
          lane: t.lane,
          off: f(t.offCur),
          v: f(t.v),
          passT: f(t.passT),
          stopT: f(t.stopT),
          toJunction: Math.round(t.dir > 0 ? t.e.len - t.s : t.s),
          junction: [Math.round(jn.x), Math.round(jn.z)],
          heldBy: jn.res ? T.TRAFFIC.indexOf(jn.res) : null,
        };
      };
      for (let i = 0; i < 21600; i++) {
        T.driveUpdate(1 / 60);
        for (const t of T.TRAFFIC) {
          if (!t.e) continue;
          const s = t.v < 0.5 ? (stop.get(t) || 0) + 1 / 60 : 0;
          stop.set(t, s);
          // where the car that has waited longest is, and what it's waiting at: if this test ever fails, the message says
          // (a wait of over five minutes was seen once in 78 runs and never again, with nothing to go on)
          if (s > out.longestStop && s > 30) {
            const jn = t.dir > 0 ? t.e.b : t.e.a;
            out.stuck = `car ${T.TRAFFIC.indexOf(t)} at (${Math.round(t.wx)}, ${Math.round(t.wz)}) on a ${t.e.type} road, ${Math.round(t.dir > 0 ? t.e.len - t.s : t.s)} m from the junction at (${Math.round(jn.x)}, ${Math.round(jn.z)}) with arms ${jn.adj.map((q) => q.e.type).join("/")}; junction held by ${jn.res ? "car " + T.TRAFFIC.indexOf(jn.res) + (jn.res.e ? " at (" + Math.round(jn.res.wx) + ", " + Math.round(jn.res.wz) + ") doing " + jn.res.v.toFixed(1) + " m/s" : " (off the road)") : "nobody"}; stopT ${Math.round(t.stopT)}, passT ${t.passT.toFixed(1)}; you at (${Math.round(T.P.x)}, ${Math.round(T.P.z)})`;
          }
          out.longestStop = Math.max(out.longestStop, s);
        }
        if (i % 6) continue;
        const L = T.TRAFFIC.filter((t) => t.e && t.c.G.visible),
          now = new Set();
        for (let a = 0; a < L.length; a++)
          for (let b = a + 1; b < L.length; b++) {
            // closer than 2.4 m between centres: the bodies (about 4.4 m by 1.9 m) are inside each other
            if (Math.hypot(L[a].wx - L[b].wx, L[a].wz - L[b].wz) >= 2.4) continue;
            const k = T.TRAFFIC.indexOf(L[a]) + "-" + T.TRAFFIC.indexOf(L[b]),
              d = (dur.get(k) || 0) + 0.1;
            now.add(k);
            dur.set(k, d);
            // half a second or more counts; two cars in opposite lanes brushing for a moment at a sharp corner
            // (their lanes meet at an angle there) is only recorded
            if (Math.abs(d - 0.5) < 1e-6) {
              out.overlaps++;
              if (out.seen.length < 3) out.seen.push({ second: +(i / 60).toFixed(1), apart: +Math.hypot(L[a].wx - L[b].wx, L[a].wz - L[b].wz).toFixed(2), a: who(L[a]), b: who(L[b]), you: [Math.round(T.P.x), Math.round(T.P.z)] });
            }
            out.longestOverlap = Math.max(out.longestOverlap, +d.toFixed(1));
          }
        for (const [k, d] of dur)
          if (!now.has(k)) {
            if (d < 0.5) out.brushes++;
            dur.delete(k);
          }
      }
      out.longestStop = Math.round(out.longestStop);
      return out;
    });
    test.info().annotations.push({ type: "6 minutes of traffic", description: JSON.stringify(r) });
    expect(r.overlaps, "times two traffic cars stayed inside each other for half a second or more" + (r.seen.length ? ": " + JSON.stringify(r.seen) : "")).toBe(0);
    // turn-taking at junctions must not leave cars stuck, and the queue behind a parked car clears
    expect(r.longestStop, "seconds the longest-stopped traffic car waited" + (r.stuck ? ": " + r.stuck : "")).toBeLessThan(60);
  });

  test("a fast car off the highway slows for a junction so it can stop if another takes it first, and nobody drives through it", async ({ game }) => {
    await game.open();
    await game.driveOut();
    const r = await game.eval(() => {
      const T = __T,
        P = T.P,
        side = T.save.side === "R" ? 1 : -1;
      // where it was seen: the highway's west end, the town avenue and the x = 560 street
      const jn = T.NODES.find((n) => Math.hypot(n.x - 560, n.z - 40) < 3 && n.adj.length > 2),
        A = jn.adj.find((a) => a.e.type === "highway"),
        B = jn.adj.find((a) => a.e.type === "town"),
        put = (t, a, fromJn, v) => {
          t.e = a.e;
          t.dir = a.end === "a" ? -1 : 1;
          t.s = a.end === "a" ? fromJn : a.e.len - fromJn;
          t.lane = 0;
          t.off = t.offCur = T.RT[a.e.type].lanes[0] * side;
          t.base = t.v = v;
          t.passT = t.waitT = t.stopT = 0;
          t.lost = false;
          t.c.G.visible = true;
          const q = T.edgePos(t.e, t.s);
          t.wx = q.x;
          t.wz = q.z;
        };
      for (const c of T.TRAFFIC) {
        c.e = null;
        c.lost = false;
        c.wx = c.wz = 1e6;
      }
      jn.res = null;
      // the highway car at 78 km/h, 60 m out with the junction free; the town car timed to reach 12 m out (where a car
      // takes its turn) as the highway car would be about 13 m out at that speed, as in the failure seen
      const a = T.TRAFFIC[0],
        b = T.TRAFFIC[1],
        toJn = (c) => (c.dir > 0 ? c.e.len - c.s : c.s);
      put(a, A, 60, 21.6);
      put(b, B, 30, 8.5);
      let apart = 99,
        stoodIn = null,
        bCrossed = false,
        aCrossed = false;
      for (let i = 0; i < 480; i++) {
        P.x = jn.x + 400;
        P.z = jn.z + 400;
        P.vx = P.vz = 0;
        T.updateTraffic(1 / 60);
        if (a.e === A.e && toJn(a) < 7 && a.v < 1) stoodIn = +toJn(a).toFixed(1);
        if (b.e && b.e !== B.e) bCrossed = true;
        if (a.e && a.e !== A.e) aCrossed = true;
        if (a.e && b.e) apart = Math.min(apart, Math.hypot(a.wx - b.wx, a.wz - b.wz));
      }
      return { stoodIn, bCrossed, aCrossed, apart: +apart.toFixed(1) };
    });
    test.info().annotations.push({ type: "fast car at a junction", description: JSON.stringify(r) });
    // (it used to find the junction taken 13 m out, overshoot the stop line and stand 2 m from the middle, and the town
    // car crossing drove through it)
    expect(r.stoodIn, "metres from the middle where the highway car stood inside the junction").toBeNull();
    expect(r.bCrossed, "the town car crosses").toBe(true);
    expect(r.aCrossed, "and so does the highway car").toBe(true);
    expect(r.apart, "metres between the two cars at the closest").toBeGreaterThan(2.4);
  });

  test("a car that reappears is never put where it couldn't slow for the junction ahead, nor just past one", async ({ game }) => {
    await game.open();
    await game.driveOut();
    const r = await game.eval(() => {
      const T = __T,
        t = T.TRAFFIC[0],
        bad = [];
      let placed = 0;
      for (let k = 0; k < 3000 && bad.length < 3; k++) {
        if (!T.spawnTraffic(t, 0, 5000, false)) continue;
        placed++;
        const ahead = t.dir > 0 ? t.e.b : t.e.a,
          behind = t.dir > 0 ? t.e.a : t.e.b,
          toAhead = t.dir > 0 ? t.e.len - t.s : t.s,
          fromBehind = t.e.len - toAhead;
        // it brakes at about 7 m/s2 from 11.5 + v * v / 14 m out to stop 7.5 m short (updateTraffic)
        if (ahead.adj.length > 2 && toAhead < 11.5 + (t.v * t.v) / 14) bad.push({ road: t.e.type, v: +t.v.toFixed(1), toJunction: +toAhead.toFixed(1) });
        if (behind.adj.length > 2 && fromBehind < 12) bad.push({ road: t.e.type, pastJunction: +fromBehind.toFixed(1) });
      }
      return { placed, bad };
    });
    // (a car put on the highway 25 m before a junction at 87 km/h couldn't stop when another car took its turn there,
    // stood in the junction, and the car crossing drove through it: about once in 15 six-minute runs)
    expect(r.bad, "cars placed too close to a junction").toEqual([]);
    expect(r.placed).toBeGreaterThan(1000);
  });

  test("in town, the streets around you don't fill up with cars; a car waits at a junction for you", async ({ game }) => {
    test.setTimeout(300_000);
    await game.open();
    await game.driveOut();
    await game.park();
    const r = await game.eval(() => {
      const T = __T,
        P = T.P,
        es = T.EDGES.filter((e) => e.type === "town" && e.len > 60);
      let cars = 0,
        n = 0;
      for (let k = 0; k < 6; k++) {
        const e = es[(k * 7) % es.length],
          q = T.edgePos(e, e.len / 2);
        P.x = q.x;
        P.z = q.z;
        P.vx = P.vz = 0;
        for (let i = 0; i < 1800; i++) {
          T.updateTraffic(1 / 30);
          if (i < 900 || i % 30) continue;
          n++;
          for (const t of T.TRAFFIC) if (t.e && t.e.type === "town" && Math.hypot(t.wx - P.x, t.wz - P.z) < 150) cars++;
        }
      }
      // town over its target: one car about 100 m straight ahead of the camera and seven behind. The ones behind may be
      // moved elsewhere; the one in view stays (it used to be moved too, being more than 80 m off)
      const cf = new THREE.Vector3();
      T.camera.getWorldDirection(cf);
      // a place in town with a town street about 100 m straight ahead and several behind
      let front = null,
        back = [];
      for (const e0 of es) {
        const q0 = T.edgePos(e0, e0.len / 2);
        const spots = [];
        for (const e of es) for (let s0 = 5; s0 < e.len - 5; s0 += 10) {
          const q = T.edgePos(e, s0), dx = q.x - q0.x, dz = q.z - q0.z, d = Math.hypot(dx, dz);
          if (d < 150 && d > 1) spots.push({ e, s: s0, d, dot: (dx * cf.x + dz * cf.z) / d });
        }
        front = spots.find((p) => p.d > 85 && p.d < 130 && p.dot > 0.85);
        back = spots.filter((p) => p.d > 30 && p.dot < -0.3).filter((p, i) => i % 3 === 0).slice(0, 7);
        if (front && back.length >= 5) {
          P.x = q0.x;
          P.z = q0.z;
          break;
        }
      }
      for (const t of T.TRAFFIC) {
        t.e = null;
        t.lost = false; // else spawnTraffic brings it back mid-test
        t.wx = t.wz = 1e6;
      }
      const place = (t, p) => {
        t.e = p.e; t.s = p.s; t.dir = 1; t.lane = 0; t.off = t.offCur = 2.4; t.v = t.base = 0; t.stopT = 99;
        const q = T.edgePos(p.e, p.s); t.wx = q.x; t.wz = q.z;
      };
      // the one in view comes last in the list, after the town's target is already reached
      const A = T.TRAFFIC[back.length];
      back.forEach((p, i) => place(T.TRAFFIC[i], p));
      if (front) place(A, front);
      const ax = A.wx, az = A.wz;
      for (let i = 0; i < 45; i++) T.updateTraffic(1 / 30);
      const inView = { found: !!front && back.length >= 5, stayed: !!A.e && Math.hypot(A.wx - ax, A.wz - az) < 20, behindLeft: back.length - T.TRAFFIC.slice(0, back.length).filter((t) => t.e && t.e.type === "town" && Math.hypot(t.wx - P.x, t.wz - P.z) < 200).length };
      // a traffic car 10 m short of a junction you're driving into at 40 km/h
      const jn = T.NODES.find((nd) => nd.adj.length > 2 && nd.adj.some((a) => a.e.type === "town" && a.e.len > 60)),
        a = jn.adj.find((a) => a.e.type === "town" && a.e.len > 60),
        o = jn.adj.find((b) => b !== a),
        t = T.TRAFFIC[0];
      for (const c of T.TRAFFIC) {
        c.e = null;
        c.wx = c.wz = 1e6;
      }
      t.e = a.e;
      t.dir = a.end === "a" ? -1 : 1;
      t.s = t.dir > 0 ? a.e.len - 10 : 10;
      t.lane = 0;
      t.off = t.offCur = T.RT[a.e.type].lanes[0] * (T.save.side === "R" ? 1 : -1);
      t.base = t.v = 8;
      t.stopT = 0;
      jn.res = null;
      const q = T.edgePos(o.e, o.end === "a" ? 25 : o.e.len - 25),
        ux = jn.x - q.x,
        uz = jn.z - q.z,
        l = Math.hypot(ux, uz);
      let minV = 99;
      for (let i = 0; i < 30; i++) {
        P.x = q.x;
        P.z = q.z;
        P.vx = (ux / l) * 11;
        P.vz = (uz / l) * 11;
        T.updateTraffic(1 / 30);
        if (t.e === a.e) minV = Math.min(minV, t.v);
      }
      return { carsNear: +(cars / n).toFixed(1), waits: minV < 1, stillThere: t.e === a.e, inView };
    });
    test.info().annotations.push({ type: "town traffic", description: JSON.stringify(r) });
    // there used to be about 6.5 cars on the town streets within 150 m of you, against 3 to 5 on open roads
    expect(r.carsNear).toBeLessThan(4);
    expect(r.inView.found, "a town spot ahead and some behind").toBe(true);
    expect(r.inView.stayed, "the town car in front of the camera stays").toBe(true);
    expect(r.inView.behindLeft, "spare town cars behind were moved elsewhere").toBeGreaterThan(0);
    expect(r.stillThere, "the car waits on its road instead of driving into the junction").toBe(true);
    expect(r.waits, "the car stops for you").toBe(true);
  });

  // The owner was blocked in a race: a car from a side road stood across the road with its nose out, and stayed. Over
  // its stop line, it had stopped to give way (to you coming, or to a rival passing the road it was joining), and then
  // waited for you while you, stopped against it, waited for it
  test("in every event, a car already over its stop line clears the junction while you wait just short of it", async ({ game }) => {
    test.setTimeout(300_000);
    await game.open();
    await game.driveOut();
    const r = await game.eval(() => {
      const T = __T,
        P = T.P,
        out = [];
      for (const E of T.EVENTS) {
        if (T.ev) T.endEvent();
        T.startEvent(E);
        const ev = T.ev,
          R = ev.R;
        // a junction on the route, well after the start and before the finish, with a side road off the route
        let found = null;
        for (const n of T.NODES) {
          if (n.adj.length < 3) continue;
          let best = 1e9,
            s = 0;
          for (let i = 0; i < R.pts.length; i++) {
            const d = Math.hypot(R.pts[i].x - n.x, R.pts[i].z - n.z);
            if (d < best) {
              best = d;
              s = R.cum[i];
            }
          }
          if (best > 3 || s < 120 || s > R.len - 60) continue;
          const side = n.adj.find((a) => a.e.type !== "drive" && !T.evDirs.has(a.e) && a.e.len > 30);
          if (side) {
            found = { n, side, s };
            break;
          }
        }
        if (!found) continue;
        const { n, side, s } = found;
        // the race under way, the rivals held back at the start
        ev.t = 1;
        ev.phase = "run";
        const hold = () => {
          for (const a of ev.ai) {
            a.s = 5;
            a.v = 0;
          }
        };
        hold();
        // one car on the side road, stopped 4 m from the junction's centre (over its stop line) and heading into it
        const t = T.TRAFFIC.find((x) => !x.cop);
        for (const x of T.TRAFFIC)
          if (x !== t && x.e) {
            x.e = null;
            x.lost = false;
            x.wx = x.wz = 1e6;
            x.c.G.visible = false;
          }
        t.e = side.e;
        t.dir = side.end === "a" ? -1 : 1;
        t.s = t.dir > 0 ? t.e.len - 4 : 4;
        t.lane = 0;
        T.setLane(t);
        t.v = 0;
        t.stopT = t.passT = 0;
        n.res = null;
        // you: stopped on the route 9 m short of the junction
        const q = T.edgePos(R, s - 9);
        P.x = q.x;
        P.z = q.z;
        P.h = Math.atan2(q.dx, q.dz);
        P.vx = P.vz = 0;
        let gone = -1;
        for (let i = 0; i < 600 && gone < 0; i++) {
          hold();
          T.driveUpdate(1 / 60);
          if (t.e !== side.e) gone = i / 60;
        }
        out.push({ event: E.id, junction: [Math.round(n.x), Math.round(n.z)], youToJunction: +Math.hypot(P.x - n.x, P.z - n.z).toFixed(1), clearedAfter: gone });
      }
      if (T.ev) T.endEvent();
      return out;
    });
    test.info().annotations.push({ type: "junctions", description: JSON.stringify(r) });
    // Old Quay Dash, Coastal Highway and Westhaven Loop cross one (the other three find none of this kind)
    expect(r.length).toBeGreaterThanOrEqual(3);
    for (const j of r) expect(j.clearedAfter, `${j.event}: the car at the junction at ${j.junction} drives on`).toBeGreaterThanOrEqual(0);
  });
});
