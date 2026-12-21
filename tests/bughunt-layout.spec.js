// Layout regressions from Codex's bug hunt of 18 Dec 2026 (BUG_HUNT_2026-12-18.md: B16, B21, B22, B23, B24),
// checked across a phone held sideways (844x390), upright (390x844) and a laptop (1280x720).
const { test, expect, Game } = require("./support/game");

const VIEWS = [
  ["sideways 844x390", 844, 390, true],
  ["upright 390x844", 390, 844, true],
  ["laptop 1280x720", 1280, 720, false],
];

async function eachView(browser, baseURL, views, fn) {
  const issues = [];
  for (const [label, width, height, touch] of views) {
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
      deviceScaleFactor: touch ? 2 : 1,
    });
    const page = await ctx.newPage();
    const game = new Game(page);
    try {
      const bad = await fn(game, page, label, width, height, touch);
      for (const msg of bad) issues.push(`${label}: ${msg}`);
    } finally {
      const errs = game.errors.slice();
      await ctx.close();
      expect(errs, `${label} page/console errors`).toEqual([]);
    }
  }
  return issues;
}

test("B16 · map marker popups leave zoom +, −, ME and map controls reachable", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const issues = await eachView(browser, baseURL, VIEWS, async (game, page, _label, _w, _h, touch) => {
    await game.open();
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.openMap());
    await game.waitState("MAP");
    await game.frames(2);

    const coords = await game.eval(() => {
      const m = __T.mapMarkers().find((x) => x.kind === "dealer");
      return [__T.MV.ox + (m.x - __T.MV.cx) * __T.MV.s, __T.MV.oy + (m.z - __T.MV.cz) * __T.MV.s];
    });
    if (touch) await page.touchscreen.tap(coords[0], coords[1]);
    else await page.mouse.click(coords[0], coords[1]);
    await game.frames(2);

    return game.eval(() => {
      const bad = [];
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const box = (id) => {
        const e = document.getElementById(id);
        if (!e || e.classList.contains("hide") || !e.offsetParent) return null;
        const r = e.getBoundingClientRect();
        return r.width && r.height ? r : null;
      };
      const checkCase = (tag) => {
        const pop = box("mapPop");
        if (!pop) {
          bad.push(`${tag}: mapPop hidden`);
          return;
        }
        if (pop.left < -0.5 || pop.top < -0.5 || pop.right > innerWidth + 0.5 || pop.bottom > innerHeight + 0.5) {
          bad.push(`${tag}: mapPop outside viewport (${Math.round(pop.left)}..${Math.round(pop.right)} x ${Math.round(pop.top)}..${Math.round(pop.bottom)})`);
        }
        for (const id of ["mapZoom", "mapClose", "mapKey", "mapSide"]) {
          const ctrl = box(id);
          if (ov(pop, ctrl)) bad.push(`${tag}: mapPop overlaps #${id}`);
        }
        for (const id of ["mapIn", "mapOut", "mapMe"]) {
          const b = document.getElementById(id);
          const r = b.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!hit || (hit !== b && !b.contains(hit))) {
            bad.push(`${tag}: #${id} centre hit ${hit ? hit.id || hit.textContent.trim() : "null"}`);
          }
        }
      };

      checkCase("default Auto Gallery");

      // Also check Harbour Pier and a marker panned right beside the zoom rail
      const pier = __T.mapMarkers().find((x) => x.kind === "pier");
      if (pier) {
        __T.openMapPopup(__T.MV.ox + (pier.x - __T.MV.cx) * __T.MV.s, __T.MV.oy + (pier.z - __T.MV.cz) * __T.MV.s);
        checkCase("Harbour Pier");
      }
      const dealer = __T.mapMarkers().find((x) => x.kind === "dealer");
      const z = document.getElementById("mapZoom").getBoundingClientRect();
      __T.MV.z = 2;
      __T.MV.s = (__T.MV.s || 0.2) * 2;
      __T.MV.cx = dealer.x - (z.left - 18 - __T.MV.ox) / __T.MV.s;
      __T.MV.cz = dealer.z - ((z.top + z.bottom) / 2 - __T.MV.oy) / __T.MV.s;
      __T.openMapPopup(__T.MV.ox + (dealer.x - __T.MV.cx) * __T.MV.s, __T.MV.oy + (dealer.z - __T.MV.cz) * __T.MV.s);
      checkCase("beside zoom rail");
      return bad;
    });
  });
  expect(issues).toEqual([]);
});

test("B21 · map marker popup re-anchors or dismisses on zoom, ME recentre, and resize", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const issues = await eachView(browser, baseURL, VIEWS, async (game, page, _label, width, height) => {
    await game.open();
    await game.driveOut();
    await game.park();
    await game.eval(() => __T.openMap());
    await game.waitState("MAP");
    await game.frames(2);

    const bad = await game.eval(() => {
      const errs = [];
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const dealer = __T.mapMarkers().find((x) => x.kind === "dealer");
      const screenOf = (m) => [__T.MV.ox + (m.x - __T.MV.cx) * __T.MV.s, __T.MV.oy + (m.z - __T.MV.cz) * __T.MV.s];
      const verifyAnchor = (tag, m, prevLeft, prevTop, prevS) => {
        const pop = document.getElementById("mapPop");
        const hidden = pop.classList.contains("hide");
        const [sx, sy] = screenOf(m);
        const inView = sx >= 0 && sx <= innerWidth && sy >= 0 && sy <= innerHeight;
        if (!inView) {
          if (!hidden) errs.push(`${tag}: marker left viewport (${Math.round(sx)},${Math.round(sy)}) but mapPop stayed visible`);
          return;
        }
        if (hidden) {
          errs.push(`${tag}: marker stayed in viewport (${Math.round(sx)},${Math.round(sy)}) but mapPop hid`);
          return;
        }
        const r = pop.getBoundingClientRect();
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) {
          errs.push(`${tag}: mapPop outside viewport (${Math.round(r.left)}..${Math.round(r.right)} x ${Math.round(r.top)}..${Math.round(r.bottom)})`);
        }
        const markerMoved = Math.hypot(sx - prevS[0], sy - prevS[1]) > 20;
        if (markerMoved && Math.abs(r.left - prevLeft) < 1 && Math.abs(r.top - prevTop) < 1) {
          errs.push(`${tag}: marker moved from (${Math.round(prevS[0])},${Math.round(prevS[1])}) to (${Math.round(sx)},${Math.round(sy)}) while mapPop stayed fixed`);
        }
        for (const id of ["mapZoom", "mapClose", "mapKey", "mapSide"]) {
          const e = document.getElementById(id);
          if (e && !e.classList.contains("hide") && e.offsetParent && ov(r, e.getBoundingClientRect())) {
            errs.push(`${tag}: mapPop overlaps #${id}`);
          }
        }
      };

      // 1) Zoom 3 steps with + from default Auto Gallery selection
      let s0 = screenOf(dealer);
      __T.openMapPopup(s0[0], s0[1]);
      let r0 = document.getElementById("mapPop").getBoundingClientRect();
      for (let i = 0; i < 3; i++) document.getElementById("mapIn").click();
      verifyAnchor("zoom + x3", dealer, r0.left, r0.top, s0);

      // 2) Single zoom step where a central marker stays in view and moves on screen
      __T.closeMap();
      __T.openMap();
      const mid = __T.mapMarkers().find((m) => {
        const [x, y] = screenOf(m);
        return Math.hypot(x - __T.MV.ox, y - __T.MV.oy) > 35 && Math.hypot(x - __T.MV.ox, y - __T.MV.oy) < 110;
      }) || __T.mapMarkers()[0];
      s0 = screenOf(mid);
      __T.openMapPopup(s0[0], s0[1]);
      r0 = document.getElementById("mapPop").getBoundingClientRect();
      document.getElementById("mapIn").click();
      verifyAnchor("zoom + in-view", mid, r0.left, r0.top, s0);

      // 3) ME recentre after selecting Auto Gallery
      __T.closeMap();
      __T.openMap();
      s0 = screenOf(dealer);
      __T.openMapPopup(s0[0], s0[1]);
      r0 = document.getElementById("mapPop").getBoundingClientRect();
      document.getElementById("mapMe").click();
      verifyAnchor("ME recentre", dealer, r0.left, r0.top, s0);

      // Prepare for viewport resize check
      __T.closeMap();
      __T.openMap();
      s0 = screenOf(dealer);
      __T.openMapPopup(s0[0], s0[1]);
      return errs;
    });

    // 4) Resize open map to another orientation/size
    const next = width === 390 ? { width: 844, height: 390 } : { width: 390, height: 844 };
    const beforeResize = await game.eval(() => {
      const d = __T.mapMarkers().find((x) => x.kind === "dealer");
      const r = document.getElementById("mapPop").getBoundingClientRect();
      return { left: r.left, top: r.top, sx: __T.MV.ox + (d.x - __T.MV.cx) * __T.MV.s, sy: __T.MV.oy + (d.z - __T.MV.cz) * __T.MV.s };
    });
    await page.setViewportSize(next);
    await game.frames(3);
    const resizeErrs = await game.eval((pre) => {
      const errs = [];
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const d = __T.mapMarkers().find((x) => x.kind === "dealer");
      const sx = __T.MV.ox + (d.x - __T.MV.cx) * __T.MV.s, sy = __T.MV.oy + (d.z - __T.MV.cz) * __T.MV.s;
      const pop = document.getElementById("mapPop");
      const inView = sx >= 0 && sx <= innerWidth && sy >= 0 && sy <= innerHeight;
      if (!inView) {
        if (!pop.classList.contains("hide")) errs.push("resize: marker off-screen but mapPop visible");
      } else if (pop.classList.contains("hide")) {
        errs.push("resize: marker in viewport but mapPop hidden");
      } else {
        const r = pop.getBoundingClientRect();
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) {
          errs.push(`resize: mapPop outside ${innerWidth}x${innerHeight} (${Math.round(r.left)}..${Math.round(r.right)} x ${Math.round(r.top)}..${Math.round(r.bottom)})`);
        }
        if (Math.hypot(sx - pre.sx, sy - pre.sy) > 20 && Math.abs(r.left - pre.left) < 1 && Math.abs(r.top - pre.top) < 1) {
          errs.push("resize: mapPop stayed at old coordinates");
        }
        for (const id of ["mapZoom", "mapClose", "mapKey", "mapSide"]) {
          const e = document.getElementById(id);
          if (e && !e.classList.contains("hide") && e.offsetParent && ov(r, e.getBoundingClientRect())) {
            errs.push(`resize: mapPop overlaps #${id}`);
          }
        }
      }
      return errs;
    }, beforeResize);
    await page.setViewportSize({ width, height });
    return [...bad, ...resizeErrs];
  });
  expect(issues).toEqual([]);
});

test("B22 · armed time trial event panel stays clear of health and PISTOL ammo readout", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const views = [...VIEWS, ["small sideways 640x360", 640, 360, true]];
  const issues = await eachView(browser, baseURL, views, async (game) => {
    await game.open();
    await game.eval(() => document.getElementById("gGun").click());
    await game.driveOut();
    const errs = [];
    for (const withGhost of [false, true]) {
      await game.eval((withGhost) => {
        const T = __T;
        if (T.ev) T.endEvent();
        if (withGhost) {
          const R = T.EVENTS[0].route, d = [];
          for (let k = 0; k * 3 < R.len; k++) {
            const q = T.edgePos(R, k * 3);
            d.push(+q.x.toFixed(1), +q.z.toFixed(1), +Math.atan2(q.dx, q.dz).toFixed(2), k * 3);
          }
          T.save.ghost[T.EVENTS[0].id] = { c: T.curCar().id, t: R.len / 30, d };
          T.save.rec[T.EVENTS[0].id] = R.len / 30;
        }
        T.P.damage = 35;
        T.startEvent(T.EVENTS[0]);
        for (let i = 0; i < 8; i++) T.driveUpdate(0.05);
        document.getElementById("toasts").replaceChildren();
      }, withGhost);
      await game.frames(2);
      const bad = await game.eval((tag) => {
        const out = [];
        const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
        const box = (sel) => {
          const e = document.querySelector(sel);
          if (!e || e.classList.contains("hide")) return null;
          const r = e.getBoundingClientRect();
          return r.width && r.height && getComputedStyle(e).display !== "none" ? r : null;
        };
        const ev = box("#evhud"), gun = box("#gunHud"), txt = box("#gunTxt");
        if (!ev || !gun || !txt) {
          out.push(`${tag}: missing HUD (#evhud=${!!ev}, #gunHud=${!!gun}, #gunTxt=${!!txt})`);
          return out;
        }
        if (!document.getElementById("gunTxt").textContent.includes("PISTOL")) {
          out.push(`${tag}: gunTxt missing PISTOL (${document.getElementById("gunTxt").textContent})`);
        }
        if (ev.left < -0.5 || ev.right > innerWidth + 0.5 || ev.top < -0.5 || ev.bottom > innerHeight + 0.5) {
          out.push(`${tag}: #evhud outside viewport (${Math.round(ev.left)}..${Math.round(ev.right)})`);
        }
        if (ov(ev, gun) || ov(ev, txt)) {
          out.push(`${tag}: #evhud (${Math.round(ev.left)}..${Math.round(ev.right)} x ${Math.round(ev.top)}..${Math.round(ev.bottom)}) overlaps #gunHud (${Math.round(gun.left)}..${Math.round(gun.right)} x ${Math.round(gun.top)}..${Math.round(gun.bottom)})`);
        }
        for (const sel of ["#tl .money", "#damageHud", "#tl .lvl", "#tl .loc", "#speedo", "#chips", "#mini"]) {
          const b = box(sel);
          if (ov(ev, b)) out.push(`${tag}: #evhud overlaps ${sel}`);
          if (sel !== "#damageHud" && ov(gun, b)) out.push(`${tag}: #gunHud overlaps ${sel}`);
        }
        return out;
      }, withGhost ? "ghost" : "plain");
      errs.push(...bad);
    }
    return errs;
  });
  expect(issues).toEqual([]);
});

test("B23 · garage night-time Rest and Sleep controls stay clear of MY GARAGE instructions", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const views = [...VIEWS, ["small upright 375x667", 375, 667, true]];
  const issues = await eachView(browser, baseURL, views, async (game, _page, _label, _w, height) => {
    await game.open();
    await game.eval(() => {
      const T = __T;
      T.save.todMode = 0;
      T.save.tod = 23;
      [0, 1, 2].forEach((i) => T.relSet(i, 99, 4));
      T.homePlace("single", 6, 7);
      T.homePlace("tv", 13, 4);
      T.homePlace("fridge", 19, 4);
      T.homePlace("stool", 23, 4);
      T.homeBuild();
      T.guestSync();
      T.restSync();
    });
    await game.frames(2);
    return game.eval((h) => {
      const out = [];
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const box = (sel) => {
        const e = document.querySelector(sel);
        if (!e || e.classList.contains("hide")) return null;
        const r = e.getBoundingClientRect();
        return r.width && r.height && getComputedStyle(e).display !== "none" ? r : null;
      };
      const title = box("#gtitle"), hint = box("#ghint"), rest = box("#gRest"), sleep = box("#gSleep");
      if (!title || !rest || !sleep) {
        out.push(`missing garage elements (title=${!!title}, rest=${!!rest}, sleep=${!!sleep})`);
        return out;
      }
      if (h > 520 && !hint) out.push("#ghint hidden on tall viewport");
      const pills = ["#gMore", "#gMus", "#gCloud", "#gGun", "#gRest", "#gSleep", "#gSnack", "#gPlay", "#gGuest", "#gParty"]
        .map((s) => [s, box(s)])
        .filter(([, b]) => b);
      for (const [sel, b] of pills) {
        if (ov(b, title)) out.push(`${sel} (${Math.round(b.left)}..${Math.round(b.right)} x ${Math.round(b.top)}..${Math.round(b.bottom)}) overlaps #gtitle (${Math.round(title.left)}..${Math.round(title.right)} x ${Math.round(title.top)}..${Math.round(title.bottom)})`);
        if (hint && ov(b, hint)) out.push(`${sel} overlaps #ghint`);
        for (const nav of ["#gprev", "#gnext"]) {
          const nb = box(nav);
          if (ov(b, nb)) out.push(`${sel} overlaps ${nav}`);
        }
      }
      return out;
    }, height);
  });
  expect(issues).toEqual([]);
});

test("B24 · toast notices stay clear of blocking menu buttons and trial countdowns", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  const issues = await eachView(browser, baseURL, VIEWS, async (game, page) => {
    await game.open();
    await game.eval(() => document.getElementById("gGun").click());
    await game.driveOut();
    // The page's own frames keep running between Playwright calls. A loaded runner can
    // spend more than the 0.8 s left on "3" before the countdown check. Freeze those
    // frames so only this test's steps move the countdown.
    await game.eval(() => { window.__DTMAX = 1e-9; });

    // 1) Abandoning a contract from Pause -> Contracts -> close submenu
    const pauseBad = await game.eval(() => {
      const T = __T;
      T.jobStart(T.JOBS[0]);
      T.pauseOn();
      T.jobsOpen();
      document.getElementById("jbAbandon").click();
      T.jobsClose();
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const card = document.querySelector("#pause .card").getBoundingClientRect();
      const shown = [...document.querySelectorAll("#toasts>.toast")].filter((t) => {
        const s = getComputedStyle(t), ps = getComputedStyle(t.parentElement);
        return s.display !== "none" && s.visibility !== "hidden" && ps.display !== "none" && ps.visibility !== "hidden" && t.getClientRects().length > 0;
      });
      const out = [];
      for (const t of shown) {
        const r = t.getBoundingClientRect();
        if (ov(r, card)) out.push(`pause: toast "${t.firstChild?.textContent}" overlaps #pause .card`);
      }
      return out;
    });

    // Resuming from Pause surfaces the deferred notice on the HUD
    const resumedShown = await game.eval(() => {
      __T.pauseOff();
      __T.toastFit();
      return [...document.querySelectorAll("#toasts>.toast")]
        .filter((t) => getComputedStyle(t).display !== "none" && getComputedStyle(t.parentElement).display !== "none" && t.getClientRects().length > 0)
        .map((t) => t.textContent)
        .join(" | ");
    });
    if (!resumedShown.includes("CONTRACT ABANDONED")) {
      pauseBad.push(`resume: expected CONTRACT ABANDONED toast after closing Pause, got "${resumedShown}"`);
    }

    // 2) Starting a time trial while four recent notices are on screen
    const trialBad = await game.eval(() => {
      const T = __T;
      document.getElementById("toasts").replaceChildren();
      T.toast("TEST DRIVE", "Pip S · 90 seconds, then it goes back to the dealer");
      T.toast("TEST DRIVE", "Pip S · 90 seconds, then it goes back to the dealer");
      T.toast("FREE RIDE", "Explore Port Meridien. Tap MAP to plan a route.");
      T.toast("FREE RIDE", "Explore Port Meridien. Tap MAP to plan a route.");
      T.startEvent(T.EVENTS[0]);
      for (let i = 0; i < 4; i++) T.driveUpdate(0.05);
      T.toastFit();
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const box = (sel) => {
        const e = document.querySelector(sel);
        if (!e || e.classList.contains("hide") || e.classList.contains("off")) return null;
        const r = e.getBoundingClientRect();
        return r.width && r.height && getComputedStyle(e).display !== "none" ? r : null;
      };
      const out = [];
      const count = box("#count");
      if (!count || document.getElementById("count").textContent !== "3") {
        out.push(`trial: expected #count "3", got ${count ? document.getElementById("count").textContent : "hidden"}`);
        return out;
      }
      const shown = [...document.querySelectorAll("#toasts>.toast")].filter(
        (t) => getComputedStyle(t).display !== "none" && getComputedStyle(t.parentElement).display !== "none" && getComputedStyle(t.parentElement).visibility !== "hidden" && t.getClientRects().length > 0
      );
      // (on a phone held sideways the notices wait out the countdown, which leaves no room for them; checked after GO below)
      if (!shown.length) {
        if (!document.getElementById("toasts").classList.contains("hold")) out.push("trial: no toast visible or held during countdown");
        return out;
      }
      const checks = ["#count", "#evhud", "#tl .money", "#tl .lvl", "#tl .loc", "#gunHud", "#mini", "#speedo", "#chips", "#bL", "#bR", "#bH", "#bF", "#bG", "#bB"]
        .map((s) => [s, box(s)])
        .filter(([, b]) => b);
      for (const t of shown) {
        const tr = t.getBoundingClientRect();
        for (const [sel, b] of checks) {
          if (ov(tr, b)) out.push(`trial: toast overlaps ${sel}`);
        }
      }
      return out;
    });

    // after GO the held notices come up, clear of the event panel and the pads
    await game.eval(() => { for (let i = 0; i < 120 && __T.ev && __T.ev.phase === "count"; i++) __T.driveUpdate(0.05); });
    // (GO stays up 600 ms on a real timer)
    await page.waitForFunction(() => document.getElementById("count").classList.contains("hide"), null, { timeout: 5000 });
    const goBad = await game.eval(() => {
      const T = __T;
      T.toastFit();
      const ov = (a, b) => !!(a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1);
      const box = (sel) => {
        const e = document.querySelector(sel);
        if (!e || e.classList.contains("hide") || e.classList.contains("off")) return null;
        const r = e.getBoundingClientRect();
        return r.width && r.height && getComputedStyle(e).display !== "none" ? r : null;
      };
      const shown = [...document.querySelectorAll("#toasts>.toast")].filter(
        (t) => getComputedStyle(t).display !== "none" && getComputedStyle(t.parentElement).visibility !== "hidden" && t.getClientRects().length > 0
      );
      if (!shown.length) return ["after GO: no notice shown"];
      const out = [];
      for (const t of shown) for (const sel of ["#evhud", "#gunHud", "#mini", "#speedo", "#chips", "#bL", "#bR", "#bH", "#bF", "#bG", "#bB"]) {
        if (ov(t.getBoundingClientRect(), box(sel))) out.push(`after GO: toast overlaps ${sel}`);
      }
      return out;
    });

    return [...pauseBad, ...trialBad, ...goBad];
  });
  expect(issues).toEqual([]);
});
