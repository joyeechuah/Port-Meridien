export const CATALOGUE = Object.freeze({
  hair: { crop: "Hair_Crop", ponytail: "Hair_Ponytail", swept: "Hair_Swept", parted: "Hair_Parted", bob: "Hair_Bob",
    curly: "Hair_Curly" },
  top: { breton: "Top_Breton", camp: "Top_Camp", polo: "Top_Polo", sleeveless: "Top_Sleeveless" },
  outer: { overshirt: "Outer_Overshirt", bomber: "Outer_Bomber" },
  bottom: { shorts: "Bottom_Shorts", chinos: "Bottom_Chinos", skirt: "Bottom_Skirt" },
  shoes: { loafers: "Shoes_Loafers", sneakers: "Shoes_Sneakers", boat: "Shoes_Boat" },
});

export const COASTAL_COLORS = Object.freeze({
  ecru: 0xe8dfce, navy: 0x24334a, terracotta: 0xc2624a, teal: 0x3e7f7b,
  olive: 0x5f6b4d, sand: 0xcbb795, ochre: 0xd59d44, espresso: 0x3b2a22,
});

const slots = Object.keys(CATALOGUE);
const originalNames = { hair: "Hair", top: "TopGarment", bottom: "BottomGarment", shoes: "Footwear" };
// Skin patches complete the foundation body where a style shows it. A patch is worn when, for every slot it lists, the
// piece in that slot is one of the names given: a modular style, the foundation piece, or None for no outerwear. A top
// under outerwear counts as its _Inner style. tools/blender/wardrobe_validation_rules.json (worn_with) holds the same
// table for the offline checks, and tests/character-hardening.spec.js keeps them equal.
export const PATCHES = Object.freeze({
  Skin_Legs: Object.freeze({ bottom: Object.freeze(["Bottom_Shorts", "Bottom_Skirt"]) }),
  Skin_Ankles: Object.freeze({ bottom: Object.freeze(["BottomGarment", "Bottom_Chinos"]), shoes: Object.freeze(["Shoes_Loafers", "Shoes_Sneakers", "Shoes_Boat"]) }),
  Skin_Thighs: Object.freeze({ bottom: Object.freeze(["Bottom_Skirt"]) }),
  Skin_Shoulders: Object.freeze({ top: Object.freeze(["Top_Sleeveless"]), outer: Object.freeze(["None"]) }),
});
const required = [...slots.flatMap(slot => Object.values(CATALOGUE[slot])),
  ...Object.values(CATALOGUE.top).map(style => style + "_Inner"), "Top_Default_Inner", ...Object.keys(PATCHES)];
const defaults = {
  Hair_Crop: 0x533b2e, Hair_Ponytail: 0x3b2a22, Hair_Swept: 0x4a3426, Hair_Parted: 0x2f2520, Hair_Bob: 0x5a3f2c,
  Hair_Curly: 0x2a201c, Top_Breton: 0xc9d7ee,
  Top_Breton_Inner: 0xc9d7ee, Top_Camp: COASTAL_COLORS.teal, Top_Camp_Inner: COASTAL_COLORS.teal,
  Top_Polo: COASTAL_COLORS.ecru, Top_Polo_Inner: COASTAL_COLORS.ecru,
  Top_Sleeveless: COASTAL_COLORS.ochre, Top_Sleeveless_Inner: COASTAL_COLORS.ochre, Outer_Overshirt: COASTAL_COLORS.olive,
  Outer_Bomber: COASTAL_COLORS.navy,
  Bottom_Shorts: COASTAL_COLORS.navy, Bottom_Chinos: COASTAL_COLORS.sand, Bottom_Skirt: COASTAL_COLORS.navy, Shoes_Loafers: COASTAL_COLORS.espresso,
  Shoes_Sneakers: COASTAL_COLORS.ecru, Shoes_Boat: COASTAL_COLORS.terracotta,
};
const attributes = ["position", "normal", "color", "skinIndex", "skinWeight"];

export function outfitSelection(value) {
  const chosen = {};
  for (const slot of slots) {
    const key = value?.[slot];
    if (typeof key === "string" && Object.hasOwn(CATALOGUE[slot], key)) chosen[slot] = CATALOGUE[slot][key];
  }
  return chosen;
}

// The foundation skin each outer style replaces on the arms. A face is removed when all three corners lie more than
// absXAbove from the centre line, at or above yFrom and below yBelow (glTF metres). The overshirt takes the foundation's
// arm rows at 1.275 and 1.197, and the bomber also those at 1.132 and 1.065; a sleeve's cuff covers the join, and the
// lower arm and fingers stay.
// tools/blender/wardrobe_validation_rules.json (arm_masks) holds the same numbers for the offline checks, and
// tests/character-hardening.spec.js keeps them equal.
export const ARM_MASKS = Object.freeze({
  Outer_Overshirt: Object.freeze({ absXAbove: .15, yFrom: 1.1969, yBelow: 1.29 }),
  Outer_Bomber: Object.freeze({ absXAbove: .15, yFrom: .873, yBelow: 1.29 }),
});
// r128's GLTFLoader drops the dot from joint names (UpperArm.R becomes UpperArmR)
const ARM_BONE = /^(UpperArm|Forearm|Hand|Shoulder)\.?([LR])$/;

// Garments store normals, colours and skin weights as normalised bytes (tools/blender/glb_quantize.py). r128 reads such
// attributes on the CPU as raw integers (boneTransform, the shirt tint), so they are turned back into floats once, at
// load. Byte normals and colours arrive interleaved (padded to 4 bytes), so read them through the getters.
const GETTERS = ["getX", "getY", "getZ", "getW"];
export function dequantize(geometry, name) {
  const a = geometry.getAttribute(name);
  if (!a.normalized || a.array instanceof Float32Array) return;
  const scale = a.array instanceof Int8Array ? 127 : a.array instanceof Uint8Array ? 255 : 0;
  if (!scale) throw new Error("Unexpected attribute format: " + name);
  const values = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) {
    for (let k = 0; k < a.itemSize; k++) values[i * a.itemSize + k] = Math.max(a[GETTERS[k]](i) / scale, -1);
  }
  geometry.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize));
}

// A patch is appended to the foundation skin's buffers, so every attribute must have the same layout.
function sameFormat(a, b) {
  return a.itemSize === b.itemSize && a.normalized === b.normalized && a.array.constructor === b.array.constructor;
}

// The faces a mask removes (their first index), checked against the rig and the garment that covers them: every corner
// may follow only the joints of one arm, both arms lose the same number of faces, and every removed corner lies within the
// height of that side's sleeve. A mask that fails would open the body where nothing covers it, so the pack is refused.
function armMask(skin, bones, outer, rule) {
  const pos = skin.getAttribute("position");
  const getters = ["getX", "getY", "getZ", "getW"];
  const sidesOf = (geometry, i) => {
    const si = geometry.getAttribute("skinIndex"), sw = geometry.getAttribute("skinWeight");
    return getters.filter(get => sw[get](i) > 0).map(get => ARM_BONE.exec(bones[si[get](i)])?.[2] || null);
  };
  const inside = i => Math.abs(pos.getX(i)) > rule.absXAbove && pos.getY(i) >= rule.yFrom && pos.getY(i) < rule.yBelow;
  // the sleeve's height on each side: the garment's corners that follow mostly that arm's joints. The body panel's
  // underarm corners lean a little toward the arm as it swings, but they do not cover it.
  const sleeve = { L: [Infinity, -Infinity], R: [Infinity, -Infinity] };
  const op = outer.getAttribute("position"), osi = outer.getAttribute("skinIndex"), osw = outer.getAttribute("skinWeight");
  for (let i = 0; i < op.count; i++) {
    const arm = { L: 0, R: 0 };
    for (const get of getters) {
      const s = ARM_BONE.exec(bones[osi[get](i)])?.[2];
      if (s) arm[s] += osw[get](i);
    }
    const side = arm.L >= .5 ? "L" : arm.R >= .5 ? "R" : null;
    if (side) sleeve[side] = [Math.min(sleeve[side][0], op.getY(i)), Math.max(sleeve[side][1], op.getY(i))];
  }
  const index = skin.index.array, removed = new Set(), count = { L: 0, R: 0 };
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]];
    if (!corners.every(inside)) continue;
    const side = sidesOf(skin, corners[0])[0];
    for (const i of corners) {
      const sides = sidesOf(skin, i);
      if (!side || !sides.length || sides.some(s => s !== side) || pos.getY(i) < sleeve[side][0] || pos.getY(i) > sleeve[side][1]) {
        throw new Error("Unsafe arm mask");
      }
    }
    count[side]++;
    removed.add(t);
  }
  if (!removed.size || count.L !== count.R) throw new Error("Unsafe arm mask");
  return removed;
}

export function prepareWardrobe(scene, foundation) {
  const meshes = new Map();
  const sourceRig = foundation.sourceRig, skin = foundation.skin.geometry;
  const bind = foundation.scene.getObjectByName("TopGarment").bindMatrix;
  for (const name of required) {
    const mesh = scene.getObjectByName(name);
    const rig = mesh?.skeleton;
    if (!mesh?.isSkinnedMesh || !mesh.bindMatrix.equals(bind) ||
        rig.bones.length !== sourceRig.bones.length ||
        rig.bones.some((bone, i) => bone.name !== sourceRig.bones[i].name ||
          bone.parent?.name !== sourceRig.bones[i].parent?.name ||
          !rig.boneInverses[i].equals(sourceRig.boneInverses[i])) ||
        Array.isArray(mesh.material) || !mesh.material.vertexColors ||
        !mesh.geometry.index || attributes.some(attr => !mesh.geometry.getAttribute(attr)) ||
        (name.startsWith("Skin_") && attributes.some(attr => !sameFormat(mesh.geometry.getAttribute(attr), skin.getAttribute(attr))))) {
      throw new Error("Invalid modular mesh: " + name);
    }
    for (const attr of attributes) dequantize(mesh.geometry, attr);
    meshes.set(name, mesh);
  }
  const bones = sourceRig.bones.map(bone => bone.name), armMasks = new Map();
  for (const [style, rule] of Object.entries(ARM_MASKS)) {
    if (meshes.has(style)) armMasks.set(style, armMask(skin, bones, meshes.get(style).geometry, rule));
  }
  return { meshes, armMasks, masks: new Map(), tintBaseInner: null };
}

// Merge indexed skin patches without adding a material group. Use copies
// only for the cached combination, and retain the source buffers untouched.
function skinMask(pack, foundationSkin, outer, patches, ownGeometry) {
  const removed = outer ? pack.armMasks.get(outer) : null;
  if (!removed && !patches.length) return foundationSkin;
  const key = (removed ? outer : "open") + "/" + (patches.join("+") || "none");
  if (pack.masks.has(key)) return pack.masks.get(key);
  const parts = [foundationSkin, ...patches.map(name => pack.meshes.get(name).geometry)];
  const masked = new THREE.BufferGeometry();
  for (const name of attributes) {
    const a = foundationSkin.getAttribute(name);
    if (parts.length === 1) {
      // An attribute object can be uploaded by more than one geometry, but
      // r128 has no reference counting for disposal of its backing buffer.
      masked.setAttribute(name, a.clone());
      continue;
    }
    const values = new a.array.constructor(parts.reduce((n, g) => n + g.getAttribute(name).array.length, 0));
    let offset = 0;
    for (const g of parts) {
      values.set(g.getAttribute(name).array, offset);
      offset += g.getAttribute(name).array.length;
    }
    masked.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize, a.normalized));
  }
  const index = foundationSkin.index.array, indices = [];
  for (let i = 0; i < index.length; i += 3) {
    if (!removed?.has(i)) indices.push(index[i], index[i + 1], index[i + 2]);
  }
  let base = foundationSkin.getAttribute("position").count;
  for (const g of parts.slice(1)) {
    for (const i of g.index.array) indices.push(i + base);
    base += g.getAttribute("position").count;
  }
  masked.setIndex(indices);
  // The body's morphs (the Blink that closes the lids) carry over, as offsets of nil on the patches' vertices. Without
  // them r128 would weight the base positions by 1 minus the blink and draw the skin shrunken while the eyes close.
  for (const [name, targets] of Object.entries(foundationSkin.morphAttributes)) {
    masked.morphAttributes[name] = targets.map(target => {
      const values = new Float32Array(base * target.itemSize);
      for (let i = 0; i < target.count; i++) {
        for (let k = 0; k < target.itemSize; k++) values[i * target.itemSize + k] = target[GETTERS[k]](i);
      }
      const copy = new THREE.BufferAttribute(values, target.itemSize);
      copy.name = target.name;
      return copy;
    });
  }
  masked.morphTargetsRelative = foundationSkin.morphTargetsRelative;
  pack.masks.set(key, masked);
  ownGeometry(masked);
  return masked;
}

// bodySurface is the instance's body skin, found by its material when the foundation is prepared (appearance.js), not
// by its place among the meshes.
export function equipWardrobe(root, rig, bodySurface, pack, chosen, colors, ownGeometry, linearRGB) {
  const overlays = [], hidden = [];
  let baseInner;
  const baseSkin = bodySurface.geometry;
  const active = { ...chosen };
  if (active.outer) active.top = chosen.top ? chosen.top + "_Inner" : "Top_Default_Inner";
  const worn = slot => active[slot] || originalNames[slot] || "None";
  const patches = Object.keys(PATCHES).filter(name => Object.entries(PATCHES[name]).every(([slot, names]) => names.includes(worn(slot))));
  bodySurface.geometry = skinMask(pack, baseSkin, chosen.outer, patches, ownGeometry);
  for (const slot of slots) {
    const style = active[slot];
    if (!style) continue;
    const original = originalNames[slot] && root.getObjectByName(originalNames[slot]);
    if (original) {
      original.visible = false;
      hidden.push(original);
    }
    const source = pack.meshes.get(style);
    const mesh = source.clone(false);
    mesh.bind(rig, source.bindMatrix);
    mesh.frustumCulled = false;
    mesh.material = source.material.clone();
    const palette = colors?.[slot];
    const hex = (typeof palette === "string" && Object.hasOwn(COASTAL_COLORS, palette))
      ? COASTAL_COLORS[palette] : defaults[style];
    if (hex !== undefined && style !== "Top_Default_Inner") {
      const [r, g, b] = linearRGB(hex);
      mesh.material.color.setRGB(r, g, b);
    }
    root.add(mesh);
    overlays.push(mesh);
    if (style === "Top_Default_Inner") baseInner = mesh;
  }
  return {
    /** @param {number | undefined} hex the plain inner top's colour, or undefined for its own */
    setBaseColor(hex) { if (baseInner) pack.tintBaseInner(baseInner, hex); },
    dispose() {
      for (const mesh of overlays) {
        root.remove(mesh);
        mesh.material.dispose();
      }
      for (const mesh of hidden) mesh.visible = true;
      bodySurface.geometry = baseSkin;
    },
  };
}
