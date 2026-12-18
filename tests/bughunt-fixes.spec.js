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
