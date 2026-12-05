const { test, expect } = require("./support/game");

test("walking camera pitch clears the garage structure on both levels", async ({ game }) => {
  await game.open();
  await game.driveOut();
  await game.park();
  await game.key("f");

  const results = await game.eval(() => {
    const structure = HOUSE_MESHES.filter(mesh => mesh.geometry.type === "BoxGeometry").map(mesh => {
      mesh.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(mesh);
    });
    const underside = (height) => structure.filter(box => Math.abs(box.min.y - gY - height) < 0.01);
    const slab = underside(4.75);
    const roof = underside(10);
    const joists = underside(9.05);
    const samples = [
      { name: "under the mezzanine", x: 11, z: 24, y: 0, yaw: Math.PI / 2 },
      { name: "upstairs under a joist", x: 16, z: 24, y: 5.25, yaw: Math.PI / 2 },
      { name: "upstairs against the back wall", x: 16, z: 28.9, y: 5.25, yaw: -Math.PI / 2 },
    ];

    for (const sample of samples) {
      const { x, z, y, yaw } = sample;
      Object.assign(FOOT, gW(x, z, y), { h: yaw, cy: yaw });
      FOOT_TOUCH.yaw = yaw;
      sample.poses = [-0.24, 0, 0.24].map(pitch => {
        FOOT_TOUCH.pitch = pitch;
        footCam(1 / 60, true);
        camera.updateMatrixWorld(true);

        const nearCorners = [-1, 1].flatMap(nx => [-1, 1].map(ny => new V3(nx, ny, -1).unproject(camera)));
        const points = [camera.position, ...nearCorners];
        const violations = [];
        for (const [index, point] of points.entries()) {
          const over = (box) => point.x >= box.min.x && point.x <= box.max.x && point.z >= box.min.z && point.z <= box.max.z;
          const check = (label, boxes, above) => {
            const overlaps = boxes.filter(over);
            if (!overlaps.length || overlaps.some(box => above ? point.y <= box.max.y : point.y >= box.min.y)) {
              violations.push({ label, point: index === 0 ? "lens" : `near-plane corner ${index}`, y: point.y - gY });
            }
          };
          check("roof", roof, false);
          check("mezzanine slab", slab, y > 0);
          if (y > 0) check("joist", joists, false);
        }
        return { pitch, aimY: camera.getWorldDirection(new V3()).y, violations };
      });
    }
    return samples;
  });

  for (const { name, poses } of results) {
    for (const { pitch, violations } of poses) {
      expect(violations, `${name}, pitch ${pitch}`).toEqual([]);
    }
    const [low, neutral, high] = poses;
    if (name !== "upstairs against the back wall") {
      expect(low.aimY, `${name}, lens tilted up`).toBeGreaterThan(neutral.aimY + 0.05);
      expect(high.aimY, `${name}, lens tilted down`).toBeLessThan(neutral.aimY - 0.05);
    }
  }
});
