export const PAGE_CSP: string;
export interface Analytics {
  siteId: string;
  scriptUrl: string;
}
export function analyticsOf(answer: unknown): Analytics | "invalid" | null | undefined;
export function policyFor(analytics: Analytics | "invalid" | null): string;
export function cspCopies(root?: string): { file: string; csp: string | null }[];
export function checkPage(
  baseUrl: string,
  profile: string,
  options?: { serverCommit?: string; webCommit?: string; timeoutMs?: number; log?: (line: string) => void },
): Promise<number>;
export function scriptHoldsCommit(text: string, commit: string): boolean;
