"use client";

import type { SettingsState } from "./types";

interface StatusBarProps {
  filePath: string | null;
  cursorLine: number;
  cursorColumn: number;
  lineCount: number;
  language: string;
  settings: SettingsState;
  indentation: string;
}

export function StatusBar({
  filePath,
  cursorLine,
  cursorColumn,
  lineCount,
  language,
  settings,
  indentation,
}: StatusBarProps) {
  const bg = settings.theme === "dark" ? "#007acc" : "#0066b8";
  const text = "#ffffff";

  return (
    <div
      style={{
        background: bg,
        color: text,
        height: 22,
        fontSize: 11,
        display: "flex",
        alignItems: "center",
        padding: "0 10px",
        gap: 12,
        userSelect: "none",
        flexShrink: 0,
      }}
    >
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
        {filePath || "No file"}
      </span>
      {filePath && (
        <>
          <span>
            Ln {cursorLine}, Col {cursorColumn}
          </span>
          <span>{lineCount} lines</span>
          <span>{indentation}</span>
          <span>UTF-8</span>
          <span>LF</span>
          <span>{language}</span>
        </>
      )}
      {settings.autoSave && <span style={{ opacity: 0.9 }}>Auto Save</span>}
    </div>
  );
}
