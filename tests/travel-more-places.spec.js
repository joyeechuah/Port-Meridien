// TRAVEL THERE for the Market Kitchen, the benches by the fountain and the Harbour Pier.
const { test, expect } = require("./support/game");

const PLACES = ["Market Kitchen", "Benches by the fountain", "Harbour Pier"];

const VIEWS = [
  { name: "computer", viewport: { width: 1280, height: 720 } },
  { name: "phone landscape", viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "phone portrait", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
];

async function openPlace(game, page, name) {
  const at = await game.eval((name) => {
    openMap();
    const m = mapMarkers().find((x) => x.name === name);
    MV.z = 10;
    MV.cx = m.x;
    MV.cz = m.z;
    mapLayout();
    return { x: MV.ox, y: MV.oy };
  }, name);
  await game.waitState("MAP");
  await page.mouse.click(at.x, at.y);
  await expect(page.locator("#mapPop", { hasText: name })).toBeVisible();
}

async function landed(game, name) {
  const dist = await game.travel(name);
  const r = await game.eval((name) => {
    const m = mapMarkers().find((x) => x.name === name),
      nr = nearestRoadGlobal(P.x, P.z, false),
      along = nr ? Math.abs(Math.sin(P.h) * nr.dx + Math.cos(P.h) * nr.dz) : 0;
    return {
      dist: Math.hypot(P.x - m.x, P.z - m.z),
      onRoad: P.onRoad,
      water: !!P.water,
      pier: onPier(P.x, P.z),
      along,
      foot: FOOT.on,
      boat: typeof BOAT !== "undefined" && BOAT.on,
      roadD: nr ? nr.d : 99,
    };
  }, name);
  return { clickDist: dist, ...r };
}

for (const view of VIEWS) {
  test.describe(view.name, () => {
    test.use({
      viewport: view.viewport,
      isMobile: !!view.isMobile,
      hasTouch: !!view.hasTouch,
      deviceScaleFactor: view.deviceScaleFactor || 1,
    });

    test("TRAVEL THERE puts the car on a road near the kitchen, the benches and the pier", async ({ game }) => {
      await game.open();
      await game.driveOut();
      for (const name of PLACES) {
        const r = await landed(game, name);
        expect(r.clickDist, name + " click distance").toBeLessThan(60);
        expect(r.dist, name + " metres from the place").toBeLessThan(60);
        expect(r.onRoad, name + " on a road").toBe(true);
        expect(r.along, name + " facing along the road").toBeGreaterThan(0.9);
        expect(r.roadD, name + " metres from the road centre").toBeLessThan(4);
        expect(r.pier, name + " on the pier").toBe(false);
        expect(r.water, name + " in the sea").toBe(false);
        expect(r.foot, name + " still on foot").toBe(false);
        expect(r.boat, name + " still aboard").toBe(false);
      }
      expect(game.errors).toEqual([]);
    });
  });
}

test("TRAVEL THERE stays hidden in a race, a test drive, a contract and while wanted", async ({ game, page }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  await game.eval(() => {
    window.__DTMAX = 1e-9;
  });

  for (const name of PLACES) {
    await openPlace(game, page, name);
    await expect(page.locator("#mapPop").getByRole("button", { name: "TRAVEL THERE" }), "open road · " + name).toHaveCount(1);
    await game.eval(() => closeMap());
    await game.waitState("DRIVE");
  }

  const hidden = async (label) => {
    for (const name of PLACES) {
      await openPlace(game, page, name);
      await expect(page.locator("#mapPop").getByRole("button", { name: "TRAVEL THERE" }), label + " · " + name).toHaveCount(0);
      await game.eval(() => closeMap());
      await game.waitState("DRIVE");
    }
  };

  await game.eval(() => {
    startEvent(EVENTS.find((e) => e.type === "race"));
    ev.phase = "run";
  });
  expect(await game.eval(() => !!ev)).toBe(true);
  await hidden("race");
  await game.eval(() => finishEvent(false));
  await page.getByRole("button", { name: "CONTINUE" }).click();
  await game.waitState("DRIVE");

  await game.eval(() => {
    const rental = CARS.find((c) => !save.owned.includes(c.id));
    openDealer(rental.id);
    startTestDrive(rental.id);
  });
  await game.waitState("DRIVE");
  expect(await game.eval(() => !!testDrive)).toBe(true);
  await hidden("test drive");
  await game.eval(() => finishTestDrive());
  await game.waitState("DRIVE");

  expect(await game.eval(() => jobStart(JOBS[0]))).toBe(true);
  await hidden("contract");
  await game.eval(() => jobEnd(false));

  await game.eval(() => {
    WANTED.lvl = 1;
  });
  await hidden("wanted");
  expect(game.errors).toEqual([]);
});
