// The published copy of the site (tests/support/stage-site.js, run by .github/workflows/pages.yml): only the files
// players load, every script tag stamped from the bytes published beside it, whether the repository's index.html
// carries stamps or the fixed ?v=dev tags (docs/SCRIPT_RELEASES.md, option A). Node only: no browser.
const { test, expect } = require("@playwright/test");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ROOT, TAG, stampOf, scriptFiles } = require("./support/source");
const { SITE, SOCIAL_PREVIEW, WARDROBE_RUNTIME, stageSite } = require("./support/stage-site");

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), "pm-" + name + "-"));
const stamped = (dir) => [...fs.readFileSync(path.join(dir, "index.html"), "utf8").matchAll(TAG)].map((m) => ({ rel: m[1], v: m[2] }));
const read = (dir, file) => fs.readFileSync(path.join(dir, file));
const foundations = ["masc", "fem"].map(body => `assets/models/characters/body-${body}-1.glb`);
const fixture = () => {
  const src = tmp("src");
  for (const f of [...SITE, ...WARDROBE_RUNTIME]) fs.cpSync(path.join(ROOT, f), path.join(src, f), { recursive: true });
  fs.mkdirSync(path.join(src, path.dirname(SOCIAL_PREVIEW)), { recursive: true });
  fs.cpSync(path.join(ROOT, SOCIAL_PREVIEW), path.join(src, SOCIAL_PREVIEW));
  return src;
};

test("the published site includes only the game and its dependencies, with scripts stamped from their own bytes", () => {
  const out = tmp("site");
  const scripts = stageSite(ROOT, out);
  expect(fs.readdirSync(out).sort()).toEqual([...SITE, "docs", "tools"].sort());
  for (const file of WARDROBE_RUNTIME.filter(f => !f.endsWith("/appearance.js"))) expect(read(out, file)).toEqual(read(ROOT, file));
  expect(fs.readdirSync(path.join(out, "tools/character-preview")).sort()).toEqual(["appearance.js", "packs", "wardrobe.js"]);
  expect(scripts).toEqual(scriptFiles().map((f) => f.rel));
  for (const s of stamped(out)) expect(s.v, s.rel).toBe(stampOf(fs.readFileSync(path.join(out, s.rel), "utf8")));
  // The other classic scripts are copied unchanged. The Wardrobe entry's stamp covers its rewritten import URLs.
  for (const f of scriptFiles().filter(f => f.rel !== "js/wardrobe.js"))
    expect(stamped(out).find((s) => s.rel === f.rel).v).toBe(stampOf(f.text));
});

test("the staged site publishes the social preview named in index.html, and nothing else from docs", () => {
  const out = tmp("preview");
  stageSite(ROOT, out);
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const image = /property="og:image" content="https:\/\/joyeechuah\.github\.io\/Port-Meridien\/([^"]+)"/.exec(html);
  const twitter = /name="twitter:image" content="https:\/\/joyeechuah\.github\.io\/Port-Meridien\/([^"]+)"/.exec(html);
  expect(image, "og:image").toBeTruthy();
  expect(twitter, "twitter:image").toBeTruthy();
  expect(twitter[1]).toBe(image[1]);
  expect(image[1]).toBe(SOCIAL_PREVIEW);
  expect(fs.existsSync(path.join(out, image[1])), image[1]).toBe(true);
  expect(read(out, image[1])).toEqual(read(ROOT, image[1]));
  expect(fs.readdirSync(path.join(out, "docs")).sort()).toEqual(["images"]);
  expect(fs.readdirSync(path.join(out, "docs/images")).sort()).toEqual(["social-preview.jpg"]);
  expect(html).toContain('property="og:image:width" content="1280"');
  expect(html).toContain('property="og:image:height" content="640"');
  expect(html).toMatch(/property="og:image:alt" content="[^"]+"/);
});

test("staging only ever replaces an earlier build: any other folder, or a file, stays as it is", () => {
  const src = fixture(), keep = (...at) => { const f = path.join(...at); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, "keep me"); return f; };
  const elsewhere = tmp("elsewhere"), lookalike = tmp("lookalike");
  // the project's own folders that aren't the site's, docs among them (a build has a docs too, for one picture), a single
  // file, a folder elsewhere, and another site laid out like this one: each used to be deleted
  const kept = [keep(src, "docs", "GUIDE.md"), keep(src, "notes", "plan.md"), keep(src, "README.md"), keep(elsewhere, "photo.jpg"), keep(lookalike, "index.html")];
  keep(lookalike, "js", "app.js");
  for (const [out, file] of [[path.join(src, "docs"), kept[0]], [path.join(src, "notes"), kept[1]], [kept[2], kept[2]], [elsewhere, kept[3]], [lookalike, kept[4]]]) {
    expect(() => stageSite(src, out), out).toThrow(/isn't an earlier build/);
    expect(fs.readFileSync(file, "utf8"), file).toBe("keep me");
  }
  const out = path.join(src, "_site");
  expect(stageSite(src, out)).toEqual(stageSite(src, out));
});

test("staging stamps the Wardrobe dependency graph from models through the index tag", () => {
  const out = tmp("wardrobe");
  stageSite(ROOT, out);
  const [appearance, wardrobe, ...packs] = WARDROBE_RUNTIME;
  const moduleText = read(out, appearance).toString("utf8");
  const entry = read(out, "js/wardrobe.js");
  expect(moduleText).toContain(`"./wardrobe.js?v=${stampOf(read(out, wardrobe))}"`);
  for (const pack of packs) expect(moduleText).toContain(`"/${pack}?v=${stampOf(read(out, pack))}"`);
  for (const body of foundations) {
    expect(read(out, body)).toEqual(read(ROOT, body));
    expect(moduleText).toContain(`"/${body}?v=${stampOf(read(out, body))}"`);
  }
  for (const file of [appearance, wardrobe])
    expect(entry.toString("utf8")).toContain(`"${path.basename(file)}?v=${stampOf(read(out, file))}"`);
  expect(stamped(out).find(s => s.rel === "js/wardrobe.js").v).toBe(stampOf(entry));
  expect(read(ROOT, appearance).toString("utf8")).not.toContain("?v=");
  expect(read(ROOT, "js/wardrobe.js").toString("utf8")).not.toContain("?v=");
});

test("a missing or unstamped Wardrobe reference stops staging", () => {
  const src = fixture(), entry = path.join(src, "js/wardrobe.js"), original = fs.readFileSync(entry, "utf8");
  fs.writeFileSync(entry, original.replace('"appearance.js"', '"renamed.js"'));
  expect(() => stageSite(src, tmp("missing-reference"))).toThrow(/js\/wardrobe\.js.*appearance\.js/);
  fs.writeFileSync(entry, original + "\nvoid import('../tools/character-preview/appearance.js');\n");
  expect(() => stageSite(src, tmp("unstamped-reference"))).toThrow(/unstamped.*appearance\.js/i);
  fs.writeFileSync(entry, original);
  fs.rmSync(path.join(src, WARDROBE_RUNTIME[2]));
  expect(() => stageSite(src, tmp("missing-pack"))).toThrow(/wardrobe-masc-1\.glb/);
});

test("a missing foundation body or an unstamped reference stops staging", () => {
  const src = fixture(), [appearance] = WARDROBE_RUNTIME;
  const [masc, fem] = foundations;
  fs.appendFileSync(path.join(src, appearance), `\nvoid '/${masc}';\n`);
  expect(() => stageSite(src, tmp("unstamped-body"))).toThrow(/unstamped.*body-masc-1\.glb/i);
  fs.rmSync(path.join(src, fem));
  expect(() => stageSite(src, tmp("missing-body"))).toThrow(/body-fem-1\.glb/);
});

test("a repository on fixed ?v=dev tags is published fully stamped, and a missing script stops the deploy", () => {
  const src = fixture();
  expect(() => stageSite(src, path.join(src, "tools"))).toThrow(/write over the site's own files/);
  const page = path.join(src, "index.html");
  fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace(TAG, (tag, rel) => `<script src="${rel}?v=dev"></script>`));
  const out = tmp("out");
  stageSite(src, out);
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  expect(html).not.toContain("?v=dev");
  for (const s of stamped(out)) expect(s.v, s.rel).toMatch(/^[0-9a-f]{10}$/);
  fs.rmSync(path.join(src, "js", "net.js"));
  expect(() => stageSite(src, tmp("broken"))).toThrow(/js\/net\.js/);
});
