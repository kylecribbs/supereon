"use client";

import { useEffect, useRef } from "react";
import type { ContextMenuItem } from "./types";

interface ContextMenuProps {
  items: ContextMenuItem[];
  x: number;
  y: number;
  onClose: () => void;
  theme: "dark" | "light";
}

export function ContextMenu({ items, x, y, onClose, theme }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [onClose]);

  // Clamp to viewport
  const maxW = typeof window !== "undefined" ? window.innerWidth : 1024;
  const maxH = typeof window !== "undefined" ? window.innerHeight : 768;
  const adjX = x + 220 > maxW ? Math.max(0, x - 220) : x;
  const adjY = y + 360 > maxH ? Math.max(0, y - 360) : y;

  const isDark = theme === "dark";
  const bg = isDark ? "#252526" : "#f3f3f3";
  const border = isDark ? "#3c3c3c" : "#cccccc";
  const hover = isDark ? "#094771" : "#0066b8";
  const danger = isDark ? "#c53939" : "#c53939";
  const text = isDark ? "#cccccc" : "#333333";
  const mutedText = isDark ? "#9ca3af" : "#666666";
  const sep = isDark ? "#3c3c3c" : "#dddddd";

  return (
    <div
      ref={ref}
      style={{
        position: "fixed",
        left: adjX,
        top: adjY,
        minWidth: 200,
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: 4,
        boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
        zIndex: 10000,
        padding: 4,
        fontSize: 13,
        color: text,
      }}
    >
      {items.map((item, i) => {
        if (item.kind === "separator") {
          return (
            <div
              key={i}
              style={{ height: 1, background: sep, margin: "4px 0" }}
            />
          );
        }
        return (
          <div
            key={i}
            onClick={() => {
              if (item.disabled) return;
              item.onClick();
              onClose();
            }}
            style={{
              display: "flex",
              alignItems: "center",
              padding: "5px 12px",
              borderRadius: 3,
              cursor: item.disabled ? "default" : "pointer",
              opacity: item.disabled ? 0.4 : 1,
              color: item.danger ? danger : text,
              userSelect: "none",
            }}
            onMouseEnter={(e) => {
              if (!item.disabled) {
                (e.currentTarget as HTMLDivElement).style.background = hover;
                (e.currentTarget as HTMLDivElement).style.color = "#ffffff";
              }
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLDivElement).style.background = "transparent";
              (e.currentTarget as HTMLDivElement).style.color = item.danger ? danger : text;
            }}
          >
            <span style={{ display: "flex", alignItems: "center", width: 18, marginRight: 6 }}>
              {item.icon}
            </span>
            <span style={{ flex: 1 }}>{item.label}</span>
            {item.shortcut && (
              <span style={{ fontSize: 11, color: mutedText, marginLeft: 12 }}>
                {item.shortcut}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
