"use client";

import { useEffect } from "react";

interface ShortcutDef {
  keys: string;
  action: string;
}

const SHORTCUTS: ShortcutDef[] = [
  { keys: "Cmd/Ctrl + K", action: "Open Command Palette" },
  { keys: "Cmd/Ctrl + P", action: "Quick Open File" },
  { keys: "Cmd/Ctrl + S", action: "Save File" },
  { keys: "Cmd/Ctrl + W", action: "Close Tab" },
  { keys: "Cmd/Ctrl + Shift + T", action: "Reopen Closed Tab" },
  { keys: "Cmd/Ctrl + Shift + F", action: "Search in Files" },
  { keys: "Cmd/Ctrl + F", action: "Find in File (Monaco)" },
  { keys: "Cmd/Ctrl + /", action: "Show Keyboard Shortcuts" },
  { keys: "Cmd/Ctrl + +", action: "Increase Font Size" },
  { keys: "Cmd/Ctrl + -", action: "Decrease Font Size" },
  { keys: "Cmd/Ctrl + 0", action: "Reset Font Size" },
  { keys: "Escape", action: "Close Dialog / Menu" },
  { keys: "Right-click", action: "Context Menu" },
  { keys: "Middle-click (tab)", action: "Close Tab" },
];

interface ShortcutsHelpProps {
  onClose: () => void;
  theme: "dark" | "light";
}

export function ShortcutsHelp({ onClose, theme }: ShortcutsHelpProps) {
  const isDark = theme === "dark";
  const bg = isDark ? "#252526" : "#ffffff";
  const border = isDark ? "#3c3c3c" : "#cccccc";
  const text = isDark ? "#cccccc" : "#333333";
  const mutedText = isDark ? "#9ca3af" : "#666666";
  const keyBg = isDark ? "#3c3c3c" : "#ececec";

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: bg,
          border: `1px solid ${border}`,
          borderRadius: 6,
          boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
          padding: 24,
          width: "min(560px, 90vw)",
          maxHeight: "80vh",
          overflowY: "auto",
        }}
      >
        <h2 style={{ color: text, margin: "0 0 16px 0", fontSize: 16, fontWeight: 600 }}>
          Keyboard Shortcuts
        </h2>
        <table style={{ width: "100%", borderCollapse: "collapse", color: text, fontSize: 13 }}>
          <tbody>
            {SHORTCUTS.map((s, i) => (
              <tr key={i} style={{ borderBottom: i < SHORTCUTS.length - 1 ? `1px solid ${border}` : "none" }}>
                <td style={{ padding: "8px 0", width: "50%" }}>
                  <kbd
                    style={{
                      background: keyBg,
                      color: text,
                      padding: "2px 6px",
                      borderRadius: 3,
                      fontFamily: "ui-monospace, monospace",
                      fontSize: 11,
                    }}
                  >
                    {s.keys}
                  </kbd>
                </td>
                <td style={{ padding: "8px 0", color: mutedText }}>{s.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ marginTop: 16, textAlign: "right" }}>
          <button
            onClick={onClose}
            style={{
              background: "#007acc",
              color: "#fff",
              border: "none",
              padding: "6px 14px",
              borderRadius: 4,
              cursor: "pointer",
              fontSize: 13,
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
