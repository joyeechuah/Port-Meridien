import { equipWardrobe, outfitSelection, prepareWardrobe } from "./wardrobe.js";

// Isolated character builder. The caller supplies a loader for fresh r128 GLTF results.
export const BODY_ASSETS = Object.freeze({
  masc: "/assets/models/characters/body-masc-1.glb",
  fem: "/assets/models/characters/body-fem-1.glb",
  prototype: "/assets/models/characters/humanoid-proto-1.glb",
});
export const SHIRT_PALETTES = Object.freeze({
  light: 0xe4d6bb,
  dark: 0x283349,
  coral: 0xd75a49,
});

const REQUIRED_CLIPS = ["Idle", "Walk", "Run", "Sit"];

function linearRGB(hex) {
  return [16, 8, 0].map(shift => {
    const srgb = ((hex >> shift) & 255) / 255;
    return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
  });
}

function makeNeutralShirt(shirt) {
  const source = shirt.geometry.getAttribute("color");
  if (!source || source.itemSize !== 3 || !(source.array instanceof Float32Array) ||
      source.normalized || !shirt.material.vertexColors) {
    throw new Error("Invalid foundation shirt material");
  }
  // The exporter has already transformed and quantized the baked RGB. Recover
  // relative shading in the original color layer, without reusing its hue.
  const undoExportCurve = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
  const luminance = [];
  let brightest = 0;
  for (let i = 0; i < source.count; i++) {
    const value = .2126 * undoExportCurve(source.getX(i)) +
      .7152 * undoExportCurve(source.getY(i)) + .0722 * undoExportCurve(source.getZ(i));
    if (!Number.isFinite(value) || value < 0) throw new Error("Invalid shirt vertex color");
    luminance.push(value);
    brightest = Math.max(brightest, value);
  }
  if (brightest <= 0) throw new Error("Missing shirt shading");

  const neutral = shirt.geometry.clone();
  const color = neutral.getAttribute("color");
  for (let i = 0; i < color.count; i++) {
    const shade = luminance[i] / brightest;
    color.setXYZ(i, shade, shade, shade);
  }
  return neutral;
}


function prepare(gltf, body) {
  const { scene, animations } = gltf;
  const shirt = scene.getObjectByName("TopGarment");
  const sourceRig = shirt?.skeleton;
  if (!shirt?.isSkinnedMesh || sourceRig?.bones.length !== 19 ||
      REQUIRED_CLIPS.some(name => !animations.some(clip => clip.name === name))) {
    throw new Error("Invalid character foundation");
  }
  const nodes = new Set();
  scene.traverse(node => nodes.add(node));
  if (sourceRig.bones.some(bone => !nodes.has(bone))) throw new Error("Unresolved character joint");

  // GLTFLoader r128 can create several Skeleton objects for the same glTF skin.
  // The foundation and fallback all use one set of joint objects and bind inverses.
  scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const rig = mesh.skeleton;
    if (rig.bones.length !== sourceRig.bones.length ||
        rig.bones.some((bone, i) => bone !== sourceRig.bones[i] ||
          !rig.boneInverses[i].equals(sourceRig.boneInverses[i]))) {
      throw new Error("Mismatched character skin");
    }
  });
  return { scene, clips: Object.freeze(animations.slice()), sourceRig, body, neutralShirt: makeNeutralShirt(shirt) };
}

/**
 * @param {Iterable<any>} scenes
 * @param {Iterable<any>} [extraGeometries]
 */
function releaseSources(scenes, extraGeometries = []) {
  const geometries = new Set(extraGeometries), materials = new Set(), textures = new Set(), skeletons = new Set();
  for (const scene of scenes) scene?.traverse(node => {
    if (node.geometry) geometries.add(node.geometry);
    if (node.skeleton) skeletons.add(node.skeleton);
    if (node.material) for (const mat of [].concat(node.material)) materials.add(mat);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const resource of [...geometries, ...textures, ...skeletons]) resource.dispose();
}

function applyShirtPalette(mesh, original, neutral, value) {
  if (typeof value !== "string" || !Object.hasOwn(SHIRT_PALETTES, value)) {
    mesh.geometry = original.geometry;
    mesh.material.color.copy(original.color);
    return;
  }
  mesh.geometry = neutral();
  const [r, g, b] = linearRGB(SHIRT_PALETTES[value]);
  // setRGB accepts linear channels even if the game patches Color.setHex.
  mesh.material.color.setRGB(r, g, b);
}

function instantiate(asset, palette, released, loadWardrobe, ownGeometry) {
  const root = asset.scene.clone(true);
  const mapped = new Map();
  function pair(source, target) {
    mapped.set(source, target);
    source.children.forEach((child, i) => pair(child, target.children[i]));
  }
  pair(asset.scene, root);
  const { sourceRig, clips, body } = asset;
  const rig = new THREE.Skeleton(sourceRig.bones.map(bone => mapped.get(bone)),
    sourceRig.boneInverses.map(matrix => matrix.clone()));
  const materials = new Map();
  const copyMaterial = source => {
    if (!materials.has(source)) materials.set(source, source.clone());
    return materials.get(source);
  };
  for (const [source, target] of mapped) {
    if (!source.isMesh) continue;
    target.material = Array.isArray(source.material) ? source.material.map(copyMaterial) : copyMaterial(source.material);
    if (source.isSkinnedMesh) {
      target.bind(rig, source.bindMatrix);
      target.frustumCulled = false;
    }
  }
  const top = root.getObjectByName("TopGarment");
  const originalShirt = {geometry: top.geometry, color: top.material.color.clone()};
  const mixer = new THREE.AnimationMixer(root);
  let playing, disposed = false, revision = 0, equipped = null;

  const instance = {
    root, body, clips, mixer,
    /** @param {unknown} value */
    setShirtPalette(value) {
      if (disposed) return;
      palette = value;
      applyShirtPalette(top, originalShirt, () => asset.neutralShirt, value);
      equipped?.setBasePalette(value);
    },
    async setOutfit(outfit, colors = {}) {
      if (disposed) return false;
      const id = ++revision;
      const selection = outfitSelection(outfit);
      const hasModules = Object.keys(selection).length > 0;
      const pack = hasModules && body !== "prototype" ? await loadWardrobe(asset) : null;
      if (disposed || id !== revision) return false;
      equipped?.dispose();
      equipped = pack ? equipWardrobe(root, rig, pack, selection, colors, ownGeometry, linearRGB) : null;
      equipped?.setBasePalette(palette);
      return !hasModules || !!pack;
    },
    /** @param {unknown} name */
    play(name) {
      if (disposed) return;
      const clip = clips.find(c => c.name === name) || clips.find(c => c.name === "Idle");
      if (playing?.getClip() === clip) return;
      playing?.stop();
      playing = mixer.clipAction(clip).reset().play();
    },
    /** @param {number} seconds */
    update(seconds) {
      if (!disposed && Number.isFinite(seconds) && seconds >= 0) mixer.update(seconds);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      root.parent?.remove(root);
      equipped?.dispose();
      equipped = null;
      rig.dispose();
      for (const material of materials.values()) material.dispose();
      materials.clear();
      playing = null;
      released();
    },
  };
  instance.setShirtPalette(palette);
  instance.play("Idle");
  mixer.update(0);
  return instance;
}

/**
 * The loader transfers ownership of a fresh, unrendered GLTF result to the cache.
 * The cache owns source meshes, clips, textures and materials. Instances borrow
 * geometry, clips and texture maps, and own their bones, mixer and materials.
 * @param {(url: string) => Promise<any>} load
 */
export function createAppearanceCache(load) {
  const requests = new Map(), sources = new Set(), sharedGeometries = new Set();
  const wardrobes = new Map();
  let closed = false, pending = 0, live = 0;

  function loadWardrobe(asset) {
    const body = asset.body;
    if (!wardrobes.has(body)) {
      pending++;
      const request = Promise.resolve().then(() => load("/tools/character-preview/packs/wardrobe-" + body + "-1.glb")).then(gltf => {
        try {
          const pack = prepareWardrobe(gltf.scene, asset);
          let neutralInner;
          pack.tintBaseInner = (mesh, value) => {
            const source = pack.meshes.get("Top_Default_Inner");
            applyShirtPalette(mesh, {geometry: source.geometry, color: source.material.color}, () => {
              if (!neutralInner) {
                neutralInner = makeNeutralShirt(source);
                sharedGeometries.add(neutralInner);
              }
              return neutralInner;
            }, value);
          };
          sources.add(gltf.scene);
          return pack;
        } catch (error) {
          releaseSources([gltf?.scene]);
          throw error;
        }
      }).catch(() => {
        wardrobes.delete(body);
        return null;
      }).finally(() => pending--);
      wardrobes.set(body, request);
    }
    return wardrobes.get(body);
  }

  function get(body) {
    if (!requests.has(body)) {
      const request = Promise.resolve().then(() => load(BODY_ASSETS[body])).then(gltf => {
        try {
          const asset = prepare(gltf, body);
          sources.add(asset.scene);
          sharedGeometries.add(asset.neutralShirt);
          return asset;
        } catch (error) {
          releaseSources([gltf?.scene]);
          throw error;
        }
      }).catch(() => {
        requests.delete(body);
        return null;
      });
      requests.set(body, request);
    }
    return requests.get(body);
  }

  return {
    /** @param {{body?: unknown, shirt?: unknown} | null} [options] */
    async create(options = {}) {
      if (closed) throw new Error("Appearance cache is disposed");
      const requested = options?.body === "fem" ? "fem" : "masc";
      pending++;
      try {
        const asset = await get(requested) || await get("prototype");
        if (!asset) return null;
        const instance = instantiate(asset, options?.shirt, () => live--, loadWardrobe, geometry => sharedGeometries.add(geometry));
        live++;
        return instance;
      } finally {
        pending--;
      }
    },
    dispose() {
      if (closed) return;
      if (live || pending) throw new Error("Appearance cache is in use");
      closed = true;
      releaseSources(sources, sharedGeometries);
      sharedGeometries.clear();
      sources.clear();
      requests.clear();
      wardrobes.clear();
    },
  };
}
