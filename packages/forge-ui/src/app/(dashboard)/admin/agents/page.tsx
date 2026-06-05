"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bot,
  BookOpen,
  Plus,
  Trash2,
  Loader2,
  Pencil,
  X,
  Check,
} from "lucide-react";
import { cn, slugify } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import type {
  Agent,
  Skill,
  CreateAgentInput,
  CreateSkillInput,
  UpdateAgentInput,
  UpdateSkillInput,
} from "@/types";

// ── Tab Definition ──

type TabId = "agents" | "skills";

interface Tab {
  id: TabId;
  label: string;
  icon: React.ElementType;
}

const TABS: Tab[] = [
  { id: "agents", label: "Agents", icon: Bot },
  { id: "skills", label: "Skills", icon: BookOpen },
];

// ── Agent Form Defaults ──

const defaultAgentForm: CreateAgentInput = {
  name: "",
  slug: "",
  description: "",
  system_prompt: "You are a helpful AI assistant.",
  mode: "primary",
  skill_slugs: [],
};

const defaultSkillForm: CreateSkillInput = {
  name: "",
  slug: "",
  description: "",
  system_prompt: "",
  tools: [],
  scope: "global",
};

// ── Confirm Delete Dialog ──

function ConfirmDeleteDialog({
  open,
  onOpenChange,
  onConfirm,
  itemName,
  itemType,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  itemName: string;
  itemType: "agent" | "skill";
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="capitalize">Delete {itemType}</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete{" "}
            <strong>
              {itemType} &quot;{itemName}&quot;
            </strong>
            ? This action cannot be undone.
          </DialogDescription>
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

// ── Agent Form Dialog ──

function AgentFormDialog({
  open,
  onOpenChange,
  onSubmit,
  agent,
  availableSkills,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: CreateAgentInput) => void;
  agent?: Agent | null;
  availableSkills: Skill[];
}) {
  const [form, setForm] = React.useState<CreateAgentInput>(defaultAgentForm);
  const [slugManuallyEdited, setSlugManuallyEdited] =
    React.useState(false);

  React.useEffect(() => {
    if (open) {
      if (agent) {
        setForm({
          name: agent.name,
          slug: agent.slug,
          description: agent.description ?? "",
          system_prompt: agent.system_prompt,
          mode: agent.mode,
          skill_slugs: agent.skills?.map((s) => s.slug) ?? [],
        });
      } else {
        setForm(defaultAgentForm);
      }
      setSlugManuallyEdited(false);
    }
  }, [open, agent]);

  const handleNameChange = (name: string) => {
    setForm((prev) => ({
      ...prev,
      name,
      slug: slugManuallyEdited ? prev.slug : slugify(name),
    }));
  };

  const handleSlugChange = (slug: string) => {
    setSlugManuallyEdited(true);
    setForm((prev) => ({ ...prev, slug: slugify(slug) }));
  };

  const toggleSkillSlug = (skillSlug: string) => {
    setForm((prev) => ({
      ...prev,
      skill_slugs: prev.skill_slugs?.includes(skillSlug)
        ? prev.skill_slugs.filter((s) => s !== skillSlug)
        : [...(prev.skill_slugs ?? []), skillSlug],
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(form);
    onOpenChange(false);
  };

  const isValid = form.name.trim() && form.slug.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{agent ? "Edit Agent" : "Create Agent"}</DialogTitle>
          <DialogDescription>
            {agent
              ? "Update the agent configuration."
              : "Create a new AI agent for the workspace."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name & Slug */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="Code Reviewer"
                value={form.name}
                onChange={(e) => handleNameChange(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Slug <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="code-reviewer"
                value={form.slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Description</label>
            <Input
              placeholder="Optional description of this agent"
              value={form.description ?? ""}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </div>

          {/* System Prompt */}
          <div className="space-y-2">
            <label className="text-sm font-medium">System Prompt</label>
            <textarea
              className="flex min-h-[120px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring font-mono"
              placeholder="You are a helpful AI assistant..."
              value={form.system_prompt}
              onChange={(e) =>
                setForm({ ...form, system_prompt: e.target.value })
              }
            />
          </div>

          {/* Mode */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Mode</label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={form.mode}
              onChange={(e) =>
                setForm({
                  ...form,
                  mode: e.target.value as "primary" | "subagent",
                })
              }
            >
              <option value="primary">Primary</option>
              <option value="subagent">Subagent</option>
            </select>
          </div>

          {/* Skill Assignment */}
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Assigned Skills
              <span className="ml-2 text-xs text-muted-foreground">
                ({form.skill_slugs?.length ?? 0} selected)
              </span>
            </label>
            {availableSkills.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No skills available. Create skills first.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 rounded-md border border-input p-3">
                {availableSkills
                  .filter((s) => s.is_active)
                  .map((skill) => {
                    const selected = form.skill_slugs?.includes(skill.slug);
                    return (
                      <button
                        key={skill.slug}
                        type="button"
                        onClick={() => toggleSkillSlug(skill.slug)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                          selected
                            ? "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200 ring-1 ring-gray-200",
                        )}
                      >
                        {selected ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        {skill.name}
                      </button>
                    );
                  })}
              </div>
            )}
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
              {agent ? "Save Changes" : "Create Agent"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Skill Form Dialog ──

function SkillFormDialog({
  open,
  onOpenChange,
  onSubmit,
  skill,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: CreateSkillInput) => void;
  skill?: Skill | null;
}) {
  const [form, setForm] = React.useState<CreateSkillInput>(defaultSkillForm);
  const [slugManuallyEdited, setSlugManuallyEdited] =
    React.useState(false);
  const [toolsInput, setToolsInput] = React.useState("");

  React.useEffect(() => {
    if (open) {
      if (skill) {
        setForm({
          name: skill.name,
          slug: skill.slug,
          description: skill.description ?? "",
          system_prompt: skill.system_prompt ?? "",
          tools: skill.tools,
          scope: skill.scope,
        });
        setToolsInput(skill.tools.join(", "));
      } else {
        setForm(defaultSkillForm);
        setToolsInput("");
      }
      setSlugManuallyEdited(false);
    }
  }, [open, skill]);

  const handleNameChange = (name: string) => {
    setForm((prev) => ({
      ...prev,
      name,
      slug: slugManuallyEdited ? prev.slug : slugify(name),
    }));
  };

  const handleSlugChange = (slug: string) => {
    setSlugManuallyEdited(true);
    setForm((prev) => ({ ...prev, slug: slugify(slug) }));
  };

  const handleToolsChange = (value: string) => {
    setToolsInput(value);
    const tools = value
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    setForm((prev) => ({ ...prev, tools }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(form);
    onOpenChange(false);
  };

  const isValid = form.name.trim() && form.slug.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{skill ? "Edit Skill" : "Create Skill"}</DialogTitle>
          <DialogDescription>
            {skill
              ? "Update the skill configuration."
              : "Define a new skill that agents can use."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name & Slug */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="Database Query"
                value={form.name}
                onChange={(e) => handleNameChange(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Slug <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="database-query"
                value={form.slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Description</label>
            <Input
              placeholder="Optional description of this skill"
              value={form.description ?? ""}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </div>

          {/* System Prompt */}
          <div className="space-y-2">
            <label className="text-sm font-medium">
              System Prompt
              <span className="ml-2 text-xs text-muted-foreground">
                (optional — context injected when skill is active)
              </span>
            </label>
            <textarea
              className="flex min-h-[100px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring font-mono"
              placeholder="You have the ability to query databases..."
              value={form.system_prompt ?? ""}
              onChange={(e) =>
                setForm({ ...form, system_prompt: e.target.value })
              }
            />
          </div>

          {/* Tools */}
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Tools
              <span className="ml-2 text-xs text-muted-foreground">
                (comma-separated)
              </span>
            </label>
            <Input
              placeholder="pg_query, pg_schema, k8s_exec"
              value={toolsInput}
              onChange={(e) => handleToolsChange(e.target.value)}
            />
            {form.tools && form.tools.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {form.tools.map((tool) => (
                  <span
                    key={tool}
                    className="inline-flex items-center rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 text-xs font-medium ring-1 ring-indigo-200"
                  >
                    {tool}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Scope */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Scope</label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={form.scope}
              onChange={(e) =>
                setForm({
                  ...form,
                  scope: e.target.value as "global" | "org" | "workspace",
                })
              }
            >
              <option value="global">Global</option>
              <option value="org">Organization</option>
              <option value="workspace">Workspace</option>
            </select>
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
              {skill ? "Save Changes" : "Create Skill"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Auth Helper ──

function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (typeof document !== "undefined") {
    const match = document.cookie.match(/(?:^|;\s*)forge_session=([^;]*)/);
    if (match) {
      headers["Authorization"] = `Bearer ${match[1]}`;
    }
  }
  return headers;
}

// ── Main Page ──

export default function AdminAgentsPage() {
  // ── Data State ──
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [skills, setSkills] = React.useState<Skill[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // ── Tab State ──
  const [activeTab, setActiveTab] = React.useState<TabId>("agents");

  // ── Agent Dialogs ──
  const [agentFormOpen, setAgentFormOpen] = React.useState(false);
  const [editingAgent, setEditingAgent] = React.useState<Agent | null>(null);
  const [deleteAgentOpen, setDeleteAgentOpen] = React.useState(false);
  const [deleteAgentTarget, setDeleteAgentTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  // ── Skill Dialogs ──
  const [skillFormOpen, setSkillFormOpen] = React.useState(false);
  const [editingSkill, setEditingSkill] = React.useState<Skill | null>(null);
  const [deleteSkillOpen, setDeleteSkillOpen] = React.useState(false);
  const [deleteSkillTarget, setDeleteSkillTarget] = React.useState<{
    id: string;
    name: string;
  } | null>(null);

  // ── Toggle Loading ──
  const [togglingIds, setTogglingIds] = React.useState<Set<string>>(
    new Set(),
  );

  // ── Feedback ──
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
    id: number;
  } | null>(null);

  const showFeedback = (type: "success" | "error", message: string) => {
    setFeedback({ type, message, id: Date.now() });
  };

  // ── Fetch Data ──
  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = getAuthHeaders();
      const [agentsRes, skillsRes] = await Promise.all([
        fetch("/api/admin/agents", { headers }),
        fetch("/api/admin/skills", { headers }),
      ]);

      if (!agentsRes.ok) {
        const err = await agentsRes.json();
        throw new Error(err.error?.message ?? "Failed to fetch agents");
      }
      if (!skillsRes.ok) {
        const err = await skillsRes.json();
        throw new Error(err.error?.message ?? "Failed to fetch skills");
      }

      const agentsData = await agentsRes.json();
      const skillsData = await skillsRes.json();

      setAgents(agentsData.agents ?? agentsData.data ?? []);
      setSkills(skillsData.skills ?? skillsData.data ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "An unexpected error occurred",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Agent CRUD ──

  const handleCreateAgent = async (data: CreateAgentInput) => {
    try {
      const res = await fetch("/api/admin/agents", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to create agent");
      }
      const result = await res.json();
      const newAgent: Agent = result.agent ?? result.data;
      setAgents((prev) => [newAgent, ...prev]);
      showFeedback("success", `Agent "${data.name}" created`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to create agent",
      );
    }
  };

  const handleUpdateAgent = async (data: CreateAgentInput) => {
    if (!editingAgent) return;
    try {
      const body: UpdateAgentInput = { ...data };
      const res = await fetch(`/api/admin/agents/${editingAgent.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to update agent");
      }
      const result = await res.json();
      const updatedAgent: Agent = result.agent ?? result.data;
      setAgents((prev) =>
        prev.map((a) => (a.id === editingAgent.id ? updatedAgent : a)),
      );
      showFeedback("success", `Agent "${data.name}" updated`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to update agent",
      );
    }
  };

  const handleSaveAgent = (data: CreateAgentInput) => {
    if (editingAgent) {
      handleUpdateAgent(data);
    } else {
      handleCreateAgent(data);
    }
  };

  const handleToggleAgentActive = async (agent: Agent) => {
    setTogglingIds((prev) => new Set(prev).add(agent.id));
    try {
      const res = await fetch(`/api/admin/agents/${agent.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ is_active: !agent.is_active }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to toggle agent");
      }
      const result = await res.json();
      const updatedAgent: Agent = result.agent ?? result.data;
      setAgents((prev) =>
        prev.map((a) => (a.id === agent.id ? updatedAgent : a)),
      );
      showFeedback(
        "success",
        `Agent "${agent.name}" ${updatedAgent.is_active ? "activated" : "deactivated"}`,
      );
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to toggle agent",
      );
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(agent.id);
        return next;
      });
    }
  };

  const handleDeleteAgent = async () => {
    if (!deleteAgentTarget) return;
    try {
      const res = await fetch(`/api/admin/agents/${deleteAgentTarget.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to delete agent");
      }
      setAgents((prev) =>
        prev.filter((a) => a.id !== deleteAgentTarget.id),
      );
      showFeedback("success", `Agent "${deleteAgentTarget.name}" deleted`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to delete agent",
      );
    }
  };

  // ── Skill CRUD ──

  const handleCreateSkill = async (data: CreateSkillInput) => {
    try {
      const res = await fetch("/api/admin/skills", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to create skill");
      }
      const result = await res.json();
      const newSkill: Skill = result.skill ?? result.data;
      setSkills((prev) => [newSkill, ...prev]);
      showFeedback("success", `Skill "${data.name}" created`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to create skill",
      );
    }
  };

  const handleUpdateSkill = async (data: CreateSkillInput) => {
    if (!editingSkill) return;
    try {
      const body: UpdateSkillInput = { ...data };
      const res = await fetch(`/api/admin/skills/${editingSkill.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to update skill");
      }
      const result = await res.json();
      const updatedSkill: Skill = result.skill ?? result.data;
      setSkills((prev) =>
        prev.map((s) => (s.id === editingSkill.id ? updatedSkill : s)),
      );
      showFeedback("success", `Skill "${data.name}" updated`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to update skill",
      );
    }
  };

  const handleSaveSkill = (data: CreateSkillInput) => {
    if (editingSkill) {
      handleUpdateSkill(data);
    } else {
      handleCreateSkill(data);
    }
  };

  const handleToggleSkillActive = async (skill: Skill) => {
    setTogglingIds((prev) => new Set(prev).add(skill.id));
    try {
      const res = await fetch(`/api/admin/skills/${skill.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ is_active: !skill.is_active }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to toggle skill");
      }
      const result = await res.json();
      const updatedSkill: Skill = result.skill ?? result.data;
      setSkills((prev) =>
        prev.map((s) => (s.id === skill.id ? updatedSkill : s)),
      );
      showFeedback(
        "success",
        `Skill "${skill.name}" ${updatedSkill.is_active ? "activated" : "deactivated"}`,
      );
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to toggle skill",
      );
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(skill.id);
        return next;
      });
    }
  };

  const handleDeleteSkill = async () => {
    if (!deleteSkillTarget) return;
    try {
      const res = await fetch(`/api/admin/skills/${deleteSkillTarget.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error?.message ?? "Failed to delete skill");
      }
      setSkills((prev) =>
        prev.filter((s) => s.id !== deleteSkillTarget.id),
      );
      showFeedback("success", `Skill "${deleteSkillTarget.name}" deleted`);
    } catch (err) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to delete skill",
      );
    }
  };

  // ── Derived counts ──
  const agentCount = agents.length;
  const skillCount = skills.length;

  // ── Loading State ──
  if (loading) {
    return (
      <div className="space-y-8">
        <div>
          <Link
            href="/admin"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            &larr; Back to Admin
          </Link>
          <h1 className="text-3xl font-bold tracking-tight mt-2">
            Agent Platform
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage agents and skills for the AI workspace
          </p>
        </div>
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Loading agent platform...</span>
          </div>
        </div>
      </div>
    );
  }

  // ── Error State ──
  if (error) {
    return (
      <div className="space-y-8">
        <div>
          <Link
            href="/admin"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            &larr; Back to Admin
          </Link>
          <h1 className="text-3xl font-bold tracking-tight mt-2">
            Agent Platform
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage agents and skills for the AI workspace
          </p>
        </div>
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" onClick={fetchData}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Render ──
  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div>
        <Link
          href="/admin"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          &larr; Back to Admin
        </Link>
        <h1 className="text-3xl font-bold tracking-tight mt-2">
          Agent Platform
        </h1>
        <p className="text-muted-foreground mt-1">
          Manage agents and skills for the AI workspace
        </p>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div
          className={cn(
            "fixed right-6 top-20 z-50 flex items-center gap-3 rounded-lg border px-4 py-3 shadow-lg",
            feedback.type === "success"
              ? "border-green-500/30 bg-green-500/10 text-green-600"
              : "border-red-500/30 bg-red-500/10 text-red-600",
          )}
        >
          <span className="text-sm font-medium">{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="ml-2 text-current opacity-60 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-6">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const count =
              tab.id === "agents" ? agentCount : skillCount;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-2 pb-3 px-1 text-sm font-medium border-b-2 transition-colors",
                  isActive
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300",
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                <span
                  className={cn(
                    "inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-medium",
                    isActive
                      ? "bg-indigo-100 text-indigo-600"
                      : "bg-gray-100 text-gray-500",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* ──── Agents Tab ──── */}
      {activeTab === "agents" && (
        <div className="space-y-4">
          {/* Actions Bar */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {agentCount} agent{agentCount !== 1 ? "s" : ""} registered
            </p>
            <Button
              onClick={() => {
                setEditingAgent(null);
                setAgentFormOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4" />
              Create Agent
            </Button>
          </div>

          {/* Agents Table */}
          {agents.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                <Bot className="h-12 w-12 text-muted-foreground" />
                <h3 className="mt-4 text-lg font-semibold">
                  No agents registered
                </h3>
                <p className="mt-2 text-sm text-muted-foreground max-w-md">
                  Create your first agent to enable AI-powered workflows
                  in your workspace.
                </p>
                <Button
                  className="mt-6"
                  onClick={() => {
                    setEditingAgent(null);
                    setAgentFormOpen(true);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Create your first agent
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-medium">
                  <span className="flex items-center gap-2">
                    <Bot className="h-4 w-4" />
                    All Agents
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Slug
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Mode
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Status
                        </th>
                        <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Skills
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {agents.map((agent) => (
                        <tr
                          key={agent.id}
                          className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors"
                        >
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div className="flex items-center gap-2">
                              <Bot className="h-4 w-4 text-muted-foreground shrink-0" />
                              <span className="font-medium">
                                {agent.name}
                              </span>
                              {agent.is_builtin && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0"
                                >
                                  Built-in
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-mono text-gray-600">
                              {agent.slug}
                            </code>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <span
                              className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium",
                                agent.mode === "primary"
                                  ? "bg-blue-50 text-blue-700"
                                  : "bg-purple-50 text-purple-700",
                              )}
                            >
                              {agent.mode}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleAgentActive(agent)
                              }
                              disabled={togglingIds.has(agent.id)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                                agent.is_active
                                  ? "bg-green-50 text-green-700 hover:bg-green-100"
                                  : "bg-gray-100 text-gray-500 hover:bg-gray-200",
                              )}
                            >
                              {togglingIds.has(agent.id) ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 rounded-full",
                                    agent.is_active
                                      ? "bg-green-500"
                                      : "bg-gray-400",
                                  )}
                                />
                              )}
                              {agent.is_active ? "Active" : "Inactive"}
                            </button>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 text-center">
                            <Badge variant="outline" className="font-mono">
                              {agent.skills?.length ?? 0}
                            </Badge>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingAgent(agent);
                                  setAgentFormOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5 mr-1" />
                                Edit
                              </Button>
                              {!agent.is_builtin && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:text-destructive"
                                  onClick={() => {
                                    setDeleteAgentTarget({
                                      id: agent.id,
                                      name: agent.name,
                                    });
                                    setDeleteAgentOpen(true);
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Agent Create/Edit Dialog */}
          <AgentFormDialog
            open={agentFormOpen}
            onOpenChange={(open) => {
              setAgentFormOpen(open);
              if (!open) setEditingAgent(null);
            }}
            onSubmit={handleSaveAgent}
            agent={editingAgent}
            availableSkills={skills}
          />

          {/* Delete Agent Confirmation */}
          {deleteAgentTarget && (
            <ConfirmDeleteDialog
              open={deleteAgentOpen}
              onOpenChange={(open) => {
                setDeleteAgentOpen(open);
                if (!open) setDeleteAgentTarget(null);
              }}
              onConfirm={handleDeleteAgent}
              itemName={deleteAgentTarget.name}
              itemType="agent"
            />
          )}
        </div>
      )}

      {/* ──── Skills Tab ──── */}
      {activeTab === "skills" && (
        <div className="space-y-4">
          {/* Actions Bar */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {skillCount} skill{skillCount !== 1 ? "s" : ""} registered
            </p>
            <Button
              onClick={() => {
                setEditingSkill(null);
                setSkillFormOpen(true);
              }}
            >
              <Plus className="mr-1 h-4 w-4" />
              Create Skill
            </Button>
          </div>

          {/* Skills Table */}
          {skills.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                <BookOpen className="h-12 w-12 text-muted-foreground" />
                <h3 className="mt-4 text-lg font-semibold">
                  No skills registered
                </h3>
                <p className="mt-2 text-sm text-muted-foreground max-w-md">
                  Define skills that agents can use to interact with
                  platform tools and services.
                </p>
                <Button
                  className="mt-6"
                  onClick={() => {
                    setEditingSkill(null);
                    setSkillFormOpen(true);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Create your first skill
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-medium">
                  <span className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4" />
                    All Skills
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Slug
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Tools
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Scope
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Status
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {skills.map((skill) => (
                        <tr
                          key={skill.id}
                          className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors"
                        >
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div className="flex items-center gap-2">
                              <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
                              <span className="font-medium">
                                {skill.name}
                              </span>
                              {skill.is_builtin === true && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0"
                                >
                                  Built-in
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-mono text-gray-600">
                              {skill.slug}
                            </code>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <div className="flex flex-wrap gap-1">
                              {skill.tools.map((tool) => (
                                <span
                                  key={tool}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700"
                                >
                                  {tool}
                                </span>
                              ))}
                              {skill.tools.length === 0 && (
                                <span className="text-xs text-muted-foreground">
                                  —
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <span
                              className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium",
                                skill.scope === "global"
                                  ? "bg-green-50 text-green-700"
                                  : skill.scope === "org"
                                    ? "bg-blue-50 text-blue-700"
                                    : "bg-gray-50 text-gray-700",
                              )}
                            >
                              {skill.scope}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleSkillActive(skill)
                              }
                              disabled={togglingIds.has(skill.id)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                                skill.is_active
                                  ? "bg-green-50 text-green-700 hover:bg-green-100"
                                  : "bg-gray-100 text-gray-500 hover:bg-gray-200",
                              )}
                            >
                              {togglingIds.has(skill.id) ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 rounded-full",
                                    skill.is_active
                                      ? "bg-green-500"
                                      : "bg-gray-400",
                                  )}
                                />
                              )}
                              {skill.is_active ? "Active" : "Inactive"}
                            </button>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingSkill(skill);
                                  setSkillFormOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5 mr-1" />
                                Edit
                              </Button>
                              {!skill.is_builtin && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:text-destructive"
                                  onClick={() => {
                                    setDeleteSkillTarget({
                                      id: skill.id,
                                      name: skill.name,
                                    });
                                    setDeleteSkillOpen(true);
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Skill Create/Edit Dialog */}
          <SkillFormDialog
            open={skillFormOpen}
            onOpenChange={(open) => {
              setSkillFormOpen(open);
              if (!open) setEditingSkill(null);
            }}
            onSubmit={handleSaveSkill}
            skill={editingSkill}
          />

          {/* Delete Skill Confirmation */}
          {deleteSkillTarget && (
            <ConfirmDeleteDialog
              open={deleteSkillOpen}
              onOpenChange={(open) => {
                setDeleteSkillOpen(open);
                if (!open) setDeleteSkillTarget(null);
              }}
              onConfirm={handleDeleteSkill}
              itemName={deleteSkillTarget.name}
              itemType="skill"
            />
          )}
        </div>
      )}
    </div>
  );
}
