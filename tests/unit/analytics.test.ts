import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readSettings } from "../../src/analytics/settings";
import { PAGE_CSP, analyticsOf, policyFor } from "../../tools/smoke.mjs";

const SITE = "site-1";
const URL_OK = "https://rybbit.example.org/api/script.js";
const settings = { siteId: SITE, scriptUrl: URL_OK };

const USABLE: unknown[] = [
  settings,
  { siteId: "a_B-9", scriptUrl: "https://rybbit.example.org/script.js" },
  { siteId: SITE, scriptUrl: "https://rybbit.example.org:8443/a/b~c/script.js" },
];

const UNUSABLE: unknown[] = [
  "invalid",
  "off",
  "null",
  0,
  true,
  [],
  [settings],
  {},
  { siteId: SITE },
  { scriptUrl: URL_OK },
  { siteId: 1, scriptUrl: URL_OK },
  { siteId: SITE, scriptUrl: null },
  { ...settings, extra: true },
  { siteId: "", scriptUrl: URL_OK },
  { siteId: `"${SITE}"`, scriptUrl: URL_OK },
  { siteId: ` ${SITE}`, scriptUrl: URL_OK },
  { siteId: `${SITE} `, scriptUrl: URL_OK },
  { siteId: "a/b", scriptUrl: URL_OK },
  { siteId: SITE, scriptUrl: "http://rybbit.example.org/api/script.js" },
  { siteId: SITE, scriptUrl: "https://rybbit.example.org/api/" },
  { siteId: SITE, scriptUrl: "https://rybbit.example.org/api/script.js?v=1" },
  { siteId: SITE, scriptUrl: ` ${URL_OK}` },
  { siteId: SITE, scriptUrl: `"${URL_OK}"` },
  { siteId: SITE, scriptUrl: "https://user@rybbit.example.org/api/script.js" },
  { siteId: SITE, scriptUrl: "//rybbit.example.org/api/script.js" },
  { siteId: SITE, scriptUrl: "https://rybbit.example.org/script.js/more" },
];

describe("what /analytics.json may say", () => {
  it("names the Rybbit to count with", () => {
    for (const answer of USABLE) {
      expect(readSettings(answer), JSON.stringify(answer)).toEqual(answer);
    }
  });

  it("says off with null", () => {
    expect(readSettings(null)).toBeNull();
    // The file the build serves where nothing else answers.
    expect(readSettings(JSON.parse(readFileSync(new URL("../../public/analytics.json", import.meta.url), "utf8")))).toBeNull();
  });

  it("is not used in any other shape", () => {
    for (const answer of UNUSABLE) {
      expect(readSettings(answer), JSON.stringify(answer)).toBeUndefined();
    }
  });

  it("is read the same way by the smoke test", () => {
    for (const answer of [null, ...USABLE]) {
      expect(analyticsOf(answer), JSON.stringify(answer)).toEqual(readSettings(answer));
    }
    // "invalid" is the one answer the smoke test names: the server's word that a setting is wrong.
    for (const answer of UNUSABLE.filter((each) => each !== "invalid")) {
      expect(analyticsOf(answer), JSON.stringify(answer)).toBeUndefined();
    }
    expect(analyticsOf("invalid")).toBe("invalid");
  });
});

describe("the policy that goes with the answer", () => {
  it("is the web app's own while visits are not counted", () => {
    expect(policyFor(null)).toBe(PAGE_CSP);
    expect(policyFor("invalid")).toBe(PAGE_CSP);
  });

  it("allows Rybbit's origin its script and its answers, and nothing else", () => {
    const policy = policyFor({ siteId: SITE, scriptUrl: "https://rybbit.example.org:8443/api/script.js" });
    expect(policy).toContain("script-src 'self' https://rybbit.example.org:8443;");
    expect(policy).toContain("connect-src 'self' https://rybbit.example.org:8443;");
    expect(policy.replaceAll(" https://rybbit.example.org:8443", "")).toBe(PAGE_CSP);
  });
});
