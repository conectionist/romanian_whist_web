// What Rybbit's script reports as the path: a #/ or #!/ fragment counts as the path when there is one, and the first
// mask that matches stands for it, where * is one segment and ** is anything. A test's page is given this function's
// own source, so it uses nothing from outside itself.
export function reportedPath(pathname: string, hash: string, masks: string[]): string {
  const path = hash.startsWith("#/") ? hash.substring(1) : hash.startsWith("#!/") ? hash.substring(2) : pathname;
  const special = /\*\*|\*|[.+?^${}()|[\]\\]/g;
  const inRegex = (part: string) => (part === "**" ? ".*" : part === "*" ? "[^/]+" : `\\${part}`);
  return masks.find((mask) => new RegExp(`^${mask.replace(special, inRegex)}$`).test(path)) ?? path;
}
