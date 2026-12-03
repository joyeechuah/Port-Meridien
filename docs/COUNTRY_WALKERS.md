# Country road walkers

Four anonymous walkers on touch devices, eight on desktop. Each borrows a town figure's geometry and walks back and forth along a 16 m stretch beside a country road, 5 m beyond the carriageway's edge and never closer than 4.5 m. They never enter the friendship roster.

A stretch is used only where it is open ground (`buildVergeWalkers` and `vergeOpen` in `js/people.js`, checked every metre):

- clear of junctions, the highway, other carriageways and Old Quay;
- no rise of more than 1 m in 4 m along it, and no more than 0.6 m across it over 2 m;
- nothing solid (a tree, rock, pole, wall or sign) within 0.5 m of the path;
- nothing solid between the path and the road. The roadside dry-stone walls stand 2.7 to 3.9 m beyond the edge, inside the setback, and the utility poles 5.4 m out, so stretches along a wall or through a pole are left out.

Candidates are tried every 12 m on both sides. About 130 stretches qualify. `tests/roadside-followup.spec.js` measures the placement on the real world with its own geometry, and `tests/verge.spec.js` checks the rules on a synthetic road.

Allocate once. Look for one free slot at intervals, off camera and 120 to 300 m from the current driver, walker or sailor. At 300 m return the figure to the pool. Approach in a car and they move further onto the verge. A player impact uses the town's witnessed-crime rule. The existing pistol hit rules and violence setting apply.

Phone check: in AUTO on a physical phone, drive the same country road twice with the performance panel open. Compare frame time with the main build, at the same sharpness and camera angle. In the drawn touch test, time drawing the same view with and without four figures, alternating the order and waiting for the GPU after each draw.
