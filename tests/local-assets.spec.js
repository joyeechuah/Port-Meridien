// What the game needs to start comes with it: three.js r128 from vendor/ (checked against the same hash as cdnjs's
// copy) and the Barlow fonts from fonts/. The page asks no other site for anything until you sign in or play together.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { test, expect } = require("./support/game");
const { ROOT } = require("./support/source");

test("vendor/three.min.js on disk and over HTTP matches index.html's SRI digest verbatim", async ({ request }) => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const scriptTag = html.match(/<script\b[^>]*\bsrc="vendor\/three\.min\.js"[^>]*>/i);
  expect(scriptTag, "index.html must load vendor/three.min.js").not.toBeNull();
  const sri = scriptTag[0].match(/\bintegrity="(sha512-[A-Za-z0-9+/=]+)"/);
  expect(sri, "vendor/three.min.js script tag must keep its SHA-512 SRI attribute").not.toBeNull();
  expect(html).toContain('http-equiv="Content-Security-Policy"');

  const diskBytes = fs.readFileSync(path.join(ROOT, "vendor", "three.min.js"));
  expect(diskBytes.includes(0x0d), "vendor/three.min.js must not contain CR bytes (core.autocrlf=true)").toBe(false);
  const diskDigest = "sha512-" + crypto.createHash("sha512").update(diskBytes).digest("base64");
  expect(diskDigest).toBe(sri[1]);

  const res = await request.get("/vendor/three.min.js");
  expect(res.ok()).toBe(true);
  const httpBytes = await res.body();
  const httpDigest = "sha512-" + crypto.createHash("sha512").update(httpBytes).digest("base64");
  expect(httpDigest).toBe(sri[1]);
});

test("default untouched startup loads vendored three.js r128 under SRI and CSP and reaches START", async ({ game, page }) => {
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI));
  });
  await game.open({ instrument: false, autostart: false, realFonts: true });
  await expect(page.locator("#lstart")).toBeVisible({ timeout: 180_000 });
  const state = await page.evaluate(() => ({
    three: typeof THREE !== "undefined" && THREE.REVISION,
    sri: document.querySelector('script[src="vendor/three.min.js"]')?.integrity || "",
    csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || "",
    violations: window.__csp,
  }));
  expect(state.three).toBe("128");
  expect(state.sri).toMatch(/^sha512-/);
  expect(state.csp).toContain("script-src 'self'");
  expect(state.violations).toEqual([]);
  expect(game.external).toEqual([]);
});

test("three.js and the fonts load from the game's own files, and nothing else is fetched from another site", async ({ game, page }) => {
  const asked = [];
  page.on("request", (r) => asked.push(r.url()));
  await game.open({ realFonts: true });
  await game.waitState("GARAGE");
  const r = await game.eval(async () => {
    await document.fonts.ready;
    return {
      three: typeof THREE !== "undefined" && THREE.REVISION,
      barlow: document.fonts.check("700 16px Barlow"),
      condensed: document.fonts.check("800 16px 'Barlow Condensed'"),
      loaded: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "") + " " + f.weight),
    };
  });
  expect(r.three).toBe("128");
  expect(r.barlow).toBe(true);
  expect(r.condensed).toBe(true);
  expect(r.loaded.length).toBeGreaterThan(0);
  expect(asked.filter((u) => /\/vendor\/three\.min\.js$/.test(u)).length).toBe(1);
  expect(asked.filter((u) => /\/fonts\/[\w-]+\.woff2$/.test(u)).length).toBeGreaterThan(0);
  expect(game.external).toEqual([]);
});

test("the page's security policy allows fonts only from the game's own site", async ({ game }) => {
  await game.open();
  const csp = await game.eval(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
  expect(csp).toContain("font-src 'self';");
  expect(csp).not.toMatch(/fonts\.g(oogleapis|static)\.com/);
});
