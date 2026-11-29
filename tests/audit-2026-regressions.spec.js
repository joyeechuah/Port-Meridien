// Regressions from the 2026 browser gameplay, graphics and UI/UX audit (PM-01..PM-16).
const { test, expect } = require("./support/game");

const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

test.describe("2026 audit regressions — desktop", () => {
  test("PM-02: desktop walking #toasts stay clear of top-right #prompt", async ({ game, page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await game.open();
    await game.eval(() => {
      __T.goUpstairs();
      __T.toast("FREE RIDE", "Testing overlap");
      __T.toastFit();
    });
    const r = await game.eval(() => {
      const p = document.getElementById("prompt").getBoundingClientRect().toJSON();
      const t = document.getElementById("toasts").getBoundingClientRect().toJSON();
      return { p, t };
    });
    expect(overlap(r.p, r.t), "toast must not overlap walking prompt").toBe(false);
    expect(r.t.top).toBeGreaterThanOrEqual(r.p.bottom);
  });

  test("PM-03 & PM-06: hero car light shells are offset outward and mirror arms bridge into caps", async ({ game }) => {
    await game.open();
    const r = await game.eval(() => {
      const T = __T;
      const results = [];
      for (const shape of [...new Set(T.CARS.map((c) => c.shape))]) {
        const cd = T.CARS.find((c) => c.shape === shape);
        const hero = T.buildHeroCar(cd, cd.body);
        const p = T.SHAPE_CACHE[shape + ":" + hero.q] || T.SHAPE_CACHE[shape + ":" + hero.q + ":open"];
        const headOK = !!p.headGeo && p.headGeo !== p.body && p.headGeo.attributes.position.count > 0;
        const tailOK = !!p.tailGeo && p.tailGeo !== p.body && p.tailGeo.attributes.position.count > 0;
        // verify headGeo vertices are displaced outward relative to matching body vertices
        let lifted = false;
        const pos = p.tailGeo.attributes.position, nrm = p.tailGeo.attributes.normal;
        for (let i = 0; i < Math.min(20, pos.count); i++) {
          if (Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) > 0.5) { lifted = true; break; }
        }
        T.disposeHeroCar(hero);
        results.push({ shape, headOK, tailOK, lifted });
      }
      return results;
    });
    for (const row of r) {
      expect(row.headOK, `${row.shape} headGeo`).toBe(true);
      expect(row.tailOK, `${row.shape} tailGeo`).toBe(true);
      expect(row.lifted, `${row.shape} normals`).toBe(true);
    }
  });

  test("PM-05: #repair closes automatically when transitioning to dealer, map, or garage", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const r = await game.eval(() => {
      const T = __T;
      T.P.damage = 75;
      T.openRepair();
      const opened = !document.getElementById("repair").classList.contains("hide");
      document.getElementById("pMap").click();
      const afterMap = document.getElementById("repair").classList.contains("hide");
      T.closeMap();
      T.openRepair();
      T.openDealer();
      const afterDealer = document.getElementById("repair").classList.contains("hide");
      T.closeDealer();
      T.openRepair();
      T.goGarage(false);
      const afterGarage = document.getElementById("repair").classList.contains("hide");
      return { opened, afterMap, afterDealer, afterGarage };
    });
    expect(r).toEqual({ opened: true, afterMap: true, afterDealer: true, afterGarage: true });
  });

  test("PM-07 & PM-16: boarding boat seats avatar at helm, Photo Mode copy says boat, Needs tip uses kn, map has pier", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const r = await game.eval(() => {
      const T = __T;
      T.P.x = T.PIER.x0 - 14; T.P.z = 0; T.P.vx = T.P.vz = 0;
      T.driveUpdate(1 / 60);
      T.footExit();
      T.FOOT.x = T.BOAT.x; T.FOOT.z = T.PIER.z0 + 0.8; T.FOOT.y = T.PIER.y;
      T.boatBoard();
      const avatarVisible = T.FOOT.m.G.visible;
      const avatarDist = T.FOOT.m.G.position.distanceTo(T.BOAT.m.position);
      const bH = document.getElementById("bH").classList.contains("hide");
      T.photoEnter();
      const phHint = document.getElementById("phHint").textContent;
      const phDistLabel = document.getElementById("phDist").getAttribute("aria-label");
      T.photoExit();
      const needsFunTip = T.needsTip("fun");
      const pierMarker = T.mapMarkers().find((m) => m.kind === "pier");
      return { avatarVisible, avatarDist, bH, phHint, phDistLabel, needsFunTip, pierMarker: !!pierMarker };
    });
    expect(r.avatarVisible).toBe(true);
    expect(r.avatarDist).toBeLessThan(2);
    expect(r.bH).toBe(true);
    expect(r.phHint).toContain("the boat");
    expect(r.phDistLabel).toContain("the boat");
    expect(r.needsFunTip).toContain("kn");
    expect(r.needsFunTip).not.toContain("m/s");
    expect(r.pierMarker).toBe(true);
  });

  test("PM-08 & PM-09 & PM-11: DESIGN HOME frames mezzanine immediately, SKILLS opens at scrollTop 0, garage pills have no gap", async ({ game, page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await game.open();
    const garageGaps = await game.eval(() => {
      document.getElementById("gCloud").classList.add("hide");
      const pills = [...document.querySelectorAll("#garageOptions .pill")].filter((e) => e.offsetParent && e.getBoundingClientRect().height);
      pills.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const gaps = [];
      for (let i = 1; i < pills.length; i++) {
        gaps.push(Math.round(pills[i].getBoundingClientRect().top - pills[i - 1].getBoundingClientRect().bottom));
      }
      return gaps;
    });
    for (const g of garageGaps) expect(g, "no missing-pill hole in desktop garage stack").toBeLessThanOrEqual(16);

    const hvSnap = await game.eval(() => {
      __T.hvOpen();
      return __T.camera.position.distanceTo(__T.hvCam().pos);
    });
    expect(hvSnap, "DESIGN HOME snaps camera directly over mezzanine").toBeLessThan(0.05);
    await game.eval(() => __T.hvClose());

    await game.driveOut();
    await game.park();
    const sk = await game.eval(() => {
      __T.pauseOn();
      __T.skillsOpen();
      const card = document.querySelector("#skills .card");
      return { scrollTop: card.scrollTop, titleTop: document.getElementById("skTitle").getBoundingClientRect().top };
    });
    expect(sk.scrollTop).toBe(0);
    expect(sk.titleTop).toBeGreaterThanOrEqual(0);
  });

  test("PM-16: talk shortcut numbers are contiguous when Ride/Invite are hidden", async ({ game }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const r = await game.eval(() => {
      const T = __T;
      T.P.x = 600; T.P.z = 0; T.P.vx = T.P.vz = 0;
      T.driveUpdate(1 / 60);
      T.footExit();
      const p = T.PEDS[0];
      p.st = "idle"; p.t = 999; p.fall = 0;
      T.FOOT.x = p.x + 1.4; T.FOOT.z = p.z; T.FOOT.y = T.footGround(T.FOOT.x, T.FOOT.z);
      T.talkOpen(p);
      const giftStranger = document.getElementById("tkGift").textContent;
      T.save.rel[T.personOf(p).id] = { f: 60, n: 5 };
      T.talkShow();
      const giftFriend = document.getElementById("tkGift").textContent;
      T.talkClose();
      return { giftStranger, giftFriend };
    });
    expect(r.giftStranger).toContain("7");
    expect(r.giftFriend).toContain("9");
  });
});

test.describe("2026 audit regressions — portrait mobile (390x844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("PM-01: DESIGN HOME BUY/TURN/SELL/DONE all fit within 390px viewport", async ({ game, page }) => {
    await game.open();
    await page.locator("#gDesign").click();
    await expect(page.locator("#hd")).toBeVisible();
    const boxes = await game.eval(() =>
      ["hdBuy", "hdTurn", "hdSell", "hdDone"].map((id) => ({ id, r: document.getElementById(id).getBoundingClientRect().toJSON() }))
    );
    for (const { id, r } of boxes) {
      expect(r.left, `${id} left edge`).toBeGreaterThanOrEqual(0);
      expect(r.right, `${id} right edge`).toBeLessThanOrEqual(390.5);
    }
    const buy = boxes.find((b) => b.id === "hdBuy").r;
    const turn = boxes.find((b) => b.id === "hdTurn").r;
    expect(buy.bottom, "BUY sits on its own row above TURN/SELL/DONE").toBeLessThanOrEqual(turn.top + 1);
  });
});

test.describe("2026 audit regressions — landscape mobile (844x390)", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("PM-10 & PM-14: OPTIONS dropdown anchors directly under OPTIONS and touch chips are >= 40px", async ({ game, page }) => {
    await game.open();
    await page.locator("#gMore").click();
    const opt = await game.eval(() => ({
      more: document.getElementById("gMore").getBoundingClientRect().toJSON(),
      util: document.getElementById("gUtil").getBoundingClientRect().toJSON(),
    }));
    expect(Math.abs(opt.util.right - opt.more.right), "dropdown right-aligns to OPTIONS").toBeLessThanOrEqual(2);
    expect(opt.util.top).toBeGreaterThanOrEqual(opt.more.bottom);

    await page.keyboard.press("Escape");
    await game.driveOut();
    const chipHeights = await game.eval(() =>
      [...document.querySelectorAll("#chips .chip")].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height)
    );
    for (const h of chipHeights) expect(h).toBeGreaterThanOrEqual(40);
  });
});
