// The dials in a slide, the GPS line at sea, the shake of a crash in the rear view, and DRIVE ON changed with cars about.
// Found by source audits on 31 Dec 2026 and reproduced here.
const { test, expect } = require("./support/game");

// helpers in the page: an empty island, one traffic car put on a road, and the player's car put across a road
const HELPERS = () => {
  const T = __T,
    P = T.P;
  window.highway = T.EDGES.filter((e) => e.type === "highway").sort((a, b) => b.len - a.len)[0];
  window.clearRoads = () => {
    for (const n of T.NODES) n.res = null;
    for (const t of T.TRAFFIC) {
      Object.assign(t, { e: null, lost: false, damage: 0, damageT: 0, hitT: 0 });
      t.c.G.visible = false;
      t.wx = t.wz = 1e6;
    }
  };
  // traffic car i on road e, s metres along it, driving dir (1 or -1) in its lane at v m/s
  window.npc = (i, e, s, dir, lane, v) => {
    const t = T.TRAFFIC[i],
      q = T.edgePos(e, s),
      ux = q.dx * dir,
      uz = q.dz * dir,
      off = T.RT[e.type].lanes[lane] * T.SIDE();
    Object.assign(t, { e, s, dir, lane, off, offCur: off, v, base: v, passT: 0, waitT: 0, stopT: 0, hitT: 0, damage: 0, lost: false, pa: null });
    t.wx = q.x - uz * off;
    t.wz = q.z + ux * off;
    t.yaw = Math.atan2(ux, uz);
    return t;
  };
  // your car standing on road e, s metres along it, facing dir, off metres to the right of the centre line
  window.stand = (e, s, dir, off) => {
    const q = T.edgePos(e, s),
      ux = q.dx * dir,
      uz = q.dz * dir;
    P.x = q.x - uz * off;
    P.z = q.z + ux * off;
    P.h = Math.atan2(ux, uz);
    P.vx = P.vz = P.r = P.slide = P.steer = P.steerS = 0;
    P.damage = P.damageT = 0;
    P.ty = P.y = surfH(P.x, P.z);
  };
  window.nearest = () => Math.min(...T.TRAFFIC.filter((t) => t.e).map((t) => Math.hypot(t.wx - P.x, t.wz - P.z)), 1e6);
};

test.describe("dials and sides", () => {
  test.beforeEach(async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    await game.eval(HELPERS);
  });

  test("the speedometer shows how fast the car is going, sideways included", async ({ game }) => {
    const r = await game.eval(() => {
      const c = /** @type {HTMLCanvasElement} */ (document.getElementById("speedo")).getContext("2d"),
        draw = c.fillText,
        read = (deg) => {
          let last = "",
            kph = "";
          c.fillText = (t) => {
            if (t === "KM/H") kph = last;
            last = t;
          };
          P.h = 1 + (deg * Math.PI) / 180;
          P.vx = (Math.sin(1) * 100) / 3.6;
          P.vz = (Math.cos(1) * 100) / 3.6;
          updateHUD(1 / 60);
          c.fillText = draw;
          return Number(kph);
        };
      const out = { straight: read(0), sliding: read(60), sideways: read(90) };
      P.vx = P.vz = 0;
      return out;
    });
    expect(r).toEqual({ straight: 100, sliding: 100, sideways: 100 });
  });

  test("the shake of a crash dies away in the rear view too: it came when you let go of REAR", async ({ game }) => {
    const r = await game.eval(() => {
      const after = (rear) => {
        shake = 0.6;
        keys.b = rear;
        for (let i = 0; i < 180; i++) updateCam(1 / 60);
        keys.b = false;
        const left = shake;
        updateCam(1 / 60);
        return left;
      };
      return { ahead: after(false), rear: after(true) };
    });
    expect(r.ahead).toBeLessThan(0.001);
    expect(r.rear).toBeCloseTo(r.ahead, 6);
  });

  test("at sea the GPS line goes straight from the boat to the place, on the small map and the big one", async ({ game }) => {
    const r = await game.eval(() => {
      const lines = (/** @type {CanvasRenderingContext2D} */ c, draw) => {
          const at = [],
            move = c.moveTo,
            to = c.lineTo,
            stroke = c.stroke;
          let path = [];
          c.moveTo = function (x, z) {
            path = [[x, z]];
            return move.call(c, x, z);
          };
          c.lineTo = function (x, z) {
            path.push([x, z]);
            return to.call(c, x, z);
          };
          c.stroke = function (...a) {
            if (c.strokeStyle === "#f2b33d" && path.length > 1) at.push(path.slice());
            return stroke.apply(c, a);
          };
          draw();
          c.moveTo = move;
          c.lineTo = to;
          c.stroke = stroke;
          return at.at(-1);
        },
        both = () => [lines(mmx, drawMini), lines(mpx, drawMap)];
      // ashore the line is the roads' route
      setGPS(PIER.x0 + 260, 300, "Buoy");
      const ashore = both().map((l) => l && l.length);
      BOAT.on = true;
      BOAT.x = PIER.x0 + 200;
      BOAT.z = 0;
      const sea = both();
      const want = [
        [BOAT.x, BOAT.z],
        [gps.t.x, gps.t.z],
      ];
      BOAT.on = false;
      clearGPS();
      return { ashore, sea, want };
    });
    for (const n of r.ashore) expect(n, "points in the line ashore").toBeGreaterThan(2);
    expect(r.sea.map((l) => l.length), "points in the line at sea").toEqual([2, 2]);
    expect(r.sea).toEqual([r.want, r.want]);
  });

  test("DRIVE ON changed with traffic about: nobody lands on you, on a rival or on another car", async ({ game, page }) => {
    const r = await game.eval(() => {
      const T = __T,
        P = T.P,
        s = highway.len / 2,
        out = [];
      // a car coming the other way, just about to pass
      for (const ahead of [4, 12, 40]) {
        clearRoads();
        stand(highway, s, 1, 6.3 * T.SIDE());
        npc(0, highway, s + ahead, -1, 1, 25);
        document.getElementById("pSide").click();
        const near = nearest();
        for (let i = 0; i < 60 * 3; i++) T.driveUpdate(1 / 60);
        out.push({ ahead, near, damage: P.damage, moved: Math.hypot(P.vx, P.vz) * 3.6 });
      }
      return out;
    });
    for (const x of r) {
      expect(x.near, `from ${x.ahead} m: nearest car after the change, metres`).toBeGreaterThan(100);
      expect(x.damage, `from ${x.ahead} m: damage`).toBe(0);
      expect(x.moved, `from ${x.ahead} m: km/h`).toBeLessThan(1);
    }
    // the whole island's traffic, twenty times over: on the new side, and never on top of each other
    const all = await game.eval(() => {
      const T = __T;
      let close = 1e9,
        wrong = 0;
      for (const t of T.TRAFFIC) t.lost = true;
      for (let k = 0; k < 20; k++) {
        for (let i = 0; i < 60; i++) T.updateTraffic(1 / 30);
        document.getElementById("pSide").click();
        const on = T.TRAFFIC.filter((t) => t.e);
        for (const t of on) {
          if (Math.sign(t.offCur) !== T.SIDE()) wrong++;
          for (const o of on) if (o !== t) close = Math.min(close, Math.hypot(o.wx - t.wx, o.wz - t.wz));
        }
      }
      return { close, wrong, cars: T.TRAFFIC.filter((t) => t.e).length };
    });
    expect(all.cars).toBeGreaterThan(5);
    expect(all.wrong).toBe(0);
    expect(all.close, "nearest two cars, metres").toBeGreaterThan(5);
    expect(await page.locator("#pSide").textContent()).toContain("DRIVE ON");
  });
});
