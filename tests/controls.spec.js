// Controls: STEERING sensitivity, a game controller (simulated through the browser's Gamepad API) and tilt-to-steer
// on phones (simulated orientation events). A real controller and a real phone still need a check by hand.
const { test, expect } = require("./support/game");

// a fake standard-layout controller the test can press: window.__pad
const FAKE_PAD = () => {
  const pad = { id: "Test pad", index: 0, connected: true, mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0], buttons: [] };
  for (let i = 0; i < 17; i++) pad.buttons.push({ pressed: false, touched: false, value: 0 });
  window.__pad = pad;
  window.__press = (i, v = 1) => {
    pad.buttons[i].value = v;
    pad.buttons[i].pressed = v > 0.5;
  };
  Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => [pad, null, null, null] });
};

// a run at a steady 80 km/h on a straight, with a 0.3 s press of D, and the heading change 1 s later
const TAP = () => {
  const T = __T,
    P = T.P;
  T.save.assist = false;
  T.resetToRoad(false);
  const f = { x: Math.sin(P.h), z: Math.cos(P.h) };
  P.vx = f.x * 22.2;
  P.vz = f.z * 22.2;
  const h0 = P.h;
  T.keys.d = true;
  for (let i = 0; i < 18; i++) T.driveUpdate(1 / 60);
  T.keys.d = false;
  for (let i = 0; i < 42; i++) T.driveUpdate(1 / 60);
  return Math.abs(((P.h - h0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
};

test.describe("controls", () => {
  test("STEERING sensitivity: LOW turns in more slowly than NORMAL, HIGH faster; it's saved", async ({ game, page }) => {
    await game.open();
    await game.driveOut();
    await game.park();
    const turn = {};
    for (const s of [0, 1, 2]) {
      await game.eval((s) => (__T.save.steer = s), s);
      await game.park();
      turn[s] = await game.eval(TAP);
    }
    test.info().annotations.push({ type: "heading change (rad) after a 0.3 s press at 80 km/h", description: JSON.stringify(turn) });
    expect(turn[0]).toBeLessThan(turn[1] * 0.9);
    expect(turn[2]).toBeGreaterThan(turn[1] * 1.1);
    await game.eval(() => (__T.save.steer = 1));
    await game.key("Escape");
    await game.waitState("PAUSE");
    await expect(page.locator("#pSteer")).toHaveText("STEERING: NORMAL");
    await page.locator("#pSteer").click();
    await expect(page.locator("#pSteer")).toHaveText("STEERING: HIGH");
    expect((await game.readSave()).steer).toBe(2);
    // on a computer there's no tilt switch
    await expect(page.locator("#pTilt")).toBeHidden();
  });

  test("a controller drives: triggers as gas and brake (part-way is gentler), the stick steers, buttons pause and open the map", async ({ game, page }) => {
    await page.addInitScript(FAKE_PAD);
    await game.open();
    await game.driveOut();
    await game.park();
    // real frames read the controller once each; the steps below run inside one evaluate, so they read it themselves
    await game.eval(() => (window.__poll = __T.pollPad));
    const full = await game.eval(() => {
      const T = __T,
        P = T.P;
      T.save.assist = false;
      T.resetToRoad(false);
      __press(7, 1);
      for (let i = 0; i < 180; i++) {
        __poll();
        T.driveUpdate(1 / 60);
      }
      __press(7, 0);
      return Math.hypot(P.vx, P.vz) * 3.6;
    });
    await game.park();
    const half = await game.eval(() => {
      const T = __T,
        P = T.P;
      T.resetToRoad(false);
      __press(7, 0.4);
      for (let i = 0; i < 180; i++) {
        __poll();
        T.driveUpdate(1 / 60);
      }
      __press(7, 0);
      return Math.hypot(P.vx, P.vz) * 3.6;
    });
    expect(full, "km/h after 3 s, trigger all the way").toBeGreaterThan(40);
    expect(half, "km/h after 3 s, trigger 40% of the way").toBeLessThan(full * 0.85);
    expect(half).toBeGreaterThan(5);
    // stick right at speed: the car turns right (heading decreases), half the stick turns it less
    const turn = await game.eval(() => {
      const T = __T,
        P = T.P,
        out = {};
      for (const x of [1, 0.4]) {
        T.resetToRoad(false);
        const f = { x: Math.sin(P.h), z: Math.cos(P.h) };
        P.vx = f.x * 20;
        P.vz = f.z * 20;
        const h0 = P.h;
        __pad.axes[0] = x;
        for (let i = 0; i < 30; i++) {
          __poll();
          T.driveUpdate(1 / 60);
        }
        __pad.axes[0] = 0;
        out[x] = ((h0 - P.h + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      }
      return out;
    });
    expect(turn[1], "radians turned right, full stick").toBeGreaterThan(0.05);
    expect(turn[0.4]).toBeGreaterThan(0);
    expect(turn[0.4]).toBeLessThan(turn[1]);
    // the left trigger brakes
    const braked = await game.eval(() => {
      const T = __T,
        P = T.P;
      T.resetToRoad(false);
      const f = { x: Math.sin(P.h), z: Math.cos(P.h) };
      P.vx = f.x * 20;
      P.vz = f.z * 20;
      __press(6, 1);
      for (let i = 0; i < 30; i++) {
        __poll();
        T.driveUpdate(1 / 60);
      }
      __press(6, 0);
      return Math.hypot(P.vx, P.vz) * 3.6;
    });
    // (the brake builds up from 6 to 13 m/s² over a second, so half a second takes off about 13 km/h)
    expect(braked, "km/h after 0.5 s of full brake from 72").toBeLessThan(63);
    // Start pauses and resumes; View opens and closes the map; Y changes camera (real frames read the pad)
    const tap = async (i) => {
      await game.eval((i) => __press(i, 1), i);
      await game.frames(3);
      await game.eval((i) => __press(i, 0), i);
      await game.frames(3);
    };
    await tap(9);
    await game.waitState("PAUSE");
    // B closes a screen opened from the pause menu first, then the menu
    await page.locator("#pJobs").click();
    await expect(page.locator("#jobs")).toBeVisible();
    await tap(1);
    await expect(page.locator("#jobs")).toBeHidden();
    expect(await game.state()).toBe("PAUSE");
    await tap(9);
    await game.waitState("DRIVE");
    await tap(8);
    await game.waitState("MAP");
    await tap(1);
    await game.waitState("DRIVE");
    // in the dealership, A buys the car shown and X takes it for a test drive
    await game.eval(() => __T.openDealer());
    await game.waitState("DEALER");
    const buy = await game.eval(() => ({ cr: __T.save.cr, owned: __T.save.owned.length, id: __T.CARS[__T.dSel].id, price: __T.CARS[__T.dSel].price }));
    await tap(0);
    expect(await game.eval(() => ({ cr: __T.save.cr, owned: __T.save.owned.length }))).toEqual({ cr: buy.cr - buy.price, owned: buy.owned + 1 });
    await game.eval(() => __T.dPick(__T.CARS.findIndex((c) => !__T.save.owned.includes(c.id))));
    await tap(2);
    await game.waitState("DRIVE");
    expect(await game.eval(() => !!__T.testDrive)).toBe(true);
    await game.eval(() => __T.endTestDrive());
    await game.waitState("DEALER");
    await tap(1);
    await game.waitState("DRIVE");
    const cam0 = await game.eval(() => __T.camMode);
    await tap(3);
    expect(await game.eval(() => __T.camMode)).toBe((cam0 + 1) % 4);
  });
});

test.describe("controller throttle", () => {
  test("a light trigger never gives more throttle than it asks for, from a standstill or easing off", async ({ game, page }) => {
    await page.addInitScript(FAKE_PAD);
    await game.open();
    await game.driveOut();
    await game.park();
    const r = await game.eval(() => {
      const T = __T,
        P = T.P,
        out = {};
      T.save.assist = false;
      T.save.auto = false;
      for (const v of [0.2, 0.5]) {
        T.resetToRoad(false);
        P.vx = P.vz = 0;
        P.thr = 0;
        __press(7, v);
        let most = 0;
        for (let i = 0; i < 120; i++) {
          T.pollPad();
          T.driveUpdate(1 / 60);
          most = Math.max(most, P.thr);
        }
        out[v] = +most.toFixed(4);
      }
      // easing off while moving: down to the new amount, not below or above it
      __press(7, 0.3);
      for (let i = 0; i < 60; i++) {
        T.pollPad();
        T.driveUpdate(1 / 60);
      }
      out.eased = +P.thr.toFixed(4);
      __press(7, 0);
      T.pollPad();
      return out;
    });
    test.info().annotations.push({ type: "most throttle for a light trigger", description: JSON.stringify(r) });
    // it used to build to 87% for a 20% trigger in a second at a crawl
    expect(r[0.2]).toBeLessThanOrEqual(0.2);
    expect(r[0.2]).toBeGreaterThan(0.19);
    expect(r[0.5]).toBeLessThanOrEqual(0.5);
    expect(r.eased).toBeCloseTo(0.3, 3);
  });
});

test.describe("tilt steering", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("is off until switched on in the pause menu; then level is straight ahead and tilting the phone steers", async ({ game, page }) => {
    // the player allows motion access when asked (phones that ask, such as iPhones, need a tap on the switch for it)
    await page.addInitScript(() => {
      if (window.DeviceOrientationEvent) DeviceOrientationEvent.requestPermission = () => Promise.resolve("granted");
    });
    await game.open();
    await game.driveOut();
    await game.park();
    const tilt = (beta, gamma) => game.eval(([b, g]) => window.dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: b, gamma: g })), [beta, gamma]);
    // held in landscape (screen turned 90 degrees), leaning back a little, one side lower
    await game.eval(() => Object.defineProperty(screen.orientation, "angle", { configurable: true, get: () => 90 }));
    await tilt(20, -60);
    expect(await game.eval(() => __T.steerIn())).toBe(0);
    await expect(page.locator("#tiltBar")).toBeHidden();
    await game.key("Escape");
    await game.waitState("PAUSE");
    await expect(page.locator("#pTilt")).toHaveText("TILT STEERING: OFF");
    await expect(page.locator("#pTiltSens")).toBeHidden();
    await page.locator("#pTilt").click();
    await expect(page.locator("#pTilt")).toHaveText("TILT STEERING: ON");
    await expect(page.locator("#pTiltSens")).toHaveText("TILT SENSITIVITY: NORMAL");
    await page.locator("#pRes").click();
    await game.waitState("DRIVE");
    await expect(page.locator("#tiltBar")).toBeVisible();
    const turned = async (b, g) => {
      await tilt(b, g);
      return game.eval(() => __T.steerIn());
    };
    // where the phone happened to be at RESUME doesn't count: level is straight ahead
    expect(await turned(0, -60)).toBe(0);
    // turned like a wheel to the right (clockwise, about 15 degrees), then to the left
    const right = await turned(15, -57),
      left = await turned(-15, -57);
    test.info().annotations.push({ type: "steering from tilt", description: JSON.stringify({ right, left }) });
    expect(right).toBeGreaterThan(0.2);
    expect(left).toBeCloseTo(-right, 6);
    // the on-screen pads still win
    await game.eval(() => (__T.pad.L = true));
    expect(await game.eval(() => __T.steerIn())).toBe(-1);
    await game.eval(() => (__T.pad.L = false));
    expect((await game.readSave()).tilt).toBe(true);
  });
});

test.describe("controller in menus", () => {
  test("controller B over the map: closes the Explorer Passport first, then the map", async ({ game, page }) => {
    await page.addInitScript(FAKE_PAD);
    await game.open();
    await game.driveOut();
    await game.park();
    const tap = async (i) => {
      await game.eval((i) => __press(i, 1), i);
      await game.frames(3);
      await game.eval((i) => __press(i, 0), i);
      await game.frames(3);
    };
    await game.eval(() => __T.openMap());
    await game.waitState("MAP");
    await game.eval(() => __T.passportOpen());
    await expect(page.locator("#passport")).toBeVisible();
    await tap(1);
    // it used to close the map and drive on behind the Passport
    await expect(page.locator("#passport")).toBeHidden();
    expect(await game.eval(() => __T.state)).toBe("MAP");
    await tap(1);
    await game.waitState("DRIVE");
  });

  test("controller in the garage: the right stick turns the view and stops SPIN; while customising the D-pad doesn't switch cars, B cancels", async ({ game, page }) => {
    await page.addInitScript(FAKE_PAD);
    await game.open();
    await game.waitState("GARAGE");
    const tap = async (i) => {
      await game.eval((i) => __press(i, 1), i);
      await game.frames(3);
      await game.eval((i) => __press(i, 0), i);
      await game.frames(3);
    };
    await page.locator("#gCust").click();
    await page.locator("#cuSpin").click();
    const y0 = await game.eval(() => __T.GO.yaw);
    await game.eval(() => (__pad.axes[2] = 0.8));
    await game.frames(20);
    await game.eval(() => (__pad.axes[2] = 0));
    const r = await game.eval(() => ({ yaw: __T.GO.yaw, spin: __T.GO.spin, aria: document.getElementById("cuSpin").getAttribute("aria-pressed") }));
    expect(Math.abs(r.yaw - y0), "radians turned by the stick").toBeGreaterThan(0.3);
    expect(r).toMatchObject({ spin: false, aria: "false" });
    const sel = await game.eval(() => __T.gSel);
    await tap(15);
    expect(await game.eval(() => __T.gSel), "D-pad right while customising").toBe(sel);
    await expect(page.locator("#cust")).toBeVisible();
    await tap(1);
    await expect(page.locator("#cust")).toBeHidden();
    expect(await game.eval(() => __T.state)).toBe("GARAGE");
    // the stick turns the view by time, not by frame: one second at 30 fps and at 120 fps turns it the same
    // (it used to turn four times as far at 120)
    const turn = await game.eval(() => {
      const T = __T,
        out = [];
      for (const fps of [30, 120]) {
        T.GO.yaw = T.GO.yawS = 0;
        T.GO.pitch = 0;
        __pad.axes[2] = 1;
        for (let i = 0; i < fps; i++) {
          T.pollPad();
          T.garageCam(1 / fps);
        }
        __pad.axes[2] = 0;
        T.pollPad();
        out.push(-T.GO.yaw);
      }
      return out;
    });
    expect(turn[0], "radians in 1 s at 30 fps").toBeGreaterThan(2);
    expect(Math.abs(turn[1] - turn[0]), "difference between 30 and 120 fps").toBeLessThan(0.01);
    // A applies with the plate field still being typed in: the typed plate is what's saved (it used to be lost)
    await page.locator("#gCust").click();
    await page.locator("#cuPlate").fill("PAD 77");
    await expect(page.locator("#cuPlate")).toBeFocused();
    await tap(0);
    await expect(page.locator("#cust")).toBeHidden();
    expect(await game.eval(() => __T.save.mods[__T.save.owned[__T.gSel]].plate)).toBe("PAD 77");
  });
});

test.describe("On-foot phone joystick", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  async function openStick(page, game) {
    await game.open();
    await game.driveOut();
    await game.park();
    await page.locator("#chFoot").tap();
    // Step the game ourselves so even a slow test phone samples the turn, not only the settled gait.
    await page.evaluate(() => new Promise(resolve => {
      requestAnimationFrame(resolve);
      window.requestAnimationFrame = () => 0;
    }));
    const session = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
    return { session, touch };
  }

  const resetStick = (page, yaw) => page.evaluate(yaw => {
    const { FOOT: f, HOUSE } = __T;
    footTouchReset();
    f.x = HOUSE.x - 22;
    f.z = HOUSE.z;
    f.y = footGround(f.x, f.z);
    f.h = f.cy = yaw;
    f.v = 0;
    footCam(0, true);
  }, yaw);

  test("real touch follows the screen direction from the first step, including after a look drag", async ({ page, game }) => {
    const { session, touch } = await openStick(page, game);
    const step = frames => page.evaluate(frames => {
      for (let i = 0; i < frames; i++) footUpdate(1 / 60);
      const { x, z, v, cl, cp } = __T.FOOT;
      return { x, z, v, yaw: Math.atan2(cl.x - cp.x, cl.z - cp.z) };
    }, frames);

    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const box = await page.locator("#footStick").boundingBox();
      const point = (right, up) => ({ x: box.x + (1 + right) * box.width / 2, y: box.y + (1 - up) * box.height / 2, id: 1 });
      for (const turns of [0, 1, 2]) {
        for (const [right, up] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          await resetStick(page, Math.PI / 2);
          const look = { x: width * .69, y: height * .42, id: 2 };
          for (let i = 0; i < turns; i++) {
            await touch("touchStart", look);
            await touch("touchMove", { ...look, x: look.x - Math.PI / 2 / .007 });
            await touch("touchEnd");
            await step(90);
          }
          const start = await step(0);
          const label = width + "px, " + turns * 90 + " degrees, right=" + right + ", up=" + up;
          expect(Math.cos(start.yaw - (turns + 1) * Math.PI / 2), label).toBeGreaterThan(.999);
          await touch("touchStart", point(0, 0));
          await touch("touchMove", point(right, up));
          const first = await step(6), end = await step(54);
          await touch("touchEnd");
          expect((await step(30)).v, label).toBe(0);
          // Project onto the actual camera axes at press time, before the follow camera rotates.
          for (const at of [first, end]) {
            const dx = at.x - start.x, dz = at.z - start.z;
            const x = dz * Math.sin(start.yaw) - dx * Math.cos(start.yaw);
            const y = dx * Math.sin(start.yaw) + dz * Math.cos(start.yaw);
            expect(x * right + y * up, label).toBeGreaterThan(at === first ? .065 : 4);
            expect(Math.abs(x * up - y * right), label).toBeLessThan(at === first ? .005 : .25);
          }
        }
      }
    }
    await session.detach();
  });

  test("held oblique stick walks straight, then the camera swings behind it", async ({ page, game }) => {
    const { session, touch } = await openStick(page, game);
    const angles = [0, 3.9, 60, 135, 180, 225, 305, 356.1];
    for (const [width, height] of [[390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const box = await page.locator("#footStick").boundingBox();
      const center = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
      for (const yaw of [0, 37]) for (const power of [1, .5]) for (const angle of angles) {
        await resetStick(page, yaw * Math.PI / 180);
        const a = angle * Math.PI / 180;
        await touch("touchStart", center);
        await touch("touchMove", {
          id: 1, x: center.x + power * box.width / 2 * Math.sin(a), y: center.y - power * box.height / 2 * Math.cos(a),
        });
        // Compare each step to the rendered view. A press-time basis hides auto-rotation.
        const result = await page.evaluate(a => {
          const { FOOT: f } = __T;
          let max = 0, turn = 0;
          const delta = r => Math.abs(Math.atan2(Math.sin(r), Math.cos(r)));
          const start = f.cy, course = start - a;
          for (let frame = 0; frame < 180; frame++) {
            const { x, z, cy } = f;
            footUpdate(1 / 60);
            if (x === f.x && z === f.z) throw Error("Walker stopped during a held push");
            // The walk stays on the heading fixed at the press. The camera may swing, so it is not the reference.
            if (frame > 8) max = Math.max(max, delta(Math.atan2(f.x - x, f.z - z) - course));
            turn = Math.max(turn, delta(f.cy - cy));
          }
          return { error: max * 180 / Math.PI, behind: delta(f.cy - course), yaw: delta(f.cy - start), turn, limit: FOOT_CAM.maxRate / 60 };
        }, a);
        await touch("touchEnd");
        const label = [width, yaw, power, angle].join("/");
        expect(result.error, label).toBeLessThanOrEqual(5);
        expect(result.turn, label).toBeLessThanOrEqual(result.limit + 1e-6);
        expect(result.behind, label).toBeLessThan(.15);
        if (angle >= 45 && angle <= 315) expect(result.yaw, label).toBeGreaterThan(.3);
      }
    }
    await session.detach();
  });
});
