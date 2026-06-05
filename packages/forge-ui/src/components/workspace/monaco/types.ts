export interface FileEntry {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number;
  modified: string;
}

export interface OpenTab {
  path: string;
  content: string;        // last saved content
  dirtyContent: string;   // current editor content (may be unsaved)
  isDirty: boolean;
  isPinned: boolean;
}

export interface SettingsState {
  autoSave: boolean;
  showMinimap: boolean;
  wordWrap: boolean;
  showWhitespace: boolean;
  theme: "dark" | "light";
  fontSize: number;
}

export const DEFAULT_SETTINGS: SettingsState = {
  autoSave: false,
  showMinimap: true,
  wordWrap: true,
  showWhitespace: false,
  theme: "dark",
  fontSize: 14,
};

export interface CursorPosition {
  lineNumber: number;
  column: number;
}

export interface SearchResultMatch {
  file: string;
  line: number;
  text: string;
  matchStart?: number;
  matchEnd?: number;
}

export interface SearchResults {
  matches: SearchResultMatch[];
  truncated: boolean;
}

export interface FindFileResult {
  path: string;
  name: string;
  type: "file" | "directory";
}

export type ContextMenuItem =
  | { kind: "action"; label: string; shortcut?: string; onClick: () => void; danger?: boolean; disabled?: boolean; icon?: React.ReactNode }
  | { kind: "separator" };

export interface Rect {
  x: number;
  y: number;
}
