// What /analytics.json may say.

export interface AnalyticsSettings {
  siteId: string;
  scriptUrl: string;
}

const SITE_ID = /^[A-Za-z0-9_-]+$/;
const SCRIPT_URL = /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[A-Za-z0-9._~/-]*)?\/script\.js$/;

// The settings of an answer, null when it says analytics is off, or undefined when it can't be used.
export function readSettings(answer: unknown): AnalyticsSettings | null | undefined {
  if (answer === null) {
    return null;
  }
  if (typeof answer !== "object" || Array.isArray(answer)) {
    return undefined;
  }
  const { siteId, scriptUrl, ...rest } = answer as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || typeof siteId !== "string" || typeof scriptUrl !== "string") {
    return undefined;
  }
  return SITE_ID.test(siteId) && SCRIPT_URL.test(scriptUrl) ? { siteId, scriptUrl } : undefined;
}
