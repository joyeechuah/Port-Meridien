// `node tests/support/stage-site.js <dir>`: the files GitHub Pages publishes, copied into <dir> (default _site), with
// each script tag in index.html stamped from the copied file's own bytes. The Pages workflow
// (.github/workflows/pages.yml) runs it and publishes <dir>. The site is index.html, 404.html, js/, audio/, fonts/,
// vendor/ (three.js and its GLTFLoader), assets/, the shared Wardrobe modules and packs, and the social preview
// picture. The rest of docs/ and the Studio page stay local.
// Decided 24 Nov 2026 (docs/SCRIPT_RELEASES.md, option A): the stamps are
// written here, on the published copy, so feature branches stop conflicting over them.
const fs = require("fs");
const path = require("path");
const { ROOT, TAG, stampOf } = require("./source");

const SITE = ["index.html", "404.html", "js", "audio", "fonts", "vendor", "assets"];
const SOCIAL_PREVIEW = "docs/images/social-preview.jpg";
const WARDROBE_DIR = "tools/character-preview";
const WARDROBE_PACKS = { masc: "packs/wardrobe-masc-1.glb", fem: "packs/wardrobe-fem-1.glb" };
const WARDROBE_BODIES = ["masc", "fem"].map(body => `assets/models/characters/body-${body}-1.glb`);
const WARDROBE_RUNTIME = ["appearance.js", "wardrobe.js", ...Object.values(WARDROBE_PACKS)]
  .map(file => WARDROBE_DIR + "/" + file);
const PUBLISHED = [...SITE, ...WARDROBE_RUNTIME, SOCIAL_PREVIEW];
// a folder that may be replaced: a new or empty one, or an earlier build (stamped, and with nothing else beside it)
const BUILT = new Set(PUBLISHED.map((f) => f.split("/")[0]));
const replaceable = (dir) => {
  if (!fs.existsSync(dir)) return true;
  if (!fs.statSync(dir).isDirectory()) return false;
  const files = fs.readdirSync(dir), page = path.join(dir, "index.html");
  return !files.length || files.every((f) => BUILT.has(f)) && fs.existsSync(page) && /src="js\/core\.js\?v=[0-9a-f]{10}"/.test(fs.readFileSync(page, "utf8"));
};

// copies src's site into out and stamps it; returns the scripts in load order, or throws on anything wrong
// It builds in a sibling directory and only then replaces out, so a run that fails (a missing file, a bad tag) leaves
// the last good build in place (it used to delete it first: Codex's audit). out mustn't be, contain or sit inside src
function stageSite(src = ROOT, out = path.resolve("_site")) {
  src = path.resolve(src);
  out = path.resolve(out);
  const inside = (a, b) => {
    const r = path.relative(b, a);
    return r === "" || (!r.startsWith("..") && !path.isAbsolute(r));
  };
  if (inside(out, src) && [...SITE, "tools"].some((f) => inside(out, path.join(src, f)))) throw new Error(`staging into ${out} would write over the site's own files`);
  if (inside(src, out)) throw new Error(`staging into ${out} would delete the source at ${src}`);
  if (!replaceable(out)) throw new Error(`${out} isn't an earlier build: staging there would delete what it holds`);
  for (const f of PUBLISHED) if (!fs.existsSync(path.join(src, f))) throw new Error(`the site's ${f} isn't in ${src}`);
  const work = fs.mkdtempSync(path.join(path.dirname(out), "." + path.basename(out) + "-"));
  try {
    const scripts = stageInto(src, work);
    fs.rmSync(out, { recursive: true, force: true });
    fs.renameSync(work, out);
    return scripts;
  } catch (e) {
    fs.rmSync(work, { recursive: true, force: true });
    throw e;
  }
}
function stageInto(src, out) {
  for (const f of PUBLISHED) {
    const dest = path.join(out, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(path.join(src, f), dest, { recursive: true });
  }
  stampWardrobe(out);
  const page = path.join(out, "index.html"),
    scripts = [];
  const html = fs.readFileSync(page, "utf8").replace(TAG, (tag, rel) => {
    const file = path.join(out, rel);
    if (!fs.existsSync(file)) throw new Error(`index.html loads ${rel}, which isn't there`);
    if (scripts.includes(rel)) throw new Error(`index.html loads ${rel} twice`);
    scripts.push(rel);
    return `<script src="${rel}?v=${stampOf(fs.readFileSync(file))}"></script>`;
  });
  // every script tag that names a file in js/ was stamped: none left in another form, and none still on ?v=dev
  const tags = (html.match(/<script[^>]*\ssrc="js\//g) || []).length;
  if (!scripts.length || tags !== scripts.length) throw new Error(`stamped ${scripts.length} of ${tags} script tags in index.html`);
  if (/\?v=dev\b/.test(html)) throw new Error("a ?v=dev tag is left in the published index.html");
  fs.writeFileSync(page, html);
  return scripts;
}

function stampWardrobe(out) {
  const [appearance, wardrobe] = WARDROBE_RUNTIME;
  const stampedUrl = (url, file) =>
    `${url}?v=${stampOf(fs.readFileSync(path.join(out, file)))}`;
  const packUrls = Object.fromEntries(Object.entries(WARDROBE_PACKS).map(([body, file]) => {
    const relative = `${WARDROBE_DIR}/${file}`;
    return [body, stampedUrl("/" + relative, relative)];
  }));
  const bodyReferences = WARDROBE_BODIES.map(file => {
    const url = "/" + file;
    return [JSON.stringify(url), JSON.stringify(stampedUrl(url, file))];
  });

  // Hash appearance.js after stamping its catalogue import and model URLs.
  rewriteWardrobeReferences(out, appearance, [
    ['"./wardrobe.js"', JSON.stringify(stampedUrl("./wardrobe.js", wardrobe))],
    ['"/tools/character-preview/packs/wardrobe-" + body + "-1.glb"', `(${JSON.stringify(packUrls)})[body]`],
    ...bodyReferences,
  ]);
  rewriteWardrobeReferences(out, "js/wardrobe.js", [
    ['"appearance.js"', JSON.stringify(stampedUrl("appearance.js", appearance))],
    ['"wardrobe.js"', JSON.stringify(stampedUrl("wardrobe.js", wardrobe))],
  ]);
}

function rewriteWardrobeReferences(out, relative, replacements) {
  const file = path.join(out, relative);
  let text = fs.readFileSync(file, "utf8");
  for (const [source, stamped] of replacements) {
    const parts = text.split(source);
    if (parts.length !== 2) throw new Error(`${relative}: expected exactly one Wardrobe reference ${source}`);
    text = parts.join(stamped);
  }
  const references = /((?:appearance|wardrobe)\.js|(?:wardrobe|body)-(?:masc|fem)-1\.glb)([^"'\x60\s]*)["'\x60]/g;
  for (const [, name, query] of text.matchAll(references)) {
    if (!/^\?v=[0-9a-f]{10}$/.test(query)) throw new Error(`${relative}: unstamped Wardrobe reference ${name}${query}`);
  }
  fs.writeFileSync(file, text);
}

module.exports = { SITE, SOCIAL_PREVIEW, WARDROBE_BODIES, WARDROBE_RUNTIME, stageSite };

if (require.main === module) {
  const out = path.resolve(process.argv[2] || "_site");
  const scripts = stageSite(ROOT, out);
  console.log(`staged ${scripts.length} scripts in ${path.relative(process.cwd(), out) || "."}`);
}
