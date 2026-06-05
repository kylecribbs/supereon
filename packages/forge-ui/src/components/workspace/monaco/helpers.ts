import type { FileEntry } from "./types";

export function getLanguage(filePath: string): string {
  const base = filePath.split("/").pop() || filePath;
  const ext = base.split(".").pop()?.toLowerCase() || "";

  // Special-case filename-based matches first
  const lower = base.toLowerCase();
  if (lower === "dockerfile" || lower.startsWith("dockerfile.")) return "dockerfile";
  if (lower === ".gitignore" || lower.endsWith(".gitignore")) return "ignore";
  if (lower === "makefile" || lower.startsWith("makefile.")) return "makefile";

  const langMap: Record<string, string> = {
    js: "javascript",
    jsx: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    ts: "typescript",
    tsx: "typescript",
    mts: "typescript",
    cts: "typescript",
    py: "python",
    rb: "ruby",
    java: "java",
    kt: "kotlin",
    go: "go",
    rs: "rust",
    php: "php",
    swift: "swift",
    cs: "csharp",
    c: "c",
    h: "c",
    cpp: "cpp",
    cc: "cpp",
    hpp: "cpp",
    hxx: "cpp",
    scala: "scala",
    lua: "lua",
    sh: "shell",
    bash: "shell",
    zsh: "shell",
    fish: "shell",
    html: "html",
    htm: "html",
    xml: "xml",
    svg: "xml",
    css: "css",
    scss: "scss",
    sass: "sass",
    less: "less",
    json: "json",
    yaml: "yaml",
    yml: "yaml",
    toml: "ini",
    ini: "ini",
    md: "markdown",
    mdx: "markdown",
    sql: "sql",
    graphql: "graphql",
    gql: "graphql",
    dockerfile: "dockerfile",
  };
  return langMap[ext] || "plaintext";
}

export function getLanguageColor(filePath: string): string {
  const lang = getLanguage(filePath);
  const colorMap: Record<string, string> = {
    javascript: "#f7df1e",
    typescript: "#3178c6",
    python: "#3776ab",
    html: "#e34c26",
    css: "#264de4",
    scss: "#cc6699",
    sass: "#cc6699",
    less: "#1d365d",
    json: "#d4d4d4",
    markdown: "#ffffff",
    yaml: "#cb171e",
    java: "#b07219",
    kotlin: "#a97bff",
    go: "#00add8",
    rust: "#dea584",
    ruby: "#cc342d",
    php: "#4F5D95",
    shell: "#89e051",
    sql: "#e38c00",
    xml: "#0060ac",
    dockerfile: "#2496ed",
    ignore: "#9ca3af",
    csharp: "#178600",
    c: "#555555",
    cpp: "#f34b7d",
    scala: "#c22d40",
    lua: "#000080",
    swift: "#ffac45",
    ini: "#9ca3af",
    graphql: "#e10098",
    makefile: "#427819",
    plaintext: "#9ca3af",
  };
  return colorMap[lang] || "#9ca3af";
}

export function getLanguageDisplayName(filePath: string): string {
  const lang = getLanguage(filePath);
  const displayNames: Record<string, string> = {
    javascript: "JavaScript",
    typescript: "TypeScript",
    python: "Python",
    html: "HTML",
    css: "CSS",
    scss: "SCSS",
    sass: "Sass",
    less: "Less",
    json: "JSON",
    markdown: "Markdown",
    yaml: "YAML",
    java: "Java",
    kotlin: "Kotlin",
    go: "Go",
    rust: "Rust",
    ruby: "Ruby",
    php: "PHP",
    shell: "Shell",
    sql: "SQL",
    xml: "XML",
    dockerfile: "Dockerfile",
    ignore: "Ignore",
    csharp: "C#",
    c: "C",
    cpp: "C++",
    scala: "Scala",
    lua: "Lua",
    swift: "Swift",
    ini: "INI",
    graphql: "GraphQL",
    makefile: "Makefile",
    plaintext: "Plain Text",
  };
  return displayNames[lang] || lang;
}

export function basename(filePath: string): string {
  return filePath.split("/").pop() || filePath;
}

export function dirname(filePath: string): string {
  const parts = filePath.split("/");
  parts.pop();
  return parts.join("/");
}

export function parentPath(p: string): string {
  return p.split("/").slice(0, -1).join("/");
}

export function joinPath(parent: string, child: string): string {
  if (!parent) return child;
  if (!child) return parent;
  return `${parent}/${child}`;
}

export function sortEntries(entries: FileEntry[]): FileEntry[] {
  return [...entries].sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Subsequence fuzzy match. Returns null if no match.
 * Score: higher is better. Shorter matches and prefix matches score higher.
 */
export function fuzzyMatch(query: string, text: string): { score: number; indices: number[] } | null {
  if (!query) return { score: 0, indices: [] };
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const indices: number[] = [];
  let ti = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    let found = -1;
    while (ti < t.length) {
      if (t[ti] === c) {
        found = ti;
        ti++;
        break;
      }
      ti++;
    }
    if (found === -1) return null;
    indices.push(found);
  }
  // Score: prefer short text, consecutive matches, prefix matches, basename matches
  let score = 100 - t.length;
  // bonus for consecutive matches
  let consecutive = 0;
  for (let i = 1; i < indices.length; i++) {
    const prev = indices[i - 1];
    const curr = indices[i];
    if (prev !== undefined && curr !== undefined && curr === prev + 1) consecutive += 10;
  }
  score += consecutive;
  // bonus for matching at the start
  if (indices[0] === 0) score += 30;
  // bonus for matching basename (after last /)
  const slashIdx = t.lastIndexOf("/");
  const firstIdx = indices[0];
  if (slashIdx >= 0 && firstIdx !== undefined && firstIdx > slashIdx) score += 20;
  return { score, indices };
}

export function uniqueName(baseName: string, existing: Set<string>): string {
  if (!existing.has(baseName)) return baseName;
  const dotIdx = baseName.lastIndexOf(".");
  const stem = dotIdx > 0 ? baseName.slice(0, dotIdx) : baseName;
  const ext = dotIdx > 0 ? baseName.slice(dotIdx) : "";
  for (let i = 2; i < 1000; i++) {
    const candidate = `${stem}_copy${i > 2 ? i : ""}${ext}`;
    // First try plain _copy, then _copy2, _copy3, etc.
    const actual = i === 2 ? `${stem}_copy${ext}` : candidate;
    if (!existing.has(actual)) return actual;
  }
  return `${stem}_copy_${Date.now()}${ext}`;
}
