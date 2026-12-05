import { COASTAL_COLORS, equipWardrobe, outfitSelection, prepareWardrobe } from "./wardrobe.js";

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

// The eyes blink at a resting rate: after a gap drawn between gap[0] and gap[1] seconds (people at rest blink every few
// seconds, irregularly), the lids close, stay shut a moment and open more slowly than they closed. The foundation
// bodies' Blink morph closes the upper lids (tools/blender/humanoid_kit.py); the prototype has none and never blinks.
export const BLINK = Object.freeze({ gap: Object.freeze([2.2, 6]), close: .07, hold: .04, open: .12 });

/** @param {number} t seconds into a blink; the lids' closure, 0 open to 1 shut */
export function blinkWeight(t) {
  const { close, hold, open } = BLINK;
  if (!(t > 0) || t >= close + hold + open) return 0;
  if (t < close) return t / close;
  if (t < close + hold) return 1;
  const k = 1 - (t - close - hold) / open;
  return k * k * (3 - 2 * k);
}

function linearRGB(hex) {
  return [16, 8, 0].map(shift => {
    const srgb = ((hex >> shift) & 255) / 255;
    return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
  });
}

// The exporter has already transformed and quantized the baked RGB. Recover relative shading in the original color
// layer, without reusing its hue: one brightness per vertex.
function bakedLuminance(mesh) {
  const source = mesh.geometry.getAttribute("color");
  if (!source || source.itemSize !== 3 || !(source.array instanceof Float32Array) ||
      source.normalized || !mesh.material.vertexColors) {
    throw new Error("Invalid foundation " + mesh.name + " material");
  }
  const undoExportCurve = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
  const luminance = [];
  for (let i = 0; i < source.count; i++) {
    const value = .2126 * undoExportCurve(source.getX(i)) +
      .7152 * undoExportCurve(source.getY(i)) + .0722 * undoExportCurve(source.getZ(i));
    if (!Number.isFinite(value) || value < 0) throw new Error("Invalid " + mesh.name + " vertex color");
    luminance.push(value);
  }
  return luminance;
}

function makeNeutralShirt(shirt) {
  const luminance = bakedLuminance(shirt);
  const brightest = Math.max(0, ...luminance);
  if (brightest <= 0) throw new Error("Missing shirt shading");

  const neutral = shirt.geometry.clone();
  const color = neutral.getAttribute("color");
  for (let i = 0; i < color.count; i++) {
    const shade = luminance[i] / brightest;
    color.setXYZ(i, shade, shade, shade);
  }
  return neutral;
}

// The foundation pieces besides the top that take their slot's colour while no pack style replaces them.
const FOUNDATION_PIECES = Object.freeze({ hair: "Hair", bottom: "BottomGarment", shoes: "Footwear" });

/**
 * Each vertex's share of the piece's brightest shade, or -1 for a vertex that keeps its baked colour. A piece with a
 * second band far lighter or darker than the rest (the Footwear's soles) keeps that band as it is: the bands split at
 * the widest step in brightness when it is over 2x (3.7x on the shoes, 1.3x at most within any other piece), and the
 * slot colour reaches the band with more vertices.
 */
function pieceShading(mesh) {
  const luminance = bakedLuminance(mesh);
  const sorted = luminance.slice().sort((a, b) => a - b);
  let widest = 2, cut = -1;
  for (let i = 1; i < sorted.length; i++) {
    const step = sorted[i] / Math.max(sorted[i - 1], 1e-6);
    if (step > widest) {
      widest = step;
      cut = sorted[i];
    }
  }
  const darker = cut < 0 ? 0 : luminance.filter(v => v < cut).length;
  const tinted = cut < 0 ? () => true : darker * 2 >= luminance.length ? v => v < cut : v => v >= cut;
  const brightest = Math.max(0, ...luminance.filter(tinted));
  if (brightest <= 0) throw new Error("Missing " + mesh.name + " shading");
  return Float32Array.from(luminance, v => tinted(v) ? v / brightest : -1);
}

/** The piece's geometry with its shading in the colour hex, baked into the vertex colours. */
function tintPiece(mesh, shades, hex) {
  const geometry = mesh.geometry.clone();
  const color = geometry.getAttribute("color");
  const [r, g, b] = linearRGB(hex);
  shades.forEach((shade, i) => {
    if (shade >= 0) color.setXYZ(i, r * shade, g * shade, b * shade);
  });
  return geometry;
}

/** @param {unknown} value a COASTAL_COLORS name */
const coastalHex = value => typeof value === "string" && Object.hasOwn(COASTAL_COLORS, value) ? COASTAL_COLORS[value] : undefined;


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
  // The body skin the wardrobe masks and patches: named by its material (Body_MascSurface or Body_FemSurface), not
  // taken as the first skinned mesh. The prototype has none; it never wears the modular wardrobe.
  /** @type {any} */
  let skin = null;
  if (body !== "prototype") {
    const surface = "Body_" + body[0].toUpperCase() + body.slice(1) + "Surface";
    scene.traverse(mesh => {
      if (!mesh.isSkinnedMesh || Array.isArray(mesh.material) || mesh.material.name !== surface) return;
      if (skin) throw new Error("Ambiguous body skin");
      skin = mesh;
    });
    if (!skin?.geometry.index) throw new Error("Missing body skin");
  }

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
  // Each foundation piece's shading, and its geometry in each slot colour once worn (shared by every instance).
  const pieces = new Map();
  for (const name of Object.values(FOUNDATION_PIECES)) {
    const mesh = scene.getObjectByName(name);
    if (mesh?.isMesh) pieces.set(name, { mesh, shades: pieceShading(mesh), tints: new Map() });
  }
  return { scene, clips: Object.freeze(animations.slice()), sourceRig, skin, body, neutralShirt: makeNeutralShirt(shirt), pieces };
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

/** @param {unknown} value a SHIRT_PALETTES name */
const shirtHex = value => typeof value === "string" && Object.hasOwn(SHIRT_PALETTES, value) ? SHIRT_PALETTES[value] : undefined;

/** @param {number | undefined} hex the shirt's colour, or undefined for its own baked colours */
function applyShirtColor(mesh, original, neutral, hex) {
  if (hex === undefined) {
    mesh.geometry = original.geometry;
    mesh.material.color.copy(original.color);
    return;
  }
  mesh.geometry = neutral();
  const [r, g, b] = linearRGB(hex);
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
  // The foundation hair, bottom and shoes, with the geometry each started with.
  const pieces = [];
  for (const [slot, name] of Object.entries(FOUNDATION_PIECES)) {
    const source = asset.pieces.get(name);
    const mesh = source && mapped.get(source.mesh);
    if (mesh) pieces.push({ slot, mesh, source, geometry: mesh.geometry });
  }
  /**
   * @param {{mesh: any, source: any, geometry: any}} piece
   * @param {number | undefined} hex
   */
  const paintPiece = ({ mesh, source, geometry }, hex) => {
    if (hex === undefined) {
      mesh.geometry = geometry;
      return;
    }
    if (!source.tints.has(hex)) {
      const tinted = tintPiece(source.mesh, source.shades, hex);
      source.tints.set(hex, tinted);
      ownGeometry(tinted);
    }
    mesh.geometry = source.tints.get(hex);
  };
  const bodySurface = asset.skin ? mapped.get(asset.skin) : null;
  const mixer = new THREE.AnimationMixer(root);
  let playing, disposed = false, revision = 0, equipped = null;
  // Every mesh with the Blink morph (both primitives of the body), and the blink's clock: the wait before the next, or
  // the time into the current one.
  const lids = [];
  root.traverse(node => {
    const index = node.morphTargetDictionary?.Blink;
    if (node.isMesh && index !== undefined) lids.push([node, index]);
  });
  const nextGap = () => BLINK.gap[0] + Math.random() * (BLINK.gap[1] - BLINK.gap[0]);
  let blinkWait = nextGap(), blinkAt = -1;
  const blink = seconds => {
    if (!lids.length) return;
    if (blinkAt < 0) {
      blinkWait -= seconds;
      if (blinkWait <= 0) blinkAt = -blinkWait;
    } else {
      blinkAt += seconds;
    }
    if (blinkAt >= BLINK.close + BLINK.hold + BLINK.open) {
      blinkAt = -1;
      blinkWait = nextGap();
    }
    const weight = blinkAt < 0 ? 0 : blinkWeight(blinkAt);
    for (const [mesh, index] of lids) mesh.morphTargetInfluences[index] = weight;
  };
  // The foundation top (and the plain inner top under outerwear) takes the wardrobe's top colour when one is chosen
  // and no modular top is worn, and the shirt palette otherwise. The top colour used to reach only modular tops, so
  // choosing it for the foundation top changed nothing on screen (#178 review).
  /** @type {number | undefined} */
  let topHex;
  const shirtColor = () => topHex ?? shirtHex(palette);
  const paintTop = () => {
    const hex = shirtColor();
    applyShirtColor(top, originalShirt, () => asset.neutralShirt, hex);
    equipped?.setBaseColor(hex);
  };

  const instance = {
    root, body, clips, mixer,
    /** @param {unknown} value */
    setShirtPalette(value) {
      if (disposed) return;
      palette = value;
      paintTop();
    },
    async setOutfit(outfit, colors = {}) {
      if (disposed) return false;
      const id = ++revision;
      const selection = outfitSelection(outfit);
      const hasModules = Object.keys(selection).length > 0;
      const pack = hasModules && body !== "prototype" ? await loadWardrobe(asset) : null;
      if (disposed || id !== revision) return false;
      equipped?.dispose();
      equipped = pack ? equipWardrobe(root, rig, bodySurface, pack, selection, colors, ownGeometry, linearRGB) : null;
      topHex = selection.top ? undefined : coastalHex(colors?.top);
      paintTop();
      // A foundation hair, bottom or shoes piece takes its slot's colour too; a pack style worn in its place hides it,
      // and it goes back to its own colours.
      for (const piece of pieces) paintPiece(piece, selection[piece.slot] ? undefined : coastalHex(colors?.[piece.slot]));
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
      if (disposed || !Number.isFinite(seconds) || seconds < 0) return;
      mixer.update(seconds);
      blink(seconds);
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

// How long a model may take to arrive before the request counts as failed.
export const LOAD_TIMEOUT_MS = 30000;

/**
 * The loader transfers ownership of a fresh, unrendered GLTF result to the cache.
 * The cache owns source meshes, clips, textures and materials. Instances borrow
 * geometry, clips and texture maps, and own their bones, mixer and materials.
 * @param {(url: string) => Promise<any>} load
 * @param {{timeoutMs?: number}} [options]
 */
export function createAppearanceCache(load, { timeoutMs = LOAD_TIMEOUT_MS } = {}) {
  const requests = new Map(), sources = new Set(), sharedGeometries = new Set();
  const wardrobes = new Map();
  let closed = false, live = 0;

  // A request that never settled used to hold setOutfit, create and the cache's disposal forever (#178 review). After
  // timeoutMs it counts as failed, like a missing file, and the next use asks again. A result that arrives after that,
  // or after the cache is disposed, is released at once.
  /** @param {string} url */
  function fetchModel(url) {
    return new Promise((resolve, reject) => {
      let late = false;
      const timer = setTimeout(() => { late = true; reject(new Error("Timed out loading " + url)); }, timeoutMs);
      Promise.resolve().then(() => load(url)).then(gltf => {
        if (late || closed) releaseSources([gltf?.scene]);
        if (late) return;
        clearTimeout(timer);
        if (closed) reject(new Error("Appearance cache is disposed"));
        else resolve(gltf);
      }, error => {
        clearTimeout(timer);
        if (!late) reject(error);
      });
    });
  }

  function loadWardrobe(asset) {
    const body = asset.body;
    if (!wardrobes.has(body)) {
      const request = fetchModel("/tools/character-preview/packs/wardrobe-" + body + "-1.glb").then(gltf => {
        try {
          const pack = prepareWardrobe(gltf.scene, asset);
          let neutralInner;
          /** @param {number | undefined} hex */
          pack.tintBaseInner = (mesh, hex) => {
            const source = pack.meshes.get("Top_Default_Inner");
            applyShirtColor(mesh, {geometry: source.geometry, color: source.material.color}, () => {
              if (!neutralInner) {
                neutralInner = makeNeutralShirt(source);
                sharedGeometries.add(neutralInner);
              }
              return neutralInner;
            }, hex);
          };
          sources.add(gltf.scene);
          return pack;
        } catch (error) {
          releaseSources([gltf?.scene]);
          throw error;
        }
      }).catch(() => {
        if (wardrobes.get(body) === request) wardrobes.delete(body);
        return null;
      });
      wardrobes.set(body, request);
    }
    return wardrobes.get(body);
  }

  function get(body) {
    if (!requests.has(body)) {
      const request = fetchModel(BODY_ASSETS[body]).then(gltf => {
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
        if (requests.get(body) === request) requests.delete(body);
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
      const asset = await get(requested) || (!closed && await get("prototype"));
      // (disposed while the models loaded: nothing to build on)
      if (!asset || closed) return null;
      const instance = instantiate(asset, options?.shirt, () => live--, loadWardrobe, geometry => sharedGeometries.add(geometry));
      live++;
      return instance;
    },
    // Live instances must be disposed first. Requests still loading don't block it: they resolve to nothing, and
    // whatever they load is released when it arrives.
    dispose() {
      if (closed) return;
      if (live) throw new Error("Appearance cache is in use");
      closed = true;
      releaseSources(sources, sharedGeometries);
      sharedGeometries.clear();
      sources.clear();
      requests.clear();
      wardrobes.clear();
    },
  };
}
