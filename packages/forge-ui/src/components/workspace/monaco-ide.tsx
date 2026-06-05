"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Loader2,
  AlertCircle,
  File,
  Folder,
  Plus,
  Save,
  Trash2,
  RefreshCw,
  ChevronUp,
  ChevronRight,
  X,
  Home,
  Pin,
  Search,
} from "lucide-react";

import type {
  FileEntry,
  OpenTab,
  SettingsState,
  CursorPosition,
} from "./monaco/types";
import { DEFAULT_SETTINGS } from "./monaco/types";
import {
  getLanguage,
  getLanguageColor,
  getLanguageDisplayName,
  basename,
  dirname,
  parentPath,
  joinPath,
  sortEntries,
  uniqueName,
} from "./monaco/helpers";
import { ContextMenu } from "./monaco/context-menu";
import type { ContextMenuItem } from "./monaco/types";
import { CommandPalette } from "./monaco/command-palette";
import type { CommandAction } from "./monaco/command-palette";
import { SettingsMenu } from "./monaco/settings-menu";
import { StatusBar } from "./monaco/status-bar";
import { ShortcutsHelp } from "./monaco/shortcuts-help";
import { SearchPanel } from "./monaco/search-panel";

// Monaco editor singleton (kept outside React state)
let editorInstance: import("monaco-editor").editor.IStandaloneCodeEditor | null = null;

interface MonacoIDEProps {
  workspaceId: string;
}

export function MonacoIDE({ workspaceId }: MonacoIDEProps) {
  // ── Core file/tab state ──
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [recentlyClosed, setRecentlyClosed] = useState<OpenTab[]>([]);

  // ── UI state ──
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [renamingEntry, setRenamingEntry] = useState<FileEntry | null>(null);
  const [renamingValue, setRenamingValue] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [highlightedPath, setHighlightedPath] = useState<string | null>(null);

  // ── Cursor / line count for status bar ──
  const [cursor, setCursor] = useState<CursorPosition>({ lineNumber: 1, column: 1 });
  const [lineCount, setLineCount] = useState(1);

  // ── Settings ──
  const [settings, setSettings] = useState<SettingsState>(DEFAULT_SETTINGS);

  // ── Overlay state ──
  const [showPalette, setShowPalette] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [fileMenu, setFileMenu] = useState<{ x: number; y: number; entry: FileEntry | null; inEmptyArea: boolean } | null>(null);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; path: string } | null>(null);

  // ── Monaco refs ──
  const editorRef = useRef<HTMLDivElement>(null);
  const monacoRef = useRef<typeof import("monaco-editor") | null>(null);
  const [monacoReady, setMonacoReady] = useState(false);
  const activeTabPathRef = useRef<string | null>(null);
  const prevActiveTabPathRef = useRef<string | null>(null);
  const tabsRef = useRef<OpenTab[]>([]);
  const settingsRef = useRef(settings);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealLineRef = useRef<number | null>(null);

  // Sync refs
  useEffect(() => { tabsRef.current = tabs; }, [tabs]);
  useEffect(() => { activeTabPathRef.current = activeTabPath; }, [activeTabPath]);
  useEffect(() => { settingsRef.current = settings; }, [settings]);

  // ──────────────────────────────────────────────────────────────
  // Toast helper
  // ──────────────────────────────────────────────────────────────
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  }, []);

  // ──────────────────────────────────────────────────────────────
  // Load Monaco
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    async function loadMonaco() {
      try {
        const mod = await import("monaco-editor");
        if (!cancelled) {
          monacoRef.current = mod;
          setMonacoReady(true);
        }
      } catch (err) {
        console.error("Failed to load Monaco:", err);
      }
    }
    loadMonaco();
    return () => { cancelled = true; };
  }, []);

  // ──────────────────────────────────────────────────────────────
  // Initialize Monaco editor (once)
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!editorRef.current || !monacoReady || editorInstance) return;
    const monaco = monacoRef.current;
    if (!monaco) return;

    editorInstance = monaco.editor.create(editorRef.current, {
      value: "",
      language: "plaintext",
      theme: settingsRef.current.theme === "light" ? "vs" : "vs-dark",
      automaticLayout: true,
      minimap: { enabled: settingsRef.current.showMinimap },
      fontSize: settingsRef.current.fontSize,
      lineNumbers: "on",
      scrollBeyondLastLine: false,
      tabSize: 2,
      wordWrap: settingsRef.current.wordWrap ? "on" : "off",
      renderWhitespace: settingsRef.current.showWhitespace ? "all" : "none",
    });

    editorInstance.onDidChangeModelContent(() => {
      const value = editorInstance?.getValue() || "";
      const lines = value.split("\n").length;
      setLineCount(lines);
      const path = activeTabPathRef.current;
      if (!path) return;
      setTabs((prev) =>
        prev.map((t) =>
          t.path === path
            ? { ...t, dirtyContent: value, isDirty: value !== t.content }
            : t
        )
      );
    });

    editorInstance.onDidChangeCursorPosition((e) => {
      setCursor({ lineNumber: e.position.lineNumber, column: e.position.column });
    });

    // If there's already an active tab, load it
    const initialTab = tabsRef.current.find((t) => t.path === activeTabPathRef.current);
    if (initialTab) {
      editorInstance.setValue(initialTab.dirtyContent);
      const model = editorInstance.getModel();
      if (model) monaco.editor.setModelLanguage(model, getLanguage(initialTab.path));
      prevActiveTabPathRef.current = initialTab.path;
    }

    return () => {
      if (editorInstance) {
        editorInstance.dispose();
        editorInstance = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monacoReady]);

  // ──────────────────────────────────────────────────────────────
  // Apply settings changes to Monaco
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!editorInstance || !monacoRef.current) return;
    const monaco = monacoRef.current;
    editorInstance.updateOptions({
      minimap: { enabled: settings.showMinimap },
      fontSize: settings.fontSize,
      wordWrap: settings.wordWrap ? "on" : "off",
      renderWhitespace: settings.showWhitespace ? "all" : "none",
    });
    monaco.editor.setTheme(settings.theme === "light" ? "vs" : "vs-dark");
  }, [settings]);

  // ──────────────────────────────────────────────────────────────
  // Handle active tab switch
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!editorInstance) return;
    const monaco = monacoRef.current;
    if (!monaco) return;

    // Save outgoing
    const outgoing = prevActiveTabPathRef.current;
    if (outgoing && outgoing !== activeTabPath) {
      const v = editorInstance.getValue();
      setTabs((prev) =>
        prev.map((t) =>
          t.path === outgoing ? { ...t, dirtyContent: v, isDirty: v !== t.content } : t
        )
      );
    }

    // Load incoming
    const incoming = tabsRef.current.find((t) => t.path === activeTabPath);
    if (incoming) {
      editorInstance.setValue(incoming.dirtyContent);
      const model = editorInstance.getModel();
      if (model) monaco.editor.setModelLanguage(model, getLanguage(incoming.path));
      setLineCount(incoming.dirtyContent.split("\n").length);
    } else {
      editorInstance.setValue("");
      const model = editorInstance.getModel();
      if (model) monaco.editor.setModelLanguage(model, "plaintext");
      setLineCount(1);
    }

    // Handle pending reveal-line request
    if (revealLineRef.current !== null && activeTabPath) {
      const ln = revealLineRef.current;
      revealLineRef.current = null;
      // Defer until editor has the content painted
      setTimeout(() => {
        editorInstance?.revealLineInCenter(ln);
        // Try to set cursor there too
        try { editorInstance?.setPosition({ lineNumber: ln, column: 1 }); } catch { /* noop */ }
      }, 50);
    }

    prevActiveTabPathRef.current = activeTabPath;
  }, [activeTabPath]);

  // ──────────────────────────────────────────────────────────────
  // Auto-save (debounced)
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!settings.autoSave) {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      return;
    }
    const activeTab = tabs.find((t) => t.path === activeTabPath);
    if (!activeTab?.isDirty) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      saveFile();
    }, 1000);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, activeTabPath, settings.autoSave]);

  // ──────────────────────────────────────────────────────────────
  // API helpers
  // ──────────────────────────────────────────────────────────────
  const fetchFiles = useCallback(async (path = "") => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/files?path=${encodeURIComponent(path)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to fetch files");
      }
      const json = await res.json();
      setFiles(sortEntries(json.files || []));
      setCurrentPath(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch files");
    } finally {
      setIsLoading(false);
    }
  }, [workspaceId]);

  const openFileHandler = useCallback(async (filePath: string) => {
    // Already open? Just activate
    const existing = tabsRef.current.find((t) => t.path === filePath);
    if (existing) {
      setActiveTabPath(filePath);
      return;
    }
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(filePath)}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to read file");
      }
      const json = await res.json();
      const newTab: OpenTab = {
        path: filePath,
        content: json.content || "",
        dirtyContent: json.content || "",
        isDirty: false,
        isPinned: false,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabPath(filePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file");
    }
  }, [workspaceId]);

  const openFileAtLine = useCallback(async (filePath: string, line: number) => {
    await openFileHandler(filePath);
    revealLineRef.current = line;
  }, [openFileHandler]);

  const saveFile = useCallback(async (explicitPath?: string) => {
    const targetPath = explicitPath || activeTabPathRef.current;
    if (!targetPath) return;
    const tab = tabsRef.current.find((t) => t.path === targetPath);
    if (!tab) return;

    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(targetPath)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "text/plain" },
          body: tab.dirtyContent,
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to save file");
      }
      setTabs((prev) =>
        prev.map((t) =>
          t.path === targetPath ? { ...t, content: t.dirtyContent, isDirty: false } : t
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save file");
    } finally {
      setIsSaving(false);
    }
  }, [workspaceId]);

  const closeTab = useCallback((filePath: string, skipHistory = false) => {
    const tab = tabsRef.current.find((t) => t.path === filePath);
    if (tab?.isDirty) {
      if (!confirm(`Close ${basename(filePath)} without saving?`)) return;
    }

    // Push to recently closed (snapshot of current state)
    if (tab && !skipHistory) {
      setRecentlyClosed((prev) => [tab!, ...prev].slice(0, 20));
    }

    let nextActive: string | null = activeTabPathRef.current;
    if (activeTabPathRef.current === filePath) {
      const idx = tabsRef.current.findIndex((t) => t.path === filePath);
      const remaining = tabsRef.current.filter((t) => t.path !== filePath);
      nextActive = remaining[idx]?.path ?? remaining[idx - 1]?.path ?? remaining[0]?.path ?? null;
    }
    setTabs((prev) => prev.filter((t) => t.path !== filePath));
    setActiveTabPath(nextActive);
  }, []);

  const reopenClosedTab = useCallback(() => {
    if (recentlyClosed.length === 0) return;
    const [first, ...rest] = recentlyClosed;
    setRecentlyClosed(rest);
    if (!first) return;
    // Avoid duplicate
    if (tabsRef.current.some((t) => t.path === first.path)) {
      setActiveTabPath(first.path);
      return;
    }
    setTabs((prev) => [...prev, first]);
    setActiveTabPath(first.path);
  }, [recentlyClosed]);

  // ──────────────────────────────────────────────────────────────
  // File operations (new file, new folder, rename, duplicate, delete)
  // ──────────────────────────────────────────────────────────────
  const createFile = useCallback(async () => {
    if (!newFileName.trim()) return;
    const fullPath = joinPath(currentPath, newFileName.trim());
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(fullPath)}`,
        { method: "PUT", headers: { "Content-Type": "text/plain" }, body: "" }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to create file");
      }
      setNewFileName("");
      setIsCreating(false);
      fetchFiles(currentPath);
      openFileHandler(fullPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file");
    }
  }, [workspaceId, newFileName, currentPath, fetchFiles, openFileHandler]);

  const createFolder = useCallback(async (folderName: string, parentDir: string) => {
    if (!folderName.trim()) return;
    const placeholder = joinPath(joinPath(parentDir, folderName.trim()), ".gitkeep");
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(placeholder)}`,
        { method: "PUT", headers: { "Content-Type": "text/plain" }, body: "" }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Failed to create folder");
      }
      fetchFiles(currentPath);
      showToast(`Created folder ${folderName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create folder");
    }
  }, [workspaceId, currentPath, fetchFiles, showToast]);

  const duplicateFile = useCallback(async (entry: FileEntry) => {
    try {
      // Read
      const readRes = await fetch(`/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(entry.path)}`);
      if (!readRes.ok) throw new Error("Failed to read source file");
      const { content } = await readRes.json();
      // Compute unique name
      const existing = new Set(files.map((f) => f.path));
      const dir = dirname(entry.path);
      const newName = uniqueName(basename(entry.path), new Set(files.map((f) => basename(f.path))));
      const newPath = dir ? `${dir}/${newName}` : newName;
      // Write
      const writeRes = await fetch(
        `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(newPath)}`,
        { method: "PUT", headers: { "Content-Type": "text/plain" }, body: content || "" }
      );
      if (!writeRes.ok) throw new Error("Failed to write duplicate");
      fetchFiles(currentPath);
      showToast(`Duplicated to ${newName}`);
      existing.size; // satisfy unused
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to duplicate");
    }
  }, [workspaceId, files, currentPath, fetchFiles, showToast]);

  const deleteEntry = useCallback(async (entry: FileEntry) => {
    if (!confirm(`Delete ${entry.path}?`)) return;
    try {
      if (entry.type === "directory") {
        // Recursive delete via find + individual DELETEs
        const findRes = await fetch(`/api/workspaces/${workspaceId}/search/find`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: entry.path, maxResults: 1000 }),
        });
        if (findRes.ok) {
          const data = await findRes.json();
          const innerFiles: { path: string }[] = (data.files || []).filter((f: { type: string }) => f.type === "file");
          // Sort deepest first so directories become empty before their parents
          innerFiles.sort((a, b) => b.path.length - a.path.length);
          for (const f of innerFiles) {
            await fetch(
              `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(f.path)}`,
              { method: "DELETE" }
            );
            // Close any tab for this file
            if (tabsRef.current.some((t) => t.path === f.path)) {
              closeTab(f.path, true);
            }
          }
        }
        // Try to delete the now-empty directory itself
        const r = await fetch(
          `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(entry.path)}`,
          { method: "DELETE" }
        );
        if (!r.ok) {
          // OK — folder may already be gone
        }
      } else {
        const res = await fetch(
          `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(entry.path)}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.error?.message ?? "Failed to delete");
        }
        if (tabsRef.current.some((t) => t.path === entry.path)) {
          closeTab(entry.path, true);
        }
      }
      fetchFiles(currentPath);
      showToast(`Deleted ${entry.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete");
    }
  }, [workspaceId, currentPath, fetchFiles, closeTab, showToast]);

  const renameEntry = useCallback(async (entry: FileEntry, newName: string) => {
    if (!newName.trim() || newName === entry.name) {
      setRenamingEntry(null);
      return;
    }
    const newPath = joinPath(dirname(entry.path), newName.trim());
    if (newPath === entry.path) {
      setRenamingEntry(null);
      return;
    }
    setRenamingEntry(null);
    try {
      if (entry.type === "file") {
        // Read content, write to new path, delete old
        const readRes = await fetch(`/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(entry.path)}`);
        if (!readRes.ok) throw new Error("Failed to read file");
        const { content } = await readRes.json();
        const writeRes = await fetch(
          `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(newPath)}`,
          { method: "PUT", headers: { "Content-Type": "text/plain" }, body: content || "" }
        );
        if (!writeRes.ok) {
          const body = await writeRes.json().catch(() => null);
          throw new Error(body?.error?.message ?? "Failed to write new path");
        }
        const delRes = await fetch(
          `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(entry.path)}`,
          { method: "DELETE" }
        );
        if (!delRes.ok) throw new Error("Failed to remove old path");
        // Update open tab
        setTabs((prev) => prev.map((t) => (t.path === entry.path ? { ...t, path: newPath } : t)));
        if (activeTabPathRef.current === entry.path) setActiveTabPath(newPath);
      } else {
        // Folder: walk files via find, move each
        const findRes = await fetch(`/api/workspaces/${workspaceId}/search/find`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: entry.path, maxResults: 1000 }),
        });
        if (!findRes.ok) throw new Error("Failed to list folder contents");
        const data = await findRes.json();
        const inner: { path: string; type: string }[] = data.files || [];
        inner.sort((a, b) => a.path.length - b.path.length); // process shallowest first
        for (const f of inner) {
          if (f.type !== "file") continue;
          const relativeChild = f.path.slice(entry.path.length);
          const destChild = newPath + relativeChild;
          const r1 = await fetch(`/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(f.path)}`);
          if (!r1.ok) continue;
          const { content } = await r1.json();
          await fetch(
            `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(destChild)}`,
            { method: "PUT", headers: { "Content-Type": "text/plain" }, body: content || "" }
          );
          await fetch(
            `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(f.path)}`,
            { method: "DELETE" }
          );
          // Update tab paths
          setTabs((prev) => prev.map((t) => (t.path === f.path ? { ...t, path: destChild } : t)));
          if (activeTabPathRef.current === f.path) setActiveTabPath(destChild);
        }
      }
      fetchFiles(currentPath);
      showToast(`Renamed to ${newName.trim()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed");
    }
  }, [workspaceId, currentPath, fetchFiles, showToast]);

  // ──────────────────────────────────────────────────────────────
  // Tab operations (close variants, pin, etc.)
  // ──────────────────────────────────────────────────────────────
  const closeOthers = useCallback((keepPath: string) => {
    const toClose = tabsRef.current.filter((t) => t.path !== keepPath && !t.isPinned);
    const dirty = toClose.filter((t) => t.isDirty);
    if (dirty.length > 0) {
      if (!confirm(`Close ${dirty.length} unsaved tab(s) without saving?`)) return;
    }
    setRecentlyClosed((prev) => [...toClose, ...prev].slice(0, 20));
    setTabs((prev) => prev.filter((t) => t.path === keepPath || t.isPinned));
    setActiveTabPath(keepPath);
  }, []);

  const closeAll = useCallback(() => {
    const dirty = tabsRef.current.filter((t) => t.isDirty);
    if (dirty.length > 0) {
      if (!confirm(`Close ${dirty.length} unsaved tab(s) without saving?`)) return;
    }
    setRecentlyClosed((prev) => [...tabsRef.current.filter((t) => !t.isPinned), ...prev].slice(0, 20));
    setTabs((prev) => prev.filter((t) => t.isPinned));
    setActiveTabPath(null);
  }, []);

  const closeSaved = useCallback(() => {
    setRecentlyClosed((prev) => [...tabsRef.current.filter((t) => !t.isDirty && !t.isPinned), ...prev].slice(0, 20));
    setTabs((prev) => prev.filter((t) => t.isDirty || t.isPinned));
    if (activeTabPathRef.current && !tabsRef.current.find((t) => t.path === activeTabPathRef.current && (t.isDirty || t.isPinned))) {
      const remaining = tabsRef.current.filter((t) => t.isDirty || t.isPinned);
      setActiveTabPath(remaining[0]?.path ?? null);
    }
  }, []);

  const closeToRight = useCallback((anchorPath: string) => {
    const idx = tabsRef.current.findIndex((t) => t.path === anchorPath);
    if (idx === -1) return;
    const toClose = tabsRef.current.slice(idx + 1);
    const dirty = toClose.filter((t) => t.isDirty);
    if (dirty.length > 0) {
      if (!confirm(`Close ${dirty.length} unsaved tab(s) to the right?`)) return;
    }
    setRecentlyClosed((prev) => [...toClose, ...prev].slice(0, 20));
    setTabs((prev) => prev.slice(0, idx + 1).concat(prev.slice(idx + 1).filter((t) => t.isPinned)));
    // If active was to the right, move it to anchor
    if (activeTabPathRef.current && tabsRef.current.findIndex((t) => t.path === activeTabPathRef.current) > idx) {
      setActiveTabPath(anchorPath);
    }
  }, []);

  const togglePin = useCallback((filePath: string) => {
    setTabs((prev) => prev.map((t) => (t.path === filePath ? { ...t, isPinned: !t.isPinned } : t)));
  }, []);

  // ──────────────────────────────────────────────────────────────
  // Reveal in explorer
  // ──────────────────────────────────────────────────────────────
  const revealInExplorer = useCallback((filePath: string) => {
    const dir = dirname(filePath);
    fetchFiles(dir).then(() => {
      setHighlightedPath(filePath);
      setTimeout(() => setHighlightedPath(null), 2000);
    });
  }, [fetchFiles]);

  // ──────────────────────────────────────────────────────────────
  // Drag-and-drop file upload
  // ──────────────────────────────────────────────────────────────
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length === 0) return;
    let okCount = 0;
    for (const f of dropped) {
      if (f.type === "" && f.size === 0) continue; // likely a directory entry
      try {
        const text = await f.text();
        const target = joinPath(currentPath, f.name);
        const res = await fetch(
          `/api/workspaces/${workspaceId}/files/content?path=${encodeURIComponent(target)}`,
          { method: "PUT", headers: { "Content-Type": "text/plain" }, body: text }
        );
        if (res.ok) okCount++;
        else {
          const body = await res.json().catch(() => null);
          setError(body?.error?.message ?? `Failed to upload ${f.name}`);
        }
      } catch (err) {
        setError(`Failed to upload ${f.name}: ${err instanceof Error ? err.message : "unknown"}`);
      }
    }
    if (okCount > 0) {
      showToast(`Uploaded ${okCount} file(s)`);
      fetchFiles(currentPath);
    }
  }, [workspaceId, currentPath, fetchFiles, showToast]);

  // ──────────────────────────────────────────────────────────────
  // Keyboard shortcuts
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;

      // Cmd+K or Cmd+P → Command palette (capture before browser print)
      if (meta && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setShowPalette(true);
        return;
      }
      if (meta && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        setShowPalette(true);
        return;
      }

      // Cmd+Shift+T → Reopen closed tab
      if (meta && e.shiftKey && (e.key === "t" || e.key === "T")) {
        e.preventDefault();
        reopenClosedTab();
        return;
      }

      // Cmd+Shift+F → Global search
      if (meta && e.shiftKey && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        setShowSearch((v) => !v);
        return;
      }

      // Cmd+/ → Shortcuts help
      if (meta && (e.key === "/" || e.key === "?")) {
        e.preventDefault();
        setShowShortcuts(true);
        return;
      }

      // Cmd+W → Close tab (must be in IDE context, not input)
      if (meta && (e.key === "w" || e.key === "W")) {
        const target = e.target as HTMLElement;
        // Don't intercept if user is typing in an input/textarea
        if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
        e.preventDefault();
        if (activeTabPathRef.current) closeTab(activeTabPathRef.current);
        return;
      }

      // Cmd+S → Save
      if (meta && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        const p = activeTabPathRef.current;
        const t = tabsRef.current.find((x) => x.path === p);
        if (t?.isDirty) saveFile();
        return;
      }

      // Cmd++ / Cmd+- / Cmd+0 → Font size
      if (meta && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        setSettings((s) => ({ ...s, fontSize: Math.min(24, s.fontSize + 1) }));
        return;
      }
      if (meta && e.key === "-") {
        e.preventDefault();
        setSettings((s) => ({ ...s, fontSize: Math.max(10, s.fontSize - 1) }));
        return;
      }
      if (meta && e.key === "0") {
        e.preventDefault();
        setSettings((s) => ({ ...s, fontSize: DEFAULT_SETTINGS.fontSize }));
        return;
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [saveFile, closeTab, reopenClosedTab]);

  // ──────────────────────────────────────────────────────────────
  // Command palette actions
  // ──────────────────────────────────────────────────────────────
  const commandActions = useMemo<CommandAction[]>(() => [
    { id: "new-file", label: "File: New File", run: () => setIsCreating(true) },
    { id: "new-folder", label: "File: New Folder", run: () => {
      const name = prompt("Folder name:");
      if (name) createFolder(name, currentPath);
    }},
    { id: "save", label: "File: Save", shortcut: "Cmd+S", run: () => saveFile() },
    { id: "close-all", label: "Tabs: Close All", run: () => closeAll() },
    { id: "close-saved", label: "Tabs: Close Saved", run: () => closeSaved() },
    { id: "reopen-closed", label: "Tabs: Reopen Closed Tab", shortcut: "Cmd+Shift+T", run: () => reopenClosedTab() },
    { id: "toggle-minimap", label: "View: Toggle Minimap", run: () => setSettings((s) => ({ ...s, showMinimap: !s.showMinimap })) },
    { id: "toggle-wrap", label: "View: Toggle Word Wrap", run: () => setSettings((s) => ({ ...s, wordWrap: !s.wordWrap })) },
    { id: "toggle-autosave", label: "View: Toggle Auto Save", run: () => setSettings((s) => ({ ...s, autoSave: !s.autoSave })) },
    { id: "toggle-whitespace", label: "View: Toggle Show Whitespace", run: () => setSettings((s) => ({ ...s, showWhitespace: !s.showWhitespace })) },
    { id: "theme-dark", label: "Preferences: Theme Dark", run: () => setSettings((s) => ({ ...s, theme: "dark" })) },
    { id: "theme-light", label: "Preferences: Theme Light", run: () => setSettings((s) => ({ ...s, theme: "light" })) },
    { id: "font-up", label: "View: Increase Font Size", shortcut: "Cmd++", run: () => setSettings((s) => ({ ...s, fontSize: Math.min(24, s.fontSize + 1) })) },
    { id: "font-down", label: "View: Decrease Font Size", shortcut: "Cmd+-", run: () => setSettings((s) => ({ ...s, fontSize: Math.max(10, s.fontSize - 1) })) },
    { id: "font-reset", label: "View: Reset Font Size", shortcut: "Cmd+0", run: () => setSettings((s) => ({ ...s, fontSize: DEFAULT_SETTINGS.fontSize })) },
    { id: "search-files", label: "Find: Search in Files", shortcut: "Cmd+Shift+F", run: () => setShowSearch(true) },
    { id: "shortcuts", label: "Help: Show Keyboard Shortcuts", shortcut: "Cmd+/", run: () => setShowShortcuts(true) },
  ], [saveFile, closeAll, closeSaved, reopenClosedTab, createFolder, currentPath]);

  // ──────────────────────────────────────────────────────────────
  // Initial load
  // ──────────────────────────────────────────────────────────────
  useEffect(() => {
    fetchFiles("");
  }, [fetchFiles]);

  // ──────────────────────────────────────────────────────────────
  // Render helpers
  // ──────────────────────────────────────────────────────────────
  const activeTab = tabs.find((t) => t.path === activeTabPath);
  const breadcrumbSegments = currentPath ? currentPath.split("/") : [];

  // Sorted tabs: pinned first, then in order
  const sortedTabs = useMemo(() => {
    return [...tabs].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return 0; // preserve original order within groups
    });
  }, [tabs]);

  // ── Theming tokens ──
  const isDark = settings.theme === "dark";
  const themeBg = isDark ? "#1e1e1e" : "#ffffff";
  const sidebarBg = isDark ? "#252526" : "#f3f3f3";
  const toolbarBg = isDark ? "#2d2d2d" : "#ececec";
  const tabBarBg = isDark ? "#2d2d2d" : "#ececec";
  const tabActiveBg = isDark ? "#1e1e1e" : "#ffffff";
  const tabInactiveBg = isDark ? "#2d2d2d" : "#ececec";
  const borderClr = isDark ? "#3c3c3c" : "#cccccc";
  const textClr = isDark ? "#cccccc" : "#333333";
  const mutedClr = isDark ? "#9ca3af" : "#666666";
  const hoverClr = isDark ? "#2a2d2e" : "#e8e8e8";
  const inputBg = isDark ? "#3c3c3c" : "#ffffff";

  // Empty state for new folder input
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  if (isLoading && files.length === 0) {
    return (
      <div style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center", background: themeBg }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <Loader2 size={28} className="animate-spin" style={{ color: mutedClr }} />
          <p style={{ fontSize: 13, color: mutedClr }}>Loading workspace...</p>
        </div>
      </div>
    );
  }

  // ── Context menu builders ──
  function buildFileMenu(entry: FileEntry | null, inEmpty: boolean): ContextMenuItem[] {
    const items: ContextMenuItem[] = [];
    if (entry && entry.type === "file") {
      items.push({ kind: "action", label: "Open", onClick: () => openFileHandler(entry.path) });
      items.push({ kind: "separator" });
    }
    items.push({ kind: "action", label: "New File", onClick: () => setIsCreating(true) });
    items.push({ kind: "action", label: "New Folder", onClick: () => setIsCreatingFolder(true) });
    if (entry) {
      items.push({ kind: "separator" });
      items.push({ kind: "action", label: "Rename...", shortcut: "F2", onClick: () => {
        setRenamingEntry(entry);
        setRenamingValue(entry.name);
      }});
      if (entry.type === "file") {
        items.push({ kind: "action", label: "Duplicate", onClick: () => duplicateFile(entry) });
      }
      items.push({ kind: "separator" });
      items.push({ kind: "action", label: "Copy Path", onClick: () => {
        navigator.clipboard.writeText(entry.path).then(() => showToast("Path copied"));
      }});
      items.push({ kind: "action", label: "Copy Relative Path", onClick: () => {
        navigator.clipboard.writeText(entry.path).then(() => showToast("Relative path copied"));
      }});
      items.push({ kind: "separator" });
      items.push({ kind: "action", label: "Delete", danger: true, shortcut: "Del", onClick: () => deleteEntry(entry) });
    }
    if (!entry && !inEmpty) {
      items.push({ kind: "action", label: "Refresh", onClick: () => fetchFiles(currentPath) });
    }
    return items;
  }

  function buildTabMenu(path: string): ContextMenuItem[] {
    const tab = tabs.find((t) => t.path === path);
    const isPinned = tab?.isPinned ?? false;
    return [
      { kind: "action", label: "Close", shortcut: "Cmd+W", onClick: () => closeTab(path), disabled: isPinned },
      { kind: "action", label: "Close Others", onClick: () => closeOthers(path) },
      { kind: "action", label: "Close All", onClick: () => closeAll() },
      { kind: "action", label: "Close Saved", onClick: () => closeSaved() },
      { kind: "action", label: "Close to the Right", onClick: () => closeToRight(path) },
      { kind: "separator" },
      { kind: "action", label: isPinned ? "Unpin Tab" : "Pin Tab", onClick: () => togglePin(path) },
      { kind: "action", label: "Copy Path", onClick: () => {
        navigator.clipboard.writeText(path).then(() => showToast("Path copied"));
      }},
      { kind: "action", label: "Reveal in Explorer", onClick: () => revealInExplorer(path) },
    ];
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: themeBg, color: textClr }}>
      {/* Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          borderBottom: `1px solid ${borderClr}`,
          background: toolbarBg,
          padding: "4px 10px",
          flexShrink: 0,
        }}
      >
        <ToolbarButton title="Refresh" theme={isDark} onClick={() => fetchFiles(currentPath)}>
          <RefreshCw size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="Up to parent folder"
          theme={isDark}
          disabled={!currentPath}
          onClick={() => {
            if (!currentPath) return;
            fetchFiles(parentPath(currentPath));
          }}
        >
          <ChevronUp size={14} />
        </ToolbarButton>
        <ToolbarButton title="New File" theme={isDark} onClick={() => setIsCreating(true)}>
          <Plus size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="New Folder"
          theme={isDark}
          onClick={() => setIsCreatingFolder(true)}
        >
          <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1 }}>+</span>
          <span style={{ fontSize: 9, marginLeft: 1, opacity: 0.6 }}>fld</span>
        </ToolbarButton>
        {activeTab && (
          <>
            <ToolbarButton
              title="Save (Cmd+S)"
              theme={isDark}
              disabled={isSaving || !activeTab.isDirty}
              onClick={() => saveFile()}
            >
              <Save size={14} />
            </ToolbarButton>
            <span style={{ fontSize: 11, color: mutedClr, marginLeft: 4 }}>
              {activeTab.path} {activeTab.isDirty && "(modified)"}
            </span>
          </>
        )}
        <div style={{ flex: 1 }} />
        <ToolbarButton
          title="Search in Files (Cmd+Shift+F)"
          theme={isDark}
          onClick={() => setShowSearch((v) => !v)}
        >
          <Search size={14} />
        </ToolbarButton>
        <ToolbarButton
          title="Command Palette (Cmd+K)"
          theme={isDark}
          onClick={() => setShowPalette(true)}
        >
          <span style={{ fontSize: 11 }}>⌘K</span>
        </ToolbarButton>
        <SettingsMenu settings={settings} onChange={setSettings} theme={settings.theme} />
        {error && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, color: "#f87171", marginLeft: 8 }}>
            <AlertCircle size={14} />
            <span style={{ fontSize: 11 }}>{error}</span>
            <button onClick={() => setError(null)} style={iconBtnStyle}>×</button>
          </div>
        )}
      </div>

      {/* Main layout */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* File Browser */}
        <div
          style={{
            width: 256,
            borderRight: `1px solid ${borderClr}`,
            background: sidebarBg,
            display: "flex",
            flexDirection: "column",
            position: "relative",
          }}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {/* Breadcrumbs */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "6px 10px",
              fontSize: 11,
              color: mutedClr,
              borderBottom: `1px solid ${borderClr}`,
              overflowX: "auto",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <button
              onClick={() => fetchFiles("")}
              style={{ background: "none", border: "none", color: mutedClr, cursor: "pointer", padding: 0, display: "flex", flexShrink: 0 }}
              title="Workspace root"
            >
              <Home size={13} />
            </button>
            {breadcrumbSegments.map((seg, i) => (
              <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
                <ChevronRight size={11} style={{ opacity: 0.5 }} />
                <button
                  onClick={() => fetchFiles(breadcrumbSegments.slice(0, i + 1).join("/"))}
                  style={{
                    background: "none",
                    border: "none",
                    color: mutedClr,
                    cursor: "pointer",
                    padding: 0,
                    fontSize: 11,
                  }}
                  onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.color = textClr)}
                  onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.color = mutedClr)}
                >
                  {seg}
                </button>
              </span>
            ))}
          </div>

          {/* Explorer heading */}
          <div
            style={{
              padding: "6px 10px",
              fontSize: 11,
              fontWeight: 600,
              color: mutedClr,
              textTransform: "uppercase",
              letterSpacing: 0.5,
              flexShrink: 0,
            }}
          >
            Explorer {currentPath ? `— ${currentPath}` : ""}
          </div>

          {/* New file input */}
          {isCreating && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 10px" }}>
              <File size={12} style={{ color: mutedClr }} />
              <input
                autoFocus
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") createFile();
                  if (e.key === "Escape") { setIsCreating(false); setNewFileName(""); }
                }}
                placeholder="filename.txt"
                style={{
                  flex: 1,
                  background: inputBg,
                  border: `1px solid ${borderClr}`,
                  color: textClr,
                  padding: "2px 6px",
                  fontSize: 12,
                  borderRadius: 3,
                  outline: "none",
                }}
              />
            </div>
          )}

          {/* New folder input */}
          {isCreatingFolder && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 10px" }}>
              <Folder size={12} style={{ color: "#519aba" }} />
              <input
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (newFolderName.trim()) {
                      createFolder(newFolderName, currentPath);
                      setNewFolderName("");
                      setIsCreatingFolder(false);
                    }
                  }
                  if (e.key === "Escape") { setIsCreatingFolder(false); setNewFolderName(""); }
                }}
                placeholder="folder-name"
                style={{
                  flex: 1,
                  background: inputBg,
                  border: `1px solid ${borderClr}`,
                  color: textClr,
                  padding: "2px 6px",
                  fontSize: 12,
                  borderRadius: 3,
                  outline: "none",
                }}
              />
            </div>
          )}

          {/* File list */}
          <div
            style={{ flex: 1, overflowY: "auto", padding: "2px 0" }}
            onContextMenu={(e) => {
              e.preventDefault();
              setFileMenu({ x: e.clientX, y: e.clientY, entry: null, inEmptyArea: true });
            }}
          >
            {files.map((entry) => (
              <FileRow
                key={entry.path}
                entry={entry}
                isRenaming={renamingEntry?.path === entry.path}
                renameValue={renamingValue}
                onRenameChange={setRenamingValue}
                onRenameCommit={() => renamingEntry && renameEntry(renamingEntry, renamingValue)}
                onRenameCancel={() => { setRenamingEntry(null); setRenamingValue(""); }}
                highlighted={highlightedPath === entry.path}
                onClick={() => {
                  if (entry.type === "directory") fetchFiles(entry.path);
                  else openFileHandler(entry.path);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setFileMenu({ x: e.clientX, y: e.clientY, entry, inEmptyArea: false });
                }}
                onDelete={() => deleteEntry(entry)}
                theme={isDark}
                textClr={textClr}
                mutedClr={mutedClr}
                hoverClr={hoverClr}
              />
            ))}
            {files.length === 0 && !isLoading && (
              <div style={{ padding: "12px 14px", fontSize: 11, color: mutedClr }}>
                {isDragging ? "Drop files to upload" : "Empty folder"}
              </div>
            )}
          </div>

          {/* Drop overlay */}
          {isDragging && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(0, 122, 204, 0.15)",
                border: "2px dashed #007acc",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                fontSize: 13,
                color: textClr,
              }}
            >
              Drop files to upload to {currentPath || "workspace root"}
            </div>
          )}
        </div>

        {/* Editor Area */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", position: "relative", background: themeBg }}>
          {/* Search panel */}
          {showSearch && (
            <SearchPanel
              workspaceId={workspaceId}
              theme={settings.theme}
              onClose={() => setShowSearch(false)}
              onOpenFileAtLine={openFileAtLine}
            />
          )}

          {/* Tab bar */}
          <div
            style={{
              display: "flex",
              height: 36,
              overflowX: "auto",
              borderBottom: `1px solid ${borderClr}`,
              background: tabBarBg,
              flexShrink: 0,
            }}
          >
            {sortedTabs.length === 0 && (
              <div style={{ display: "flex", alignItems: "center", padding: "0 12px", fontSize: 11, color: mutedClr }}>
                No file open — press ⌘K to search
              </div>
            )}
            {sortedTabs.map((tab) => {
              const isActive = tab.path === activeTabPath;
              const name = basename(tab.path);
              return (
                <div
                  key={tab.path}
                  onClick={() => setActiveTabPath(tab.path)}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      closeTab(tab.path);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTabMenu({ x: e.clientX, y: e.clientY, path: tab.path });
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "0 10px",
                    minWidth: "max-content",
                    cursor: "pointer",
                    borderTop: `2px solid ${isActive ? "#007acc" : "transparent"}`,
                    background: isActive ? tabActiveBg : tabInactiveBg,
                    color: isActive ? textClr : mutedClr,
                    fontSize: 12,
                    userSelect: "none",
                    borderRight: `1px solid ${borderClr}`,
                  }}
                  title={tab.path}
                >
                  <File size={12} style={{ color: getLanguageColor(tab.path) }} />
                  <span style={{ maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {name}
                  </span>
                  {tab.isDirty && (
                    <span style={{ width: 6, height: 6, borderRadius: 3, background: isActive ? textClr : mutedClr }} />
                  )}
                  {tab.isPinned ? (
                    <button
                      onClick={(e) => { e.stopPropagation(); togglePin(tab.path); }}
                      style={{ ...iconBtnStyle, padding: 2 }}
                      title="Unpin"
                    >
                      <Pin size={10} />
                    </button>
                  ) : (
                    <button
                      onClick={(e) => { e.stopPropagation(); closeTab(tab.path); }}
                      style={{ ...iconBtnStyle, padding: 2, opacity: 0.7 }}
                      title="Close (Cmd+W)"
                      onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.opacity = "1")}
                      onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.opacity = "0.7")}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Monaco editor */}
          <div ref={editorRef} style={{ flex: 1 }} />

          {/* Empty state overlay */}
          {!activeTabPath && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: themeBg,
                pointerEvents: "none",
              }}
            >
              <div style={{ textAlign: "center", color: mutedClr }}>
                <p style={{ fontSize: 16, margin: 0 }}>Select a file to edit</p>
                <p style={{ fontSize: 12, marginTop: 6 }}>
                  Press <kbd style={{ padding: "1px 5px", borderRadius: 3, background: toolbarBg }}>⌘K</kbd> to search,
                  or right-click to create a new file
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Status bar */}
      <StatusBar
        filePath={activeTabPath}
        cursorLine={cursor.lineNumber}
        cursorColumn={cursor.column}
        lineCount={lineCount}
        language={activeTabPath ? getLanguageDisplayName(activeTabPath) : ""}
        settings={settings}
        indentation="Spaces: 2"
      />

      {/* Toast */}
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: 30,
            right: 16,
            background: isDark ? "#252526" : "#333",
            color: "#fff",
            padding: "8px 14px",
            borderRadius: 4,
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            fontSize: 12,
            zIndex: 10001,
          }}
        >
          {toast}
        </div>
      )}

      {/* Overlays */}
      {showPalette && (
        <CommandPalette
          workspaceId={workspaceId}
          actions={commandActions}
          onClose={() => setShowPalette(false)}
          onOpenFile={(p) => openFileHandler(p)}
          theme={settings.theme}
        />
      )}
      {showShortcuts && (
        <ShortcutsHelp onClose={() => setShowShortcuts(false)} theme={settings.theme} />
      )}
      {fileMenu && (
        <ContextMenu
          items={buildFileMenu(fileMenu.entry, fileMenu.inEmptyArea)}
          x={fileMenu.x}
          y={fileMenu.y}
          onClose={() => setFileMenu(null)}
          theme={settings.theme}
        />
      )}
      {tabMenu && (
        <ContextMenu
          items={buildTabMenu(tabMenu.path)}
          x={tabMenu.x}
          y={tabMenu.y}
          onClose={() => setTabMenu(null)}
          theme={settings.theme}
        />
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Sub-components
// ────────────────────────────────────────────────────────────────────────────

const iconBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "inherit",
  padding: 2,
  cursor: "pointer",
  borderRadius: 3,
  display: "flex",
  alignItems: "center",
};

function ToolbarButton({
  children,
  onClick,
  title,
  disabled,
  theme: _theme,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
  disabled?: boolean;
  theme: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      style={{
        background: "transparent",
        border: "none",
        color: "inherit",
        padding: "4px 6px",
        borderRadius: 3,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.4 : 1,
        fontSize: 12,
        display: "flex",
        alignItems: "center",
        gap: 2,
      }}
      onMouseEnter={(e) => {
        if (!disabled) (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.08)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = "transparent";
      }}
    >
      {children}
    </button>
  );
}

function FileRow({
  entry,
  isRenaming,
  renameValue,
  onRenameChange,
  onRenameCommit,
  onRenameCancel,
  highlighted,
  onClick,
  onContextMenu,
  onDelete,
  theme: isDark,
  textClr,
  mutedClr,
  hoverClr,
}: {
  entry: FileEntry;
  isRenaming: boolean;
  renameValue: string;
  onRenameChange: (v: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
  highlighted: boolean;
  onClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDelete: () => void;
  theme: boolean;
  textClr: string;
  mutedClr: string;
  hoverClr: string;
}) {
  return (
    <div
      onClick={onClick}
      onContextMenu={onContextMenu}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 10px",
        cursor: "pointer",
        fontSize: 13,
        background: highlighted ? (isDark ? "#094771" : "#cce5ff") : "transparent",
        borderLeft: highlighted ? "2px solid #007acc" : "2px solid transparent",
        userSelect: "none",
      }}
      onMouseEnter={(e) => {
        if (!highlighted) (e.currentTarget as HTMLDivElement).style.background = hoverClr;
      }}
      onMouseLeave={(e) => {
        if (!highlighted) (e.currentTarget as HTMLDivElement).style.background = "transparent";
      }}
    >
      {entry.type === "directory" ? (
        <Folder size={13} style={{ color: "#519aba", flexShrink: 0 }} />
      ) : (
        <File size={13} style={{ color: getLanguageColor(entry.path), flexShrink: 0 }} />
      )}
      {isRenaming ? (
        <input
          autoFocus
          value={renameValue}
          onChange={(e) => onRenameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onRenameCommit();
            if (e.key === "Escape") onRenameCancel();
          }}
          onBlur={onRenameCommit}
          onClick={(e) => e.stopPropagation()}
          style={{
            flex: 1,
            background: isDark ? "#3c3c3c" : "#fff",
            border: `1px solid #007acc`,
            color: textClr,
            padding: "1px 4px",
            fontSize: 12,
            borderRadius: 2,
            outline: "none",
          }}
        />
      ) : (
        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: textClr }}>
          {entry.name}
        </span>
      )}
      {entry.type === "file" && !isRenaming && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          style={{ ...iconBtnStyle, opacity: 0 }}
          title="Delete"
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.opacity = "1")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.opacity = "0")}
        >
          <Trash2 size={11} style={{ color: "#f87171" }} />
        </button>
      )}
      {mutedClr && null}
    </div>
  );
}
