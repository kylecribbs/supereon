"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Plus,
  Trash2,
  Edit3,
  Save,
  X,
  BookOpen,
  Loader2,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface MemoryEntry {
  id: string;
  workspace_id: string;
  key: string;
  value: string;
  category: string;
  source: string; // "user" | "ai" | "system" | "import"
  confidence: number;
  is_active: boolean;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface MemoryBankPageProps {
  params: Promise<{ id: string }>;
}

const CATEGORIES = [
  { value: "all", label: "All" },
  { value: "architecture", label: "Architecture" },
  { value: "decisions", label: "Decisions" },
  { value: "instructions", label: "Instructions" },
  { value: "constraints", label: "Constraints" },
  { value: "preferences", label: "Preferences" },
  { value: "general", label: "General" },
];

const SOURCE_STYLES: Record<string, string> = {
  user: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  ai: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  system: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  import: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};

export default function MemoryBankPage({ params }: MemoryBankPageProps) {
  const [workspaceId, setWorkspaceId] = useState<string>("");
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [formKey, setFormKey] = useState("");
  const [formValue, setFormValue] = useState("");
  const [formCategory, setFormCategory] = useState("general");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    params.then((p) => setWorkspaceId(p.id));
  }, [params]);

  const fetchEntries = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const queryParams = new URLSearchParams();
      if (activeCategory !== "all") queryParams.set("category", activeCategory);
      const res = await fetch(
        `/api/workspaces/${workspaceId}/memory-entries?${queryParams.toString()}`,
      );
      if (!res.ok) return;
      const json = await res.json();
      setEntries(json.data ?? []);
    } catch (err) {
      console.error("Failed to load memory entries:", err);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, activeCategory]);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  const handleCreate = async () => {
    if (!formKey.trim() || !formValue.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/workspaces/${workspaceId}/memory-entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: formKey,
          value: formValue,
          category: formCategory,
        }),
      });
      if (!res.ok) throw new Error("Failed to create entry");
      setShowNewForm(false);
      setFormKey("");
      setFormValue("");
      setFormCategory("general");
      await fetchEntries();
    } catch (err) {
      console.error("Failed to create entry:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (entryId: string) => {
    setSaving(true);
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/memory-entries/${entryId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: formKey,
            value: formValue,
            category: formCategory,
          }),
        },
      );
      if (!res.ok) throw new Error("Failed to update entry");
      setEditing(null);
      await fetchEntries();
    } catch (err) {
      console.error("Failed to update entry:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entryKey: string) => {
    if (!confirm("Delete this entry?")) return;
    try {
      const res = await fetch(
        `/api/workspaces/${workspaceId}/memory-entries?key=${encodeURIComponent(entryKey)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to delete entry");
      await fetchEntries();
    } catch (err) {
      console.error("Failed to delete entry:", err);
    }
  };

  const filteredEntries = entries.filter(
    (e) =>
      e.key.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.value.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Memory Bank</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Persistent knowledge store for architectural decisions, instructions, and context.
          </p>
        </div>
        <button
          onClick={() => {
            setShowNewForm(true);
            setFormKey("");
            setFormValue("");
            setFormCategory("general");
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          New Entry
        </button>
      </div>

      {/* New Entry Form */}
      {showNewForm && (
        <div className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">New Entry</h3>
            <button onClick={() => setShowNewForm(false)} className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            value={formKey}
            onChange={(e) => setFormKey(e.target.value)}
            placeholder="Key"
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
          />
          <select
            value={formCategory}
            onChange={(e) => setFormCategory(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
          >
            {CATEGORIES.filter((c) => c.value !== "all").map((cat) => (
              <option key={cat.value} value={cat.value}>{cat.label}</option>
            ))}
          </select>
          <textarea
            value={formValue}
            onChange={(e) => setFormValue(e.target.value)}
            placeholder="Value (markdown supported)..."
            rows={6}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring resize-y"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setShowNewForm(false)}
              className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={saving || !formKey.trim() || !formValue.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.value}
              onClick={() => setActiveCategory(cat.value)}
              className={cn(
                "whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors",
                activeCategory === cat.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-muted-foreground hover:bg-accent",
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search entries..."
            className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-1.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring sm:w-64"
          />
        </div>
      </div>

      {/* Entries List */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card py-12 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground/40" />
          <h3 className="mt-3 text-sm font-medium text-foreground">No entries found</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {searchQuery || activeCategory !== "all"
              ? "Try adjusting your search or filter."
              : "Create your first memory entry to provide context to the AI."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => (
            <div
              key={entry.id}
              className="rounded-lg border border-border bg-card p-4"
            >
              {editing === entry.id ? (
                <div className="space-y-3">
                  <input
                    defaultValue={entry.key}
                    onChange={(e) => setFormKey(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                  />
                  <select
                    defaultValue={entry.category}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                  >
                    {CATEGORIES.filter((c) => c.value !== "all").map((cat) => (
                      <option key={cat.value} value={cat.value}>{cat.label}</option>
                    ))}
                  </select>
                  <textarea
                    defaultValue={entry.value}
                    onChange={(e) => setFormValue(e.target.value)}
                    rows={6}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring resize-y"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setEditing(null)}
                      className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleUpdate(entry.id)}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-foreground truncate">{entry.key}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
                          {entry.category}
                        </span>
                        <span
                          className={cn(
                            "inline-block rounded-full px-2 py-0.5 text-xs font-medium capitalize",
                            SOURCE_STYLES[entry.source] ?? SOURCE_STYLES.system,
                          )}
                        >
                          {entry.source}
                        </span>
                        {entry.confidence < 1.0 && (
                          <span className="inline-block rounded-full bg-orange-100 px-2 py-0.5 text-xs text-orange-700 dark:bg-orange-900/30 dark:text-orange-300">
                            {Math.round(entry.confidence * 100)}% confidence
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1 ml-2 shrink-0">
                      <button
                        onClick={() => {
                          setEditing(entry.id);
                          setFormKey(entry.key);
                          setFormValue(entry.value);
                          setFormCategory(entry.category);
                        }}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                        title="Edit entry"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(entry.key)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
                        title="Delete entry"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
                    {entry.value}
                  </pre>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
