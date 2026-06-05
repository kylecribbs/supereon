"use client";

import { useEffect, useRef, useState } from "react";
import { Settings as SettingsIcon } from "lucide-react";
import type { SettingsState } from "./types";

interface SettingsMenuProps {
  settings: SettingsState;
  onChange: (next: SettingsState) => void;
  theme: "dark" | "light";
}

export function SettingsMenu({ settings, onChange, theme }: SettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const isDark = theme === "dark";
  const text = isDark ? "#cccccc" : "#333333";
  const bg = isDark ? "#252526" : "#f3f3f3";
  const border = isDark ? "#3c3c3c" : "#cccccc";
  const mutedText = isDark ? "#9ca3af" : "#666666";
  const sep = isDark ? "#3c3c3c" : "#dddddd";
  const btnBg = isDark ? "#3c3c3c" : "#dddddd";
  const btnHover = isDark ? "#4c4c4c" : "#cccccc";
  const activeBg = isDark ? "#094771" : "#0066b8";

  function toggle<K extends keyof SettingsState>(key: K) {
    onChange({ ...settings, [key]: !settings[key] });
  }

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          background: open ? btnHover : "transparent",
          border: "none",
          padding: 4,
          borderRadius: 4,
          cursor: "pointer",
          color: text,
          display: "flex",
          alignItems: "center",
        }}
        title="Settings"
      >
        <SettingsIcon size={16} />
      </button>
      {open && (
        <div
          style={{
            position: "absolute",
            right: 0,
            top: "100%",
            marginTop: 4,
            minWidth: 260,
            background: bg,
            border: `1px solid ${border}`,
            borderRadius: 4,
            boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
            zIndex: 100,
            padding: 8,
            color: text,
            fontSize: 13,
          }}
        >
          <ToggleRow
            label="Auto Save"
            checked={settings.autoSave}
            onChange={() => toggle("autoSave")}
            isDark={isDark}
            sep={sep}
            mutedText={mutedText}
          />
          <ToggleRow
            label="Show Minimap"
            checked={settings.showMinimap}
            onChange={() => toggle("showMinimap")}
            isDark={isDark}
            sep={sep}
            mutedText={mutedText}
          />
          <ToggleRow
            label="Word Wrap"
            checked={settings.wordWrap}
            onChange={() => toggle("wordWrap")}
            isDark={isDark}
            sep={sep}
            mutedText={mutedText}
          />
          <ToggleRow
            label="Show Whitespace"
            checked={settings.showWhitespace}
            onChange={() => toggle("showWhitespace")}
            isDark={isDark}
            sep={sep}
            mutedText={mutedText}
          />
          <div style={{ borderTop: `1px solid ${sep}`, margin: "8px -8px" }} />

          {/* Theme */}
          <div style={{ padding: "4px 4px 6px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>Theme</span>
            <div style={{ display: "flex", background: btnBg, borderRadius: 4 }}>
              {(["dark", "light"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => onChange({ ...settings, theme: t })}
                  style={{
                    background: settings.theme === t ? activeBg : "transparent",
                    color: settings.theme === t ? "#fff" : text,
                    border: "none",
                    padding: "4px 10px",
                    fontSize: 12,
                    cursor: "pointer",
                    borderRadius: 3,
                  }}
                >
                  {t === "dark" ? "Dark" : "Light"}
                </button>
              ))}
            </div>
          </div>

          {/* Font size */}
          <div style={{ padding: "4px 4px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>Font Size</span>
            <div style={{ display: "flex", alignItems: "center", background: btnBg, borderRadius: 4 }}>
              <button
                onClick={() => onChange({ ...settings, fontSize: Math.max(10, settings.fontSize - 1) })}
                style={stepBtnStyle}
                title="Decrease"
              >−</button>
              <span style={{ minWidth: 28, textAlign: "center", fontSize: 12 }}>{settings.fontSize}</span>
              <button
                onClick={() => onChange({ ...settings, fontSize: Math.min(24, settings.fontSize + 1) })}
                style={stepBtnStyle}
                title="Increase"
              >+</button>
              <button
                onClick={() => onChange({ ...settings, fontSize: 14 })}
                style={{ ...stepBtnStyle, fontSize: 10 }}
                title="Reset"
              >
                ↺
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const stepBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "inherit",
  padding: "2px 8px",
  fontSize: 14,
  cursor: "pointer",
};

function ToggleRow({
  label,
  checked,
  onChange,
  isDark: _isDark,
  sep,
  mutedText,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
  isDark: boolean;
  sep: string;
  mutedText: string;
}) {
  return (
    <div
      onClick={onChange}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "6px 4px",
        cursor: "pointer",
        borderRadius: 3,
        userSelect: "none",
      }}
      onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.background = "rgba(255,255,255,0.06)")}
      onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.background = "transparent")}
    >
      <span>{label}</span>
      <span
        style={{
          width: 30,
          height: 16,
          background: checked ? "#007acc" : "#666",
          borderRadius: 8,
          position: "relative",
          transition: "background 0.15s",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: checked ? 16 : 2,
            width: 12,
            height: 12,
            background: "#fff",
            borderRadius: 6,
            transition: "left 0.15s",
          }}
        />
      </span>
      {mutedText && sep && null /* satisfy lints; props are used */}
    </div>
  );
}
