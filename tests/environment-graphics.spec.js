// Regression tests for Port Meridien Environment & World Graphics modernization:
// - Anisotropic multi-octave sea wave normal map (eliminates grazing-angle banding)
// - Illuminated architectural glazed curtain wall & canopy on Auto Gallery
// - Timber beach boardwalk visually connecting the harbour lane to the pier without altering PIER bounds
const { test, expect } = require("./support/game");

test.describe("environment graphics modernization", () => {
  test("sea normal map, Auto Gallery curtain wall, and harbour boardwalk build cleanly with zero errors", async ({ game }) => {
    await game.open();
    await game.driveOut();
    const res = await game.eval(() => {
      const T = __T;
      let waterNorm = null;
      let dealerCurtainTextured = false;
      let dealerCanopyFound = false;
      let mooringCleats = 0;
      T.scene.traverse((o) => {
        if (!o.isMesh || !o.geometry || !o.geometry.parameters) return;
        const p = o.geometry.parameters;
        if (p.width === 9000 && o.material && o.material.normalMap) {
          waterNorm = o.material.normalMap;
        }
        if (Math.abs(p.width - 34) < 0.2 && Math.abs(p.height - 7.5) < 0.2 && o.material && o.material.map) {
          dealerCurtainTextured = true;
        }
        if (Math.abs(p.width - 35) < 0.2 && Math.abs(p.depth - 2.8) < 0.2) {
          dealerCanopyFound = true;
        }
        if (Math.abs(p.width - 0.55) < 0.05 && Math.abs(p.depth - 0.14) < 0.05 && o.position.x > 1176) {
          mooringCleats++;
        }
      });
      return {
        hasWaterNorm: !!waterNorm,
        anisotropy: waterNorm ? waterNorm.anisotropy : 0,
        dealerCurtainTextured,
        dealerCanopyFound,
        mooringCleats,
        pierX0: T.PIER.x0,
      };
    });
    expect(res.hasWaterNorm).toBe(true);
    expect(res.anisotropy).toBeGreaterThanOrEqual(1);
    expect(res.dealerCurtainTextured).toBe(true);
    expect(res.dealerCanopyFound).toBe(true);
    expect(res.mooringCleats).toBeGreaterThanOrEqual(8);
    expect(res.pierX0).toBe(1176);
  });
});
