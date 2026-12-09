import { useState } from "react";
import type { Api } from "../api/client";
import type { Phase, Workspace } from "../models/types";
import { message } from "./message";

export function useCreateWork(workspace: Workspace, initialProject: string | null, initialPhase: Phase, api: Api, onSaved: () => Promise<void>, onClose: () => void) {
  const [kind, setKind] = useState<"task" | "project">("task");
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(initialProject ?? workspace.projects[0]?.id ?? "");
  const [ownerId, setOwnerId] = useState(workspace.user.id);
  const [due, setDue] = useState(workspace.date);
  const [description, setDescription] = useState("");
  const [phase, setPhase] = useState<Phase>(initialPhase);
  const [blocker, setBlocker] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selectedProject = workspace.projects.find((p) => p.id === projectId);
  const owners = workspace.people.filter((p) => kind === "project" || selectedProject?.assignable_owner_ids.includes(p.id));
  async function save() {
    setBusy(true);
    setError("");
    try {
      if (kind === "task")
        await api("/tasks", "POST", {
          title,
          project_id: projectId,
          owner_id: ownerId,
          due_date: due,
          description,
          phase,
          blocker: phase === "Blocked" ? blocker.trim() : "",
        });
      else await api("/projects", "POST", { name: title, owner_id: ownerId, due_date: due });
      await onSaved();
      onClose();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return {
    kind, setKind, title, setTitle, projectId, setProjectId, ownerId, setOwnerId, due, setDue, description, setDescription, phase, setPhase, blocker, setBlocker, advanced, setAdvanced, error, busy, owners, save,
  };
}
