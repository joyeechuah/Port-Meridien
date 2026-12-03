export const CATALOGUE = Object.freeze({
  hair: { crop: "Hair_Crop", ponytail: "Hair_Ponytail" },
  top: { breton: "Top_Breton" },
  outer: { overshirt: "Outer_Overshirt" },
  bottom: { shorts: "Bottom_Shorts" },
  shoes: { loafers: "Shoes_Loafers" },
});

export const COASTAL_COLORS = Object.freeze({
  ecru: 0xe8dfce, navy: 0x24334a, terracotta: 0xc2624a, teal: 0x3e7f7b,
  olive: 0x5f6b4d, sand: 0xcbb795, ochre: 0xd59d44, espresso: 0x3b2a22,
});

const slots = Object.keys(CATALOGUE);
const originalNames = { hair: "Hair", top: "TopGarment", bottom: "BottomGarment", shoes: "Footwear" };
const required = [...slots.flatMap(slot => Object.values(CATALOGUE[slot])),
  "Top_Breton_Inner", "Top_Default_Inner", "Skin_Legs", "Skin_Ankles"];
const defaults = {
  Hair_Crop: 0x533b2e, Hair_Ponytail: 0x3b2a22, Top_Breton: 0xc9d7ee,
  Top_Breton_Inner: 0xc9d7ee, Outer_Overshirt: COASTAL_COLORS.olive,
  Bottom_Shorts: COASTAL_COLORS.navy, Shoes_Loafers: COASTAL_COLORS.espresso,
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

export function prepareWardrobe(scene, foundation) {
  const meshes = new Map();
  const sourceRig = foundation.sourceRig;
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
        !mesh.geometry.index || attributes.some(attr => !mesh.geometry.getAttribute(attr))) {
      throw new Error("Invalid modular mesh: " + name);
    }
    meshes.set(name, mesh);
  }
  return { meshes, masks: new Map(), tintBaseInner: null };
}

// The foundation's first arm rows run from 1.275 to 1.197. The overshirt's
// cuffs replace that span and cover the join; keep the lower arm and fingers.
function keepBaseTriangle(pos, a, b, c, sleeves) {
  return !sleeves || ![a, b, c].every(i => Math.abs(pos.getX(i)) > .15 && pos.getY(i) >= 1.1969 && pos.getY(i) < 1.29);
}

// Merge indexed skin patches without adding a material group. Use copies
// only for the cached combination, and retain the source buffers untouched.
function skinMask(pack, foundationSkin, sleeves, patch, ownGeometry) {
  if (!sleeves && !patch) return foundationSkin;
  const key = (sleeves ? "sleeves/" : "open/") + (patch || "none");
  if (pack.masks.has(key)) return pack.masks.get(key);
  const patchGeometry = patch && pack.meshes.get(patch).geometry;
  const masked = new THREE.BufferGeometry();
  for (const name of attributes) {
    const a = foundationSkin.getAttribute(name), b = patchGeometry && patchGeometry.getAttribute(name);
    if (!b) {
      // An attribute object can be uploaded by more than one geometry, but
      // r128 has no reference counting for disposal of its backing buffer.
      masked.setAttribute(name, a.clone());
      continue;
    }
    const values = new a.array.constructor(a.array.length + b.array.length);
    values.set(a.array);
    values.set(b.array, a.array.length);
    masked.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize, a.normalized));
  }
  const basePos = foundationSkin.getAttribute("position");
  const index = foundationSkin.index.array, indices = [];
  for (let i = 0; i < index.length; i += 3) {
    if (keepBaseTriangle(basePos, index[i], index[i + 1], index[i + 2], sleeves)) indices.push(index[i], index[i + 1], index[i + 2]);
  }
  if (patchGeometry) for (const i of patchGeometry.index.array) indices.push(i + basePos.count);
  masked.setIndex(indices);
  pack.masks.set(key, masked);
  ownGeometry(masked);
  return masked;
}

export function equipWardrobe(root, rig, pack, chosen, colors, ownGeometry, linearRGB) {
  const overlays = [], hidden = [];
  let baseInner;
  const bodySurface = root.getObjectByProperty("isSkinnedMesh", true);
  const baseSkin = bodySurface.geometry;
  const patch = chosen.bottom ? "Skin_Legs" : chosen.shoes ? "Skin_Ankles" : null;
  bodySurface.geometry = skinMask(pack, baseSkin, !!chosen.outer, patch, ownGeometry);
  const active = { ...chosen };
  if (active.outer) active.top = chosen.top ? chosen.top + "_Inner" : "Top_Default_Inner";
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
    setBasePalette(value) { if (baseInner) pack.tintBaseInner(baseInner, value); },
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
