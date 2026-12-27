// Bugs from Codex's bug hunt of 18 Dec 2026 (BUG_HUNT_2026-12-18.md), each with the step that showed it.
const { test, expect } = require("./support/game");

test("B27 · hanging out at 99 friendship says +1, the gain actually given", async ({ game }) => {
  await game.open();await game.driveOut();
  const r = await game.eval(() => {
    goGarage(true);goUpstairs();const p = PEDS[0],who = personOf(p);relSet(who.id,99,2);p.m.G.visible = true;
    Object.assign(P,{x:p.x,z:p.z});Object.assign(FOOT,{x:p.x,z:p.z});talkOpen(p);talkInvite();talkClose();goGarage(true);
    $("gGuest").click();return [rel(who.id).f,$("toasts").firstChild.innerText];
  });
  expect(r[0]).toBe(100);
  expect(r[1]).toContain("friendship +1");
  expect(r[1]).not.toContain("+4");
});

test("B28 · a skill one XP short of the next level never shows 100%", async ({ game }) => {
  await game.open();await game.driveOut();
  const now = await game.eval(() => {save.skills.driving = skillThreshold(10) - 1;pauseOn();skillsOpen();
    const b = $("skRows").firstChild.querySelector("[role=progressbar]");return [b.getAttribute("aria-valuenow"),b.firstChild.style.width]});
  expect(now).toEqual(["99","99%"]);
});

test("B26 · a new test drive shows 1:30 at once, not the last one's countdown", async ({ game }) => {
  await game.open();await game.driveOut();
  await game.eval(() => {goGarage(true);goUpstairs();footEnd();P.vx = P.vz = 0;openDealer();$("dTest").click();
    testDrive.t = .42;hudT = .01;for(let i = 0;i < 9;i++)driveUpdate(.05)});   // runs out: back to the dealer
  await game.waitState("DEALER", 8000);
  const r = await game.eval(() => {$("dTest").click();return [state,$("tdT").textContent]});
  expect(r).toEqual(["DRIVE","1:30"]);
});

test("B20 · abandoning a contract from Pause puts Free ride back in the pause title", async ({ game }) => {
  await game.open();await game.driveOut();
  const r = await game.eval(() => {jobStart(JOBS[0]);pauseOn();jobsOpen();$("jbAbandon").click();jobsClose();
    return [!!job,$("pTitle").textContent,$("pHome").textContent]});
  expect(r).toEqual([false,"Free ride","GO HOME · REPAIR FREE"]);
});

test("B12 · a radar reads the speed you cross it at, sliding sideways too", async ({ game }) => {
  await game.open();await game.driveOut();
  const kph = await game.eval(() => {const r = RADARS[0];
    for(const side of [1,-1]){Object.assign(P,{x:r.x+side*r.dx*.5,z:r.z+side*r.dz*.5,h:Math.atan2(r.dz,-r.dx),vx:-20*r.dx,vz:-20*r.dz});updateRadars(.05)}
    return save.radar[r.id]||0});
  expect(kph).toBe(72);
});

test("B19 · a race's preview shows the prizes with the Driving skill bonus it pays", async ({ game }) => {
  await game.open();await game.driveOut();
  const r = await game.eval(() => {save.skills.driving = skillThreshold(5);const R = EVENTS.find(e => e.type === "race");openIntro(R);
    const want = raceRewards(R,save.diff).map(v => fmtCr(Math.round(v*skillFactor("driving")))).join(" / ");return [$("iRows").innerText,want,skillFactor("driving")]});
  expect(r[2]).toBeGreaterThan(1);
  expect(r[0]).toContain(r[1]);
});

test("B10 · releasing Shift before = stops the zoom key", async ({ game, page }) => {
  await game.open();await game.driveOut();
  await page.keyboard.down("Shift");await page.keyboard.down("Equal");await page.keyboard.up("Shift");await page.keyboard.up("Equal");
  expect(await game.eval(() => [keys["+"],keys["="]])).toEqual([false,false]);
});

test.describe("touch device with a mouse", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test("B17 · a right click on GAS doesn't accelerate", async ({ game, page }) => {
    await game.open();await game.driveOut();
    const b = await page.locator("#bG").boundingBox();
    await page.mouse.move(b.x + b.width/2, b.y + b.height/2);await page.mouse.down({ button: "right" });
    const right = await game.eval(() => !!pad.G);await page.mouse.up({ button: "right" });
    await page.mouse.down();const left = await game.eval(() => !!pad.G);await page.mouse.up();
    expect([right,left]).toEqual([false,true]);
  });
});

test("B07 · on foot in the house, the Garage prompt says it ends your contract", async ({ game }) => {
  await game.open();await game.driveOut();
  const t = await game.eval(() => {goGarage(true);goUpstairs();jobStart(JOBS[0]);return footTarget().t});
  expect(t).toContain("ends your contract");
});

test("B09 · under Pause the driving HUD can't be reached with Tab", async ({ game, page }) => {
  await game.open();await game.driveOut();
  await page.keyboard.press("p");await game.waitState("PAUSE");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
  const r = await game.eval(() => [document.activeElement?.closest("#hud,#chips,#pads") ? document.activeElement.id : null, $("chips").inert]);
  expect(r).toEqual([null, true]);
  await page.keyboard.press("p");
  expect(await game.eval(() => $("chips").inert)).toBe(false);
});

test("B09 · nor after Model Detail has been opened and closed under Pause", async ({ game, page }) => {
  await game.open();await game.driveOut();
  await page.keyboard.press("p");await game.waitState("PAUSE");
  await game.eval(() => modelsOpen());await expect(page.locator("#models")).toBeVisible();
  await game.eval(() => modelsClose());
  expect(await game.eval(() => ["hud", "chips", "pads", "pause"].map((id) => $(id).inert))).toEqual([true, true, true, false]);
  await page.keyboard.press("p");
  expect(await game.eval(() => ["hud", "chips", "pads", "pause"].map((id) => $(id).inert))).toEqual([false, false, false, false]);
});

test("B14 · Space on a focused Rear button is still the handbrake", async ({ game, page }) => {
  await game.open();await game.driveOut();
  await game.eval(() => $("chRear").focus());
  await page.keyboard.down("Space");
  const r = await game.eval(() => [keys[" "], !!pad.rear]);await page.keyboard.up("Space");
  expect(r).toEqual([true, false]);
});

test("B25 · no FIRE pad while sitting on a bench with the pistol", async ({ game }) => {
  await game.open();await game.driveOut();
  const r = await game.eval(() => {goGarage(true);save.armed = true;goUpstairs();const b = QUAY.benches[0];FOOT.y = footGround(b.x,b.z);sitDown(b);
    GUN.hudT = 0;driveUpdate(.05);return [SIT.on, $("bF").classList.contains("hide")]});
  expect(r).toEqual([true, true]);
});

test.describe("phone held upright", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test("B11 · the passport opened from the map scrolls with the controller stick", async ({ game }) => {
    await game.open();await game.driveOut();
    const r = await game.eval(() => {
      const gamepad = (y) => {const pad = {connected:true,index:0,axes:[0,y,0,0],buttons:Array.from({length:17},() => ({value:0,pressed:false}))};navigator.getGamepads = () => [pad];pollPad()};
      const f = () => {passportOpen();const l = $("pzList");l.scrollTop = 0;for (let i = 0; i < 10; i++) gamepad(1);const a = [l.scrollHeight > l.clientHeight, l.scrollTop];passportClose();return a};
      pauseOn();const p = f();pauseOff();openMap();const m = f();closeMap();return [p, m];
    });
    expect(r[0][0] && r[1][0]).toBe(true);
    expect(r[1][1]).toBeGreaterThan(0);
  });
});
