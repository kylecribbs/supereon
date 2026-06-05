"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Edit3, Trash2, Brain, Database, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

// ── Types ──

interface AIProvider {
  id: string;
  name: string;
  provider_type: string;
  api_url: string;
  api_key_encrypted: string | null;
  is_active: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface DBProvider {
  id: string;
  name: string;
  provider_type: string;
  host: string;
  port: number;
  database: string;
  username: string;
  password_encrypted: string | null;
  is_active: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

interface AgentMapping {
  agent_name: string;
  ai_provider_id: string | null;
  model_id: string;
  system_prompt: string | null;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// ── Inline Feedback Component ──

function FeedbackMessage({
  type,
  message,
  onDismiss,
}: {
  type: "success" | "error";
  message: string;
  onDismiss: () => void;
}) {
  if (!message) return null;
  return (
    <div
      className={cn(
        "fixed right-6 top-20 z-50 flex items-center gap-3 rounded-lg border px-4 py-3 shadow-lg",
        type === "success"
          ? "border-green-500/30 bg-green-500/10 text-green-600"
          : "border-red-500/30 bg-red-500/10 text-red-600",
      )}
    >
      <span className="text-sm font-medium">{message}</span>
      <button onClick={onDismiss} className="ml-2 text-current opacity-60 hover:opacity-100">
        &times;
      </button>
    </div>
  );
}

// ── Confirm Delete Dialog ──

function ConfirmDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title: string;
  description: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── AI Provider Form ──

interface AIProviderFormData {
  name: string;
  provider_type: string;
  api_url: string;
  api_key: string;
}

const defaultAIForm: AIProviderFormData = {
  name: "",
  provider_type: "openai",
  api_url: "",
  api_key: "",
};

const providerTypes = [
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
  { value: "google", label: "Google AI" },
  { value: "azure-openai", label: "Azure OpenAI" },
  { value: "ollama", label: "Ollama" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "custom", label: "Custom" },
];

function AIProviderFormDialog({
  open,
  onOpenChange,
  onSubmit,
  initialData,
  isEditing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: AIProviderFormData) => void;
  initialData?: AIProviderFormData | null;
  isEditing: boolean;
}) {
  const [form, setForm] = React.useState<AIProviderFormData>(
    initialData ?? defaultAIForm,
  );

  React.useEffect(() => {
    setForm(initialData ?? defaultAIForm);
  }, [initialData, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(form);
    onOpenChange(false);
  };

  const isValid = form.name.trim() && form.api_url.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit AI Provider" : "Add AI Provider"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the AI provider configuration."
              : "Configure a new AI provider for agents to use."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Name</label>
            <Input
              placeholder="My OpenAI Provider"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Provider Type</label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={form.provider_type}
              onChange={(e) =>
                setForm({ ...form, provider_type: e.target.value })
              }
            >
              {providerTypes.map((pt) => (
                <option key={pt.value} value={pt.value}>
                  {pt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">API URL</label>
            <Input
              placeholder="https://api.openai.com/v1"
              value={form.api_url}
              onChange={(e) => setForm({ ...form, api_url: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">API Key</label>
            <Input
              type="password"
              placeholder={isEditing ? "Leave blank to keep existing" : "sk-..."}
              value={form.api_key}
              onChange={(e) => setForm({ ...form, api_key: e.target.value })}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid}>
              {isEditing ? "Save Changes" : "Add Provider"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── DB Provider Form ──

interface DBProviderFormData {
  name: string;
  host: string;
  port: string;
  database: string;
  username: string;
  password: string;
}

const defaultDBForm: DBProviderFormData = {
  name: "",
  host: "localhost",
  port: "5432",
  database: "",
  username: "",
  password: "",
};

function DBProviderFormDialog({
  open,
  onOpenChange,
  onSubmit,
  initialData,
  isEditing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: DBProviderFormData) => void;
  initialData?: DBProviderFormData | null;
  isEditing: boolean;
}) {
  const [form, setForm] = React.useState<DBProviderFormData>(
    initialData ?? defaultDBForm,
  );

  React.useEffect(() => {
    setForm(initialData ?? defaultDBForm);
  }, [initialData, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(form);
    onOpenChange(false);
  };

  const isValid = form.name.trim() && form.host.trim() && form.database.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit Database Provider" : "Add Database Provider"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the database provider configuration."
              : "Configure a new database provider for workspaces."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Name</label>
            <Input
              placeholder="My PostgreSQL"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-2">
              <label className="text-sm font-medium">Host</label>
              <Input
                placeholder="localhost"
                value={form.host}
                onChange={(e) => setForm({ ...form, host: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Port</label>
              <Input
                placeholder="5432"
                value={form.port}
                onChange={(e) =>
                  setForm({ ...form, port: e.target.value })
                }
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Database</label>
            <Input
              placeholder="mydb"
              value={form.database}
              onChange={(e) => setForm({ ...form, database: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="text-sm font-medium">Username</label>
              <Input
                placeholder="postgres"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Password</label>
              <Input
                type="password"
                placeholder={
                  isEditing ? "Leave blank to keep existing" : "password"
                }
                value={form.password}
                onChange={(e) =>
                  setForm({ ...form, password: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid}>
              {isEditing ? "Save Changes" : "Add Provider"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Settings Page ──

const AGENT_NAMES = ["orchestrator", "planner", "developer", "reviewer"];

export default function SettingsPage() {
  const router = useRouter();

  // ── Admin check ──
  const [isAdminUser, setIsAdminUser] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    async function checkAdmin() {
      try {
        const res = await fetch("/api/auth/me");
        if (!res.ok) { router.push("/login"); return; }
        const json = await res.json();
        const role = json.data?.role ?? json.role ?? "";
        if (role !== "admin") { router.push("/"); return; }
        setIsAdminUser(true);
      } catch {
        router.push("/login");
      }
    }
    checkAdmin();
  }, [router]);

  // ── Data State ──
  const [aiProviders, setAIProviders] = React.useState<AIProvider[]>([]);
  const [dbProviders, setDBProviders] = React.useState<DBProvider[]>([]);
  const [agentMappings, setAgentMappings] = React.useState<AgentMapping[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // ── Feedback ──
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
    id: number;
  } | null>(null);

  const showFeedback = (type: "success" | "error", message: string) => {
    setFeedback({ type, message, id: Date.now() });
  };

  // ── Dialog State ──
  const [aiDialogOpen, setAIDialogOpen] = React.useState(false);
  const [aiFormData, setAIFormData] = React.useState<AIProviderFormData | null>(null);
  const [aiEditing, setAIEditing] = React.useState(false);
  const [editingAIId, setEditingAIId] = React.useState<string | null>(null);

  const [dbDialogOpen, setDBDialogOpen] = React.useState(false);
  const [dbFormData, setDBFormData] = React.useState<DBProviderFormData | null>(null);
  const [dbEditing, setDBEditing] = React.useState(false);
  const [editingDBId, setEditingDBId] = React.useState<string | null>(null);

  // ── Delete Confirm State ──
  const [deleteAIOpen, setDeleteAIOpen] = React.useState(false);
  const [deleteAITarget, setDeleteAITarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  const [deleteDBOpen, setDeleteDBOpen] = React.useState(false);
  const [deleteDBTarget, setDeleteDBTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  // ── Agent Mapping Local Edits ──
  const [mappingEdits, setMappingEdits] = React.useState<
    Record<string, { ai_provider_id: string | null; model_id: string }>
  >({});

  // ── Initial Fetch ──
  const fetchAll = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aiRes, dbRes, mapRes] = await Promise.all([
        fetch("/api/settings/ai-providers"),
        fetch("/api/settings/db-providers"),
        fetch("/api/settings/agent-mappings"),
      ]);

      if (!aiRes.ok || !dbRes.ok || !mapRes.ok) {
        throw new Error("Failed to fetch settings data");
      }

      const [aiData, dbData, mapData] = await Promise.all([
        aiRes.json(),
        dbRes.json(),
        mapRes.json(),
      ]);

      setAIProviders(aiData.data ?? []);
      setDBProviders(dbData.data ?? []);
      const mappings: AgentMapping[] = mapData.data ?? [];
      setAgentMappings(mappings);

      // Initialize local mapping edits
      const initialEdits: Record<
        string,
        { ai_provider_id: string | null; model_id: string }
      > = {};
      for (const name of AGENT_NAMES) {
        const existing = mappings.find((m) => m.agent_name === name);
        initialEdits[name] = {
          ai_provider_id: existing?.ai_provider_id ?? null,
          model_id: existing?.model_id ?? "",
        };
      }
      setMappingEdits(initialEdits);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // ── AI Provider CRUD ──

  const handleCreateAI = async (data: AIProviderFormData) => {
    try {
      const res = await fetch("/api/settings/ai-providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to create AI provider");
      }
      const result = await res.json();
      setAIProviders((prev) => [result.data, ...prev]);
      showFeedback("success", `AI provider "${data.name}" created`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to create AI provider",
      );
    }
  };

  const handleUpdateAI = async (data: AIProviderFormData) => {
    if (!editingAIId) return;
    try {
      const body: Record<string, unknown> = { ...data };
      if (!body.api_key) delete body.api_key;
      const res = await fetch(`/api/settings/ai-providers/${editingAIId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to update AI provider");
      }
      const result = await res.json();
      setAIProviders((prev) =>
        prev.map((p) => (p.id === editingAIId ? result.data : p)),
      );
      showFeedback("success", `AI provider "${data.name}" updated`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to update AI provider",
      );
    }
  };

  const handleDeleteAI = async () => {
    if (!deleteAITarget) return;
    try {
      const res = await fetch(
        `/api/settings/ai-providers/${deleteAITarget.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to delete AI provider");
      }
      setAIProviders((prev) =>
        prev.filter((p) => p.id !== deleteAITarget.id),
      );
      showFeedback("success", `AI provider "${deleteAITarget.name}" deleted`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to delete AI provider",
      );
    }
  };

  const openAIEdit = (provider: AIProvider) => {
    setAIFormData({
      name: provider.name,
      provider_type: provider.provider_type,
      api_url: provider.api_url,
      api_key: "",
    });
    setEditingAIId(provider.id);
    setAIEditing(true);
    setAIDialogOpen(true);
  };

  const openAICreate = () => {
    setAIFormData(null);
    setEditingAIId(null);
    setAIEditing(false);
    setAIDialogOpen(true);
  };

  // ── DB Provider CRUD ──

  const handleCreateDB = async (data: DBProviderFormData) => {
    try {
      const res = await fetch("/api/settings/db-providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...data,
          port: parseInt(data.port, 10) || 5432,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to create DB provider");
      }
      const result = await res.json();
      setDBProviders((prev) => [result.data, ...prev]);
      showFeedback("success", `Database provider "${data.name}" created`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to create DB provider",
      );
    }
  };

  const handleUpdateDB = async (data: DBProviderFormData) => {
    if (!editingDBId) return;
    try {
      const body: Record<string, unknown> = {
        ...data,
        port: parseInt(data.port, 10) || 5432,
      };
      if (!body.password) delete body.password;
      const res = await fetch(`/api/settings/db-providers/${editingDBId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to update DB provider");
      }
      const result = await res.json();
      setDBProviders((prev) =>
        prev.map((p) => (p.id === editingDBId ? result.data : p)),
      );
      showFeedback("success", `Database provider "${data.name}" updated`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to update DB provider",
      );
    }
  };

  const handleDeleteDB = async () => {
    if (!deleteDBTarget) return;
    try {
      const res = await fetch(
        `/api/settings/db-providers/${deleteDBTarget.id}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to delete DB provider");
      }
      setDBProviders((prev) =>
        prev.filter((p) => p.id !== deleteDBTarget.id),
      );
      showFeedback("success", `Database provider "${deleteDBTarget.name}" deleted`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to delete DB provider",
      );
    }
  };

  const openDBEdit = (provider: DBProvider) => {
    setDBFormData({
      name: provider.name,
      host: provider.host,
      port: String(provider.port),
      database: provider.database,
      username: provider.username,
      password: "",
    });
    setEditingDBId(provider.id);
    setDBEditing(true);
    setDBDialogOpen(true);
  };

  const openDBCreate = () => {
    setDBFormData(null);
    setEditingDBId(null);
    setDBEditing(false);
    setDBDialogOpen(true);
  };

  // ── Agent Mapping Save ──

  const handleSaveMappings = async () => {
    try {
      const mappings = AGENT_NAMES.map((name) => {
        const edit = mappingEdits[name];
        return {
          agent_name: name,
          ai_provider_id: edit?.ai_provider_id ?? null,
          model_id: edit?.model_id ?? "",
        };
      });

      const res = await fetch("/api/settings/agent-mappings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mappings }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to save mappings");
      }
      const result = await res.json();
      setAgentMappings(result.data ?? []);
      showFeedback("success", "Agent mappings saved");
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to save mappings",
      );
    }
  };

  const hasMappingChanges = React.useMemo(() => {
    return AGENT_NAMES.some((name) => {
      const edit = mappingEdits[name];
      const existing = agentMappings.find((m) => m.agent_name === name);
      if (!edit) return false;
      return (
        edit.ai_provider_id !== (existing?.ai_provider_id ?? null) ||
        edit.model_id !== (existing?.model_id ?? "")
      );
    });
  }, [mappingEdits, agentMappings]);

  // ── Render ──

  if (isAdminUser === null) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-muted-foreground mt-1">
            Manage AI providers, database providers, and agent mappings
          </p>
        </div>
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span className="text-sm">Loading settings...</span>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-muted-foreground mt-1">
            Manage AI providers, database providers, and agent mappings
          </p>
        </div>
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" onClick={fetchAll}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground mt-1">
          Manage AI providers, database providers, and agent mappings
        </p>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <FeedbackMessage
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Tabs */}
      <Tabs defaultValue="ai-providers">
        <TabsList>
          <TabsTrigger value="ai-providers" className="gap-2">
            <Brain className="h-4 w-4" />
            AI Providers
          </TabsTrigger>
          <TabsTrigger value="db-providers" className="gap-2">
            <Database className="h-4 w-4" />
            Database Providers
          </TabsTrigger>
          <TabsTrigger value="agent-mapping" className="gap-2">
            <Settings2 className="h-4 w-4" />
            Agent Mapping
          </TabsTrigger>
        </TabsList>

        {/* ===== AI PROVIDERS TAB ===== */}
        <TabsContent value="ai-providers">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {aiProviders.length} provider{aiProviders.length !== 1 ? "s" : ""}{" "}
              configured
            </p>
            <Button onClick={openAICreate} size="sm">
              <Plus className="mr-1 h-4 w-4" />
              Add Provider
            </Button>
          </div>

          {aiProviders.length === 0 ? (
            <Card className="py-12">
              <CardContent className="flex flex-col items-center justify-center text-center">
                <Brain className="h-12 w-12 text-muted-foreground" />
                <h3 className="mt-4 text-lg font-semibold">
                  No AI providers configured
                </h3>
                <p className="mt-2 text-sm text-muted-foreground max-w-md">
                  Add an AI provider like OpenAI, Anthropic, or Ollama to enable
                  agent-powered features.
                </p>
                <Button className="mt-6" onClick={openAICreate}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add your first provider
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {aiProviders.map((provider) => (
                <Card key={provider.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <CardTitle className="text-base truncate">
                          {provider.name}
                        </CardTitle>
                        <CardDescription className="mt-1">
                          <Badge variant="secondary" className="mr-1">
                            {provider.provider_type}
                          </Badge>
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">API URL</span>
                      <span className="font-mono text-xs truncate ml-2 max-w-[180px]">
                        {provider.api_url}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">API Key</span>
                      <span className="font-mono text-xs">
                        {provider.api_key_encrypted ?? "Not set"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Status</span>
                      <Badge
                        variant={provider.is_active ? "default" : "secondary"}
                        className="text-xs"
                      >
                        {provider.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </CardContent>
                  <CardFooter className="gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => openAIEdit(provider)}
                    >
                      <Edit3 className="mr-1 h-3 w-3" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-none text-destructive hover:text-destructive"
                      onClick={() => {
                        setDeleteAITarget({
                          id: provider.id,
                          name: provider.name,
                        });
                        setDeleteAIOpen(true);
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}

          {/* AI Provider Form Dialog */}
          <AIProviderFormDialog
            open={aiDialogOpen}
            onOpenChange={setAIDialogOpen}
            onSubmit={aiEditing ? handleUpdateAI : handleCreateAI}
            initialData={aiFormData}
            isEditing={aiEditing}
          />

          {/* AI Delete Confirm */}
          <ConfirmDeleteDialog
            open={deleteAIOpen}
            onOpenChange={setDeleteAIOpen}
            onConfirm={handleDeleteAI}
            title="Delete AI Provider"
            description={`Are you sure you want to delete "${deleteAITarget?.name}"? This will affect any agent mappings that use this provider.`}
          />
        </TabsContent>

        {/* ===== DB PROVIDERS TAB ===== */}
        <TabsContent value="db-providers">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {dbProviders.length} provider{dbProviders.length !== 1 ? "s" : ""}{" "}
              configured
            </p>
            <Button onClick={openDBCreate} size="sm">
              <Plus className="mr-1 h-4 w-4" />
              Add Provider
            </Button>
          </div>

          {dbProviders.length === 0 ? (
            <Card className="py-12">
              <CardContent className="flex flex-col items-center justify-center text-center">
                <Database className="h-12 w-12 text-muted-foreground" />
                <h3 className="mt-4 text-lg font-semibold">
                  No database providers configured
                </h3>
                <p className="mt-2 text-sm text-muted-foreground max-w-md">
                  Add a database provider so workspaces can connect to PostgreSQL
                  servers for their application data.
                </p>
                <Button className="mt-6" onClick={openDBCreate}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add your first provider
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dbProviders.map((provider) => (
                <Card key={provider.id}>
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <CardTitle className="text-base truncate">
                          {provider.name}
                        </CardTitle>
                        <CardDescription className="mt-1">
                          <Badge variant="secondary" className="mr-1">
                            PostgreSQL
                          </Badge>
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Host</span>
                      <span className="font-mono text-xs">
                        {provider.host}:{provider.port}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Database</span>
                      <span className="font-mono text-xs">
                        {provider.database}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Username</span>
                      <span className="font-mono text-xs">
                        {provider.username}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Password</span>
                      <span className="font-mono text-xs">
                        {provider.password_encrypted ?? "Not set"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Status</span>
                      <Badge
                        variant={provider.is_active ? "default" : "secondary"}
                        className="text-xs"
                      >
                        {provider.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </CardContent>
                  <CardFooter className="gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => openDBEdit(provider)}
                    >
                      <Edit3 className="mr-1 h-3 w-3" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-none text-destructive hover:text-destructive"
                      onClick={() => {
                        setDeleteDBTarget({
                          id: provider.id,
                          name: provider.name,
                        });
                        setDeleteDBOpen(true);
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}

          {/* DB Provider Form Dialog */}
          <DBProviderFormDialog
            open={dbDialogOpen}
            onOpenChange={setDBDialogOpen}
            onSubmit={dbEditing ? handleUpdateDB : handleCreateDB}
            initialData={dbFormData}
            isEditing={dbEditing}
          />

          {/* DB Delete Confirm */}
          <ConfirmDeleteDialog
            open={deleteDBOpen}
            onOpenChange={setDeleteDBOpen}
            onConfirm={handleDeleteDB}
            title="Delete Database Provider"
            description={`Are you sure you want to delete "${deleteDBTarget?.name}"?`}
          />
        </TabsContent>

        {/* ===== AGENT MAPPING TAB ===== */}
        <TabsContent value="agent-mapping">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Agent-to-Model Mapping</CardTitle>
                  <CardDescription>
                    Assign each agent an AI provider and model to use for
                    code-generation tasks.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                        Agent
                      </th>
                      <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                        AI Provider
                      </th>
                      <th className="px-6 py-3 text-left font-medium text-muted-foreground">
                        Model
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {AGENT_NAMES.map((name) => {
                      const edit = mappingEdits[name] ?? {
                        ai_provider_id: null,
                        model_id: "",
                      };
                      return (
                        <tr
                          key={name}
                          className="border-b border-border last:border-0"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="capitalize">
                                {name}
                              </Badge>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <select
                              className="flex h-9 w-full min-w-[200px] rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                              value={edit.ai_provider_id ?? ""}
                              onChange={(e) =>
                                setMappingEdits((prev) => {
                                  const existing = prev[name] ?? { ai_provider_id: null, model_id: "" };
                                  return {
                                    ...prev,
                                    [name]: {
                                      ai_provider_id: e.target.value || null,
                                      model_id: existing.model_id,
                                    },
                                  };
                                })
                              }
                            >
                              <option value="">-- No provider --</option>
                              {aiProviders.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.provider_type})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-6 py-4">
                            <Input
                              placeholder="e.g. gpt-4, claude-3-opus"
                              value={edit.model_id}
                              onChange={(e) =>
                                setMappingEdits((prev) => {
                                  const existing = prev[name] ?? { ai_provider_id: null, model_id: "" };
                                  return {
                                    ...prev,
                                    [name]: {
                                      ai_provider_id: existing.ai_provider_id,
                                      model_id: e.target.value,
                                    },
                                  };
                                })
                              }
                              className="min-w-[200px]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
            <CardFooter className="justify-end border-t border-border px-6 py-4">
              <Button onClick={handleSaveMappings} disabled={!hasMappingChanges}>
                Save Mappings
              </Button>
            </CardFooter>
          </Card>

          {/* System prompt editing not included in this prototype */}
          <p className="mt-2 text-xs text-muted-foreground">
            Advanced: system prompt and additional config can be set via the API
            directly.
          </p>
        </TabsContent>
      </Tabs>
    </div>
  );
}
