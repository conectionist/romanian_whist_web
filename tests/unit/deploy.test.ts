import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readSettings } from "../../src/analytics/settings";
import { PAGE_CSP } from "../../tools/smoke.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

// The files that deploy the page say the same things in several places; these hold them to each other.
describe("the Caddyfile", () => {
  const caddy = read("deploy/Caddyfile");

  it("passes the WebSocket and the server's two status pages to the server", () => {
    expect(caddy).toMatch(/@server path \/ws \/version \/health\b/);
  });

  it("leaves the caching of the server's own answers to the server", () => {
    const other = /@other not path ([^\n]+)/.exec(caddy)?.[1].split(/\s+/);
    expect(other).toEqual(expect.arrayContaining(["/ws", "/version", "/health"]));
  });
});

describe("analytics in the deployment", () => {
  const caddy = read("deploy/Caddyfile");
  const paths = (matcher: RegExp) => matcher.exec(caddy)?.[1].split(/\s+/) ?? [];

  it("lets Rybbit's origin into script-src and connect-src, and nowhere else in the policy", () => {
    const policy = /Content-Security-Policy "([^"]*)"/.exec(caddy)?.[1];
    expect(policy).toBe(PAGE_CSP.replace("script-src 'self'", "script-src 'self'{rybbit_origin}").replace("connect-src 'self'", "connect-src 'self'{rybbit_origin}"));
  });

  it("answers /analytics.json itself, and has the browser ask again at each load", () => {
    expect(caddy).toMatch(/handle \/analytics\.json \{\s+header Content-Type application\/json\s+respond "\{analytics_json\}"\s+\}/);
    expect(paths(/@server path ([^\n]+)/)).not.toContain("/analytics.json");
    expect(paths(/@page path ([^\n]+)/)).toContain("/analytics.json");
    expect(paths(/@other not path ([^\n]+)/)).toContain("/analytics.json");
  });

  it("takes the variables that the web app can use, and no others", () => {
    expect(caddy).toContain('map "{env.RYBBIT_SITE_ID} {env.RYBBIT_SCRIPT_URL}" {rybbit_origin} {analytics_json} {');
    expect(caddy).toContain('" " "" "null"');
    expect(caddy).toContain('default "" `"invalid"`');
    const rule = /"~(\^[^"]+\$)" " \$\{2\}" `([^`]+)`/.exec(caddy);
    expect(rule).not.toBeNull();
    const [, pattern, answer] = rule!;
    // What Caddy makes of the two variables, by its own rule.
    const answerFor = (siteId: string, scriptUrl: string): unknown => {
      const found = new RegExp(pattern).exec(`${siteId} ${scriptUrl}`);
      return found === null ? "invalid" : JSON.parse(answer.replace(/\$\{(\d)\}/g, (_, group: string) => found[Number(group)]));
    };
    const usable = [
      ["site-1", "https://rybbit.example.org/api/script.js"],
      ["a_B-9", "https://rybbit.example.org/script.js"],
      ["1", "https://rybbit.example.org:8443/a/b~c/script.js"],
    ];
    for (const [siteId, scriptUrl] of usable) {
      expect(answerFor(siteId, scriptUrl), scriptUrl).toEqual({ siteId, scriptUrl });
      expect(readSettings(answerFor(siteId, scriptUrl)), scriptUrl).toEqual({ siteId, scriptUrl });
    }
    const unusable = [
      ["", "https://rybbit.example.org/api/script.js"],
      ["site-1", ""],
      ['"site-1"', "https://rybbit.example.org/api/script.js"],
      ["site 1", "https://rybbit.example.org/api/script.js"],
      [" site-1", "https://rybbit.example.org/api/script.js"],
      ["site-1", "http://rybbit.example.org/api/script.js"],
      ["site-1", "https://rybbit.example.org/api/"],
      ["site-1", "https://rybbit.example.org/api/script.js?v=1"],
      ["site-1", "https://rybbit.example.org/api/script.js "],
      ["site-1", 'https://rybbit.example.org/api/script.js";default-src *'],
      ["site-1", "https://rybbit.example.org;default-src/script.js"],
    ];
    for (const [siteId, scriptUrl] of unusable) {
      expect(answerFor(siteId, scriptUrl), `${siteId} ${scriptUrl}`).toBe("invalid");
    }
  });

  it("is given both variables by the compose files, empty when .env leaves them out", () => {
    for (const file of ["compose.yaml", "deploy/docker-compose.yml"]) {
      expect(read(file), file).toContain("RYBBIT_SITE_ID: ${RYBBIT_SITE_ID:-}");
      expect(read(file), file).toContain("RYBBIT_SCRIPT_URL: ${RYBBIT_SCRIPT_URL:-}");
    }
    const example = read("deploy/.env.example");
    expect(example).toMatch(/^#RYBBIT_SITE_ID=$/m);
    expect(example).toMatch(/^#RYBBIT_SCRIPT_URL=$/m);
  });
});

describe("the commit the page names", () => {
  it("is a build argument of the image, given to the build that makes the page", () => {
    const docker = read("Dockerfile");
    expect(docker).toMatch(/^ARG WHIST_WEB_COMMIT=""$/m);
    expect(docker).toMatch(/WHIST_WEB_COMMIT="\$WHIST_WEB_COMMIT" nice -n 19 npm run build/);
    // After the files are copied, so that a new commit does not make the dependencies install again.
    expect(docker.indexOf("ARG WHIST_WEB_COMMIT")).toBeGreaterThan(docker.indexOf("COPY . ."));
  });

  it("is passed on by the compose file, and by both builds of the image in CI", () => {
    expect(read("compose.yaml")).toMatch(/WHIST_WEB_COMMIT: \$\{WHIST_WEB_COMMIT:-\}/);
    const ci = read(".github/workflows/ci.yml");
    expect(ci.match(/build-args: WHIST_WEB_COMMIT=\$\{\{ [^}]*web_commit \}\}/g)).toHaveLength(2);
    // A pull request's own run is of a merge commit that is not in the repository.
    expect(ci).toContain("github.event.pull_request.head.sha || github.sha");
  });

  it("is looked for in the page by every run of the smoke test in CI", () => {
    const ci = read(".github/workflows/ci.yml");
    const runs = ci.match(/node tools\/smoke\.mjs --url [^\n]+/g) ?? [];
    expect(runs.length).toBeGreaterThanOrEqual(6);
    for (const run of runs) {
      expect(run, run).toContain('--web-commit "$WEB_COMMIT"');
    }
  });
});

describe("the compose file that builds from the checkout", () => {
  it("gives the server a stop grace period that outlasts its drain, as the deploy files do", () => {
    const compose = read("compose.yaml");
    expect(compose).toMatch(/stop_grace_period: 16m/);
    expect(read("libs/romanian_whist_server/deploy/docker-compose.yml")).toMatch(/stop_grace_period: 16m/);
  });
});

describe("the stops in CI", () => {
  it("stop the stack and the own-proxy setup, and expect the server to leave with no failure after each", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci.match(/test "\$\(docker inspect -f '\{\{\.State\.ExitCode\}\}' whist-server-1\)" = 0/g)).toHaveLength(2);
  });
});
