import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import type { Api } from "../api/client";
import type { Phase, TaskDetail, Workspace } from "../models/types";
import { message } from "./message";

export function useTaskEditor(taskId: string, workspace: Workspace, api: Api, onSaved: () => Promise<void>, onDeleted: () => Promise<void>) {
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [due, setDue] = useState("");
  const [description, setDescription] = useState("");
  const [phase, setPhase] = useState<Phase>("Not started");
  const [blocker, setBlocker] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setError("");
    api<TaskDetail>(`/tasks/${encodeURIComponent(taskId)}`, "GET", undefined, controller.signal)
      .then((result) => {
        if (active) {
          setDetail(result);
          setTitle(result.task.title);
          setProjectId(result.task.project_id);
          setOwnerId(result.task.owner_id);
          setDue(result.task.due_date);
          setDescription(result.task.description);
          setPhase(result.task.phase);
          setBlocker(result.task.blocker);
        }
      })
      .catch((e) => {
        if (active) setError(message(e));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [taskId, api, retry]);
  useEffect(() => {
    if (detail && !workspace.tasks.some((t) => t.id === taskId)) {
      setDetail(null);
      setError("This item is unavailable.");
    }
  }, [workspace, taskId, detail]);
  async function save(kind: "status" | "comment") {
    if (!detail) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (kind === "status") {
        await api(`/tasks/${encodeURIComponent(taskId)}`, "PATCH", {
          title,
          project_id: projectId,
          owner_id: ownerId,
          due_date: due,
          description,
          phase,
          blocker,
          version: detail.task.version,
        });
      } else {
        await api(`/tasks/${encodeURIComponent(taskId)}/comments`, "POST", { message: comment });
      }
      const latest = await api<TaskDetail>(`/tasks/${encodeURIComponent(taskId)}`);
      setDetail(latest);
      setEditing(false);
      if (kind === "comment") setComment("");
      setSuccess(kind === "status" ? "Task saved." : "Update posted.");
      await onSaved();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) setDetail(null);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const task = detail?.task;
  const owner = workspace.people.find((p) => p.id === task?.owner_id);
  const selectedProject = workspace.projects.find((project) => project.id === projectId);
  const owners = workspace.people.filter((person) =>
    selectedProject?.assignable_owner_ids.includes(person.id) ||
    (projectId === task?.project_id && person.id === task.owner_id),
  );
  async function remove() {
    await api(`/tasks/${encodeURIComponent(taskId)}`, "DELETE");
    await onDeleted();
  }
  return {
    detail, error, setError, editing, setEditing, title, setTitle, projectId, setProjectId, ownerId, setOwnerId, due, setDue, description, setDescription, phase, setPhase, blocker, setBlocker, comment, setComment, busy, success, setSuccess, retry, setRetry, save, task, owner, owners, remove,
  };
}
