// Counts visits with the Rybbit that the web app's own server names, when it names one. Nothing waits for this, and a
// failure ends in a warning: a Rybbit that is down, slow or broken costs the web app nothing.
import { isCounted, MASKS } from "./addresses";
import { readSettings, type AnalyticsSettings } from "./settings";

// Absolute, so that a table's link asks for the same file.
const SETTINGS_PATH = "/analytics.json";
const TIMEOUT_MS = 5000;

// Starts counting, if it is asked for. Resolves to the host that counts, or to null, and never rejects.
export function startAnalytics(): Promise<string | null> {
  // On an address that is not counted nothing is asked for, so there is nothing to warn of.
  if (!isCounted(window.location.pathname)) {
    return Promise.resolve(null);
  }
  return opened()
    .then(loaded)
    .then(count)
    .catch((error: unknown) => {
      console.warn("Analytics is off:", error);
      return null;
    });
}

// A browser may prepare a page ahead of a visit that never comes.
function opened(): Promise<void> {
  return new Promise((resolve) => {
    if ((document as Document & { prerendering?: boolean }).prerendering === true) {
      document.addEventListener("prerenderingchange", () => resolve(), { once: true });
    } else {
      resolve();
    }
  });
}

// A script added before load would hold load back for as long as its host hangs.
function loaded(): Promise<void> {
  return new Promise((resolve) => {
    if (document.readyState === "complete") {
      resolve();
    } else {
      window.addEventListener("load", () => resolve(), { once: true });
    }
  });
}

async function count(): Promise<string | null> {
  const settings = await askServer();
  // The address can move while the answer is on its way.
  if (settings === null || !isCounted(window.location.pathname)) {
    return null;
  }
  const { host } = new URL(settings.scriptUrl);
  addScript(settings);
  return host;
}

async function askServer(): Promise<AnalyticsSettings | null> {
  // AbortSignal.timeout is missing in browsers the web app still opens in.
  const gaveUp = new AbortController();
  const timer = window.setTimeout(() => gaveUp.abort(), TIMEOUT_MS);
  try {
    // A server that knows nothing of analytics lets a browser keep its null for an hour.
    const response = await fetch(SETTINGS_PATH, { cache: "no-cache", signal: gaveUp.signal });
    if (!response.ok) {
      throw new Error(`${SETTINGS_PATH} answered ${response.status}`);
    }
    const answer: unknown = await response.json();
    const settings = readSettings(answer);
    if (settings === undefined) {
      throw new Error(answer === "invalid" ? "RYBBIT_SITE_ID and RYBBIT_SCRIPT_URL are not usable" : `${SETTINGS_PATH} says nothing usable`);
    }
    return settings;
  } finally {
    window.clearTimeout(timer);
  }
}

function addScript({ siteId, scriptUrl }: AnalyticsSettings): void {
  const script = document.createElement("script");
  script.async = true;
  script.src = scriptUrl;
  script.dataset.siteId = siteId;
  script.dataset.maskPatterns = JSON.stringify(MASKS);
  // A recording of the session would hold the code and the table, which the mask does not reach.
  script.dataset.replaySampleRate = "0";
  script.onerror = () => console.warn(`Analytics is off: ${scriptUrl} did not load`);
  document.head.append(script);
}
