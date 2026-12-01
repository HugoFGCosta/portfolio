import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const exists = (p) => existsSync(join(root, p));

const siteFiles = () => {
  const files = ["index.html", "styles/main.css", "cv/cv.html", "cv/cv.css"];
  if (exists("scripts")) {
    for (const f of readdirSync(join(root, "scripts"))) files.push(`scripts/${f}`);
  }
  return files.filter(exists);
};

const profileLinks = [
  "https://www.linkedin.com/in/hugofgcosta/",
  "https://github.com/HugoFGCosta",
];

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check("noThirdPartyRequests", () => {
  const problems = [];
  for (const file of siteFiles()) {
    for (const [url] of read(file).matchAll(/https?:\/\/[^\s"')<>]+/g)) {
      const allowed =
        url.startsWith("http://www.w3.org/2000/svg") ||
        profileLinks.some((l) => url.startsWith(l.replace(/\/$/, "")));
      if (!allowed) problems.push(`${file}: ${url}`);
    }
  }
  return problems;
});

const banned = [
  "windows server", "linux", "c++", "c#", "starter", "facebook",
  "coreflux", "pig game",
];

check("bannedContent", () => {
  const problems = [];
  for (const file of siteFiles()) {
    const text = read(file).toLowerCase();
    for (const word of banned) if (text.includes(word)) problems.push(`${file}: "${word}"`);
  }
  return problems;
});

const privateTermsFile = "tests/private-terms.local.txt";
const privateTerms = exists(privateTermsFile)
  ? read(privateTermsFile).split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean)
  : [];

check("noPrivateTermsInPublishedFiles", () => {
  if (privateTerms.length === 0) {
    console.log(`note: ${privateTermsFile} not found, private-term scan skipped`);
    return [];
  }
  const files = [...siteFiles(), "package.json"];
  for (const f of readdirSync(join(root, "tests"))) {
    if (f !== "private-terms.local.txt") files.push(`tests/${f}`);
  }
  const problems = [];
  for (const file of files.filter(exists)) {
    const text = read(file).toLowerCase();
    for (const term of privateTerms) if (text.includes(term)) problems.push(`${file}: contains a private term`);
  }
  return problems;
});

check("profileLinks", () => {
  const html = read("index.html");
  const wanted = ["mailto:hfgcosta@protonmail.com", ...profileLinks];
  return wanted.filter((l) => !html.includes(`href="${l}"`)).map((l) => `index.html missing link to ${l}`);
});

check("fontsPresent", () => {
  const css = read("styles/main.css");
  const urls = [...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map((m) => m[1]);
  if (urls.length === 0) return ["styles/main.css references no woff2 font"];
  return urls.filter((u) => !exists(join("styles", u))).map((u) => `missing font ${u}`);
});

check("cvFilesPresent", () =>
  ["assets/cv/CV_HugoCosta_PT.pdf", "assets/cv/CV_HugoCosta_EN.pdf"]
    .filter((p) => !exists(p))
    .map((p) => `missing ${p}`));

const loadI18n = () => import(pathToFileURL(join(root, "scripts/i18n.js")).href);

check("i18nKeysMatch", async () => {
  const { pt, en } = await loadI18n();
  const a = Object.keys(pt).sort();
  const b = Object.keys(en).sort();
  const problems = [];
  for (const k of a) if (!b.includes(k)) problems.push(`en missing "${k}"`);
  for (const k of b) if (!a.includes(k)) problems.push(`pt missing "${k}"`);
  for (const [lang, dict] of [["pt", pt], ["en", en]]) {
    for (const [k, v] of Object.entries(dict)) {
      if (typeof v !== "string" || !v.trim()) problems.push(`${lang}.${k} is empty`);
    }
  }
  return problems;
});

check("htmlAndDictionaryAgree", async () => {
  const { en } = await loadI18n();
  const html = read("index.html");
  const used = new Set([...html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)].map((m) => m[1]));
  const problems = [];
  for (const k of used) if (!(k in en)) problems.push(`index.html uses unknown key "${k}"`);
  for (const k of Object.keys(en)) {
    if (!used.has(k) && !k.startsWith("meta_") && !k.startsWith("theme_")) {
      problems.push(`dictionary key "${k}" is never used`);
    }
  }
  return problems;
});

check("htmlFallbackIsEnglish", async () => {
  const { en } = await loadI18n();
  const html = read("index.html");
  const problems = [];
  const pattern = /<([a-z0-9]+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g;
  const found = [...html.matchAll(pattern)];
  if (found.length === 0) return ["index.html has no data-i18n elements"];
  for (const [, , key, inner] of found) {
    const text = inner.replace(/\s+/g, " ").trim();
    if (en[key] !== undefined && text !== en[key]) problems.push(`"${key}" in HTML differs from en dictionary`);
  }
  return problems;
});

check("pickLanguage", async () => {
  const { pickLanguage } = await loadI18n();
  const cases = [
    [["pt", "en-US"], "pt"],
    [["en", "pt-PT"], "en"],
    [[null, "pt-PT"], "pt"],
    [[null, "pt"], "pt"],
    [[null, "en-GB"], "en"],
    [[null, undefined], "en"],
    [["fr", "pt-PT"], "pt"],
    [["fr", "de-DE"], "en"],
  ];
  return cases
    .filter(([args, want]) => pickLanguage(...args) !== want)
    .map(([args, want]) => `pickLanguage(${JSON.stringify(args)}) should be ${want}`);
});

const palette = ["#2c3e50", "#34495e", "#7f8c8d", "#bdc3c7", "#ecf0f1"];

check("paletteOnly", () => {
  const problems = [];
  for (const file of ["styles/main.css", "index.html", "cv/cv.css", "cv/cv.html"].filter(exists)) {
    const text = read(file).toLowerCase();
    for (const [, hex] of text.matchAll(/(?:#|%23)([0-9a-f]{6}|[0-9a-f]{3})\b/g)) {
      const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
      if (!palette.includes("#" + full)) problems.push(`${file}: #${hex} is not in the palette`);
    }
    if (/rgba?\(/.test(text)) problems.push(`${file}: uses rgb()/rgba() instead of a palette variable`);
  }
  return problems;
});

check("contrast", () => {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const text = [
    ["#ecf0f1", "#2c3e50"], ["#bdc3c7", "#2c3e50"], ["#ecf0f1", "#34495e"], ["#bdc3c7", "#34495e"],
    ["#2c3e50", "#ecf0f1"], ["#34495e", "#ecf0f1"], ["#2c3e50", "#bdc3c7"],
  ];
  return text.filter(([fg, bg]) => ratio(fg, bg) < 4.5).map(([fg, bg]) => `${fg} on ${bg} is ${ratio(fg, bg).toFixed(2)}:1, needs 4.5`);
});

check("pickTheme", async () => {
  const { pickTheme } = await import(pathToFileURL(join(root, "scripts/theme.js")).href);
  const cases = [
    [["dark", false], "dark"],
    [["light", true], "light"],
    [[null, true], "dark"],
    [[null, false], "light"],
    [["blue", true], "dark"],
    [[undefined, undefined], "light"],
  ];
  return cases
    .filter(([args, want]) => pickTheme(...args) !== want)
    .map(([args, want]) => `pickTheme(${JSON.stringify(args)}) should be ${want}`);
});

check("heroAxes", async () => {
  const { axesFor } = await import(pathToFileURL(join(root, "scripts/hero.js")).href);
  const rest = { wght: 350, wdth: 80 };
  const cases = [
    [[0, 300], { wght: 800, wdth: 100 }],
    [[-5, 300], { wght: 800, wdth: 100 }],
    [[150, 300], { wght: 575, wdth: 90 }],
    [[300, 300], rest],
    [[1000, 300], rest],
    [[10, 0], rest],
  ];
  return cases
    .filter(([args, want]) => {
      const got = axesFor(...args);
      return got.wght !== want.wght || got.wdth !== want.wdth;
    })
    .map(([args, want]) => `axesFor(${args}) should be ${JSON.stringify(want)}`);
});

const jpegSize = (buf) => {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    const length = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  return null;
};

check("photoFile", () => {
  const path = join(root, "assets/photo.jpg");
  if (!existsSync(path)) return ["assets/photo.jpg does not exist"];
  const buf = readFileSync(path);
  const problems = [];
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return ["assets/photo.jpg is not a JPEG"];
  if (buf.includes(Buffer.from("Exif\0\0"))) problems.push("photo still carries EXIF metadata");
  const size = jpegSize(buf);
  if (!size || size.width !== size.height) problems.push(`photo must be square, got ${size && `${size.width}x${size.height}`}`);
  else if (size.width < 480 || size.width > 800) problems.push(`photo is ${size.width}px, expected 480 to 800`);
  if (buf.length > 150 * 1024) problems.push(`photo is ${Math.round(buf.length / 1024)} KB, expected 150 KB or less`);
  return problems;
});

check("siteAndCvUsePhoto", () => {
  const problems = [];
  const img = /<img\b[^>]*src="assets\/photo\.jpg"[^>]*>/.exec(read("index.html"));
  if (!img) problems.push("index.html has no <img> for assets/photo.jpg");
  else for (const attr of ["alt", "width", "height"]) if (!new RegExp(`\\b${attr}="[^"]+"`).test(img[0])) problems.push(`photo <img> lacks ${attr}`);
  const uses = (read("cv/cv.html").match(/src="\.\.\/assets\/photo\.jpg"/g) || []).length;
  if (uses !== 2) problems.push(`cv/cv.html uses the photo ${uses} times, expected 2 (PT and EN sheets)`);
  return problems;
});

check("aiMentionsAreLimited", async () => {
  const { en, pt } = await loadI18n();
  const problems = [];
  const count = (dict, pattern) => Object.values(dict).filter((v) => pattern.test(v)).length;
  const enCount = count(en, /\bAI\b/);
  const ptCount = count(pt, /\bIA\b/);
  if (enCount > 1) problems.push(`site copy mentions AI in ${enCount} places (EN), expected at most 1`);
  if (ptCount > 1) problems.push(`site copy mentions IA in ${ptCount} places (PT), expected at most 1`);
  if (/\b(AI|IA)\b/.test(read("cv/cv.html"))) problems.push("cv/cv.html mentions AI/IA, expected none");
  return problems;
});

check("photoLivesInHero", () => {
  const html = read("index.html");
  const section = (name) => new RegExp(`<section class="${name}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? "";
  const problems = [];
  if (!section("hero").includes("assets/photo.jpg")) problems.push("the photo should be inside the hero section");
  if (section("path").includes("assets/photo.jpg")) problems.push("the photo should no longer be inside the path section");
  return problems;
});

check("flowKeyboard", async () => {
  const { nextIndex } = await import(pathToFileURL(join(root, "scripts/flow.js")).href);
  const cases = [
    [[0, "ArrowRight", 4], 1],
    [[3, "ArrowRight", 4], 0],
    [[0, "ArrowLeft", 4], 3],
    [[2, "ArrowDown", 4], 3],
    [[2, "ArrowUp", 4], 1],
    [[2, "Home", 4], 0],
    [[1, "End", 4], 3],
    [[1, "Enter", 4], null],
    [[1, "a", 4], null],
  ];
  return cases
    .filter(([args, want]) => nextIndex(...args) !== want)
    .map(([args, want]) => `nextIndex(${JSON.stringify(args)}) should be ${want}`);
});

check("flowMarkup", () => {
  const html = read("index.html");
  const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((m) => m[0]);
  const panels = [...html.matchAll(/<div[^>]*role="tabpanel"[^>]*>/g)].map((m) => m[0]);
  const problems = [];
  if (tabs.length !== 4) problems.push(`expected 4 tabs, found ${tabs.length}`);
  if (panels.length !== 4) problems.push(`expected 4 tab panels, found ${panels.length}`);
  tabs.forEach((tab, i) => {
    const id = /\bid="([^"]+)"/.exec(tab)?.[1];
    const controls = /aria-controls="([^"]+)"/.exec(tab)?.[1];
    const panel = panels.find((p) => /\bid="([^"]+)"/.exec(p)?.[1] === controls);
    if (!panel) problems.push(`tab ${i + 1} controls a panel that does not exist`);
    else if (!panel.includes(`aria-labelledby="${id}"`)) problems.push(`panel ${controls} is not labelled by its tab`);
    if (/aria-selected="true"/.test(tab) !== (i === 0)) problems.push(`only the first tab should start selected (tab ${i + 1})`);
  });
  if (!/role="tablist"[^>]*aria-label=/.test(html) && !/aria-label=[^>]*role="tablist"/.test(html)) problems.push("tablist has no accessible name");
  return problems;
});

const cssRule = (css, selector) => {
  const start = css.indexOf(`\n${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
};

check("heroKeepsPinchZoom", () => {
  const rule = cssRule(read("styles/main.css"), ".hero");
  return /touch-action:\s*pan-y pinch-zoom/.test(rule) ? [] : [".hero must allow pinch-zoom (touch-action: pan-y pinch-zoom)"];
});

check("heroRestLookMatchesScript", async () => {
  const { axesFor } = await import(pathToFileURL(join(root, "scripts/hero.js")).href);
  const rest = axesFor(1000, 1);
  const rule = cssRule(read("styles/main.css"), ".hero__name");
  const found = /font-variation-settings:\s*"wght"\s*(\d+),\s*"wdth"\s*([\d.]+)/.exec(rule);
  if (!found) return [".hero__name has no font-variation-settings, so it looks different before the script runs"];
  return Number(found[1]) === rest.wght && Number(found[2]) === rest.wdth
    ? []
    : [`.hero__name rest look ${found[1]}/${found[2]} differs from hero.js ${rest.wght}/${rest.wdth}`];
});

check("cvPdfContent", () => {
  const problems = [];
  for (const lang of ["PT", "EN"]) {
    const file = join(root, `assets/cv/CV_HugoCosta_${lang}.pdf`);
    if (!existsSync(file)) {
      problems.push(`CV_HugoCosta_${lang}.pdf does not exist`);
      continue;
    }
    const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [file], { encoding: "utf8" }))?.[1]);
    if (pages !== 1) problems.push(`${lang} CV has ${pages} pages, expected 1`);
    const text = execFileSync("pdftotext", [file, "-"], { encoding: "utf8" }).toLowerCase();
    if (!text.includes("hugo costa")) problems.push(`${lang} CV text does not contain the name`);
    if (!text.includes("hfgcosta@protonmail.com")) problems.push(`${lang} CV text does not contain the email`);
    for (const word of banned) if (text.includes(word)) problems.push(`${lang} CV contains "${word}"`);
    for (const term of privateTerms) if (text.includes(term)) problems.push(`${lang} CV contains a private term`);
  }
  return problems;
});

check("oldFilesRemoved", () =>
  ["style.css", "mediaqueries.css", "script.js", "assets/CV_HugoCosta.pdf"]
    .filter(exists)
    .map((p) => `still present: ${p}`));

let failed = 0;
for (const { name, fn } of checks) {
  let problems;
  try {
    problems = await fn();
  } catch (e) {
    problems = [`threw: ${e.message}`];
  }
  if (problems.length) {
    failed++;
    console.log(`FAIL ${name}`);
    for (const p of problems) console.log(`  - ${p}`);
  } else {
    console.log(`ok   ${name}`);
  }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
