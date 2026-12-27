// Phone faults from the full check of 23 Dec 2026: buttons a finger couldn't press (its bugs 1, 2, 4 and 23).
const { test, expect } = require("./support/game");

const phone = (width, height) => ({ viewport: { width, height }, isMobile: true, hasTouch: true });
// of these buttons, the ones a finger on their middle doesn't reach, or that aren't whole on the screen
const unreachable = (game, ids) =>
  game.eval((ids) => ids.filter((id) => {
    const el = document.getElementById(id), r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !at || !el.contains(at) || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth;
  }), ids);
// pairs of these that lie over one another, by what is drawn (the text itself, not the full width of its line)
const overlaps = (game, over, under) =>
  game.eval(([over, under]) => {
    const box = (e) => { if (e.matches("button")) return e.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
    const seen = (sel) => [...document.querySelectorAll(sel)].map((e) => [e.id || e.className || e.textContent, box(e)]).filter(([, b]) => b.width && b.height);
    const out = [];
    for (const [a, x] of seen(over)) for (const [b, y] of seen(under))
      if (x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom) out.push(`${a} over ${b}`);
    return [...new Set(out)];
  }, [over, under]);
const middle = async (page, sel) => {
  const b = await page.locator(sel).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const tap = async (page, sel) => { const p = await middle(page, sel); await page.touchscreen.tap(p.x, p.y); };

// The bar with the car's name and colours lay over the arrows, its see-through top part included. Cars with an eleventh
// colour have a second row of them, which makes the bar taller
for (const [w, h] of [[750, 342], [800, 360], [740, 300], [640, 360], [640, 280], [568, 320]]) {
  test.describe(`phone held sideways, ${w}x${h}`, () => {
    test.use(phone(w, h));

    test("the garage's arrows can be pressed with any car", async ({ game, page }) => {
      const owned = "golf mini mx5 mustang challenger tt m3 rrsport gtr amggt chiron sf90".split(" ");
      await game.open({ realFonts: true, save: { v: 3, cr: 1000, owned, cur: "golf" } });
      const name = () => page.locator("#gbar .md").textContent();
      const dead = [];
      for (let i = 0; i < owned.length; i++) {
        const bad = await unreachable(game, ["gprev", "gnext"]);
        bad.push(...await overlaps(game, "#gprev, #gnext", "#gbar .mk, #gbar .md, #gbar .yr, #gbar button, #garageOptions button"));
        if (bad.length) dead.push(`${await name()}: ${bad}`);
        await game.eval(() => $("gnext").click());
      }
      expect(dead).toEqual([]);
      // nor do they lie over the pills, with all of those on that can be: HANG OUT, the lowest, is there with a friend
      // over (as SEE THEM OFF with a party), and the rows above it with a fridge and a games console at home, and with the
      // bathroom and fitness pieces of Life 2
      for (const mode of ["friend", "party"]) {
        await game.eval((mode) => {
          const i = PEOPLE.reduce((a, q, k) => (q.name.length > PEOPLE[a].name.length ? k : a), 0);
          for (const k of [0, 1, 2, i]) save.rel[k] = { f: 95, n: 3 };
          GUEST.who = mode === "friend" ? PEOPLE[i] : null; GUEST.done = false;
          PARTY.ids = mode === "party" ? [0, 1, 2] : []; PARTY.active = mode === "party";
          guestSync("GARAGE");
          for (const id of ["gSnack", "gPlay", "gCloud", "gWash", "gWorkout"]) $(id).classList.remove("hide");
          $("gWash").textContent = "WASH · HYGIENE 100"; $("gWorkout").textContent = "WORK OUT · FITNESS 10";
        }, mode);
        await expect(page.locator(mode === "friend" ? "#gGuest" : "#gParty")).toBeVisible();
        expect(await overlaps(game, "#gprev, #gnext", "#gui .pill"), mode).toEqual([]);
        expect(await unreachable(game, ["gprev", "gnext"]), mode).toEqual([]);
      }
      const first = await name();
      await tap(page, "#gnext");
      await expect.poll(name).not.toBe(first);
      await tap(page, "#gprev");
      await expect.poll(name).toBe(first);
    });
  });
}

// CANCEL and APPLY ended up below the screen, and nothing scrolled to them
for (const [w, h] of [[375, 553], [360, 560], [320, 568], [667, 331], [740, 300], [640, 280]]) {
  test.describe(`Customise on a short screen, ${w}x${h}`, () => {
    test.use(phone(w, h));

    test("CANCEL and APPLY are on the screen, and so is some of the list", async ({ game, page }) => {
      await game.open({ realFonts: true });
      await game.eval(() => custOpen());
      expect(await unreachable(game, ["cuCancel", "cuApply"])).toEqual([]);
      expect(await game.eval(() => {
        const l = $("cuList").getBoundingClientRect(), foot = document.querySelector("#cust .cuf").getBoundingClientRect();
        return Math.round(Math.min(l.bottom, foot.top) - l.top);
      })).toBeGreaterThanOrEqual(56);
      await tap(page, "#cuCancel");
      await expect(page.locator("#cust")).toBeHidden();
    });
  });
}

test.describe("Customise, the phone turned", () => {
  test.use(phone(375, 667));

  test("the panel made smaller while upright is whole again held sideways, where no button could undo it", async ({ game, page }) => {
    await game.open({ realFonts: true });
    await game.eval(() => custOpen());
    await tap(page, "#cuMin");
    await expect(page.locator("#cuList")).toBeHidden();
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(page.locator("#cuList")).toBeVisible();
    expect(await unreachable(game, ["cuCancel", "cuApply"])).toEqual([]);
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(page.locator("#cuList")).toBeHidden();
    await tap(page, "#cuMin");
    await expect(page.locator("#cuList")).toBeVisible();
  });
});

// The dealer's bar lay over its list of cars in the same way
for (const [w, h] of [[320, 568], [568, 320], [640, 280]]) {
  test.describe(`the dealer on a small screen, ${w}x${h}`, () => {
    test.use(phone(w, h));

    test("a finger picks a car from the list", async ({ game, page }) => {
      await game.open({ realFonts: true });
      await game.driveOut();
      await game.park();
      await game.eval(() => { openDealer(); $("dList").children[2].id = "pickMe"; $("pickMe").scrollIntoView({ block: "nearest", inline: "center" }); });
      expect(await unreachable(game, ["pickMe"])).toEqual([]);
      await tap(page, "#pickMe");
      await expect(page.locator("#pickMe")).toHaveClass(/\bon\b/);
      expect(await overlaps(game, "#dList button", "#dBar .mk, #dBar .md, #dBar .yr, #dBar button")).toEqual([]);
    });
  });
}

// While one finger is down the browser makes no click for another finger's tap, so with a thumb on GAS or on the
// walking stick these buttons did nothing
test.describe("a second finger, phone held sideways", () => {
  test.use(phone(844, 390));

  async function fingers(page) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    let thumb = null;
    return {
      hold: async (sel) => { thumb = { ...(await middle(page, sel)), id: 1 }; await send("touchStart", thumb); },
      release: async () => { await send("touchEnd", thumb); thumb = null; await page.waitForTimeout(60); },
      // another finger's tap, lifted `slide` px to the side of where it landed
      tap: async (sel, slide = 0) => {
        const p = { ...(await middle(page, sel)), id: 2 }, end = { ...p, x: p.x + slide };
        await send("touchStart", thumb, p);
        await page.waitForTimeout(60);
        if (slide) await send("touchMove", thumb, end);
        await send("touchEnd", end);
        await page.waitForTimeout(60);
      },
    };
  }

  test("with GAS held, the buttons around the screen still work, once per tap", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const f = await fingers(page);
    const now = () => game.eval(() => ({ state, cam: camMode, gas: !!pad.G }));
    const cam = (await now()).cam;
    await f.hold("#bG");
    await f.tap("#chCam");
    const turned = await now();
    expect([turned.cam !== cam, turned.gas]).toEqual([true, true]);
    // one tap is one press: back round to the first camera after as many taps as there are cameras
    const cams = [turned.cam];
    while (cams.length < 8 && cams.at(-1) !== cam) { await f.tap("#chCam"); cams.push((await now()).cam); }
    expect(new Set(cams).size).toBe(cams.length);
    // lifted away from the button, it isn't a press
    await f.tap("#chMap", -140);
    expect((await now()).state).toBe("DRIVE");
    await f.tap("#chMap");
    expect((await now()).state).toBe("MAP");
    await f.release();
    await game.eval(() => closeMap());
    await f.hold("#bG");
    await f.tap("#chPause");
    expect((await now()).state).toBe("PAUSE");
    await f.release();
    await game.eval(() => { pauseOff(); P.damage = 40; updateHUD(0); });
    await f.hold("#bG");
    await f.tap("#damageHud");
    await expect(page.locator("#repair")).toBeVisible();
    await f.release();
  });

  test("getting out with the handbrake held, and back in with a thumb on the walking stick", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const f = await fingers(page);
    await f.hold("#bH");
    await f.tap("#chFoot");
    await expect.poll(() => game.eval(() => FOOT.on)).toBe(true);
    await f.release();
    await expect(page.locator("#prompt")).toBeVisible();
    await f.hold("#footStick");
    await f.tap("#prompt");
    await expect.poll(() => game.eval(() => FOOT.on)).toBe(false);
    await f.release();
  });

  test("a race's opening card answers a finger while the thumb that drove there is still on GAS", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const f = await fingers(page);
    await f.hold("#bG");
    await game.eval(() => openIntro(EVENTS.find((e) => e.type === "race")));
    await expect(page.locator("#intro")).toBeVisible();
    await f.tap("#iNo");
    await expect(page.locator("#intro")).toBeHidden();
    expect(await game.eval(() => state)).toBe("DRIVE");
    await f.release();
  });
});
