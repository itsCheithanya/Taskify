import { useState } from "react";
import type { Api } from "../api/client";
import type { Project } from "../models/types";
import { message } from "./message";

export function useProjectEditor(project: Project, api: Api, onSaved: () => Promise<void>, onDeleted: () => Promise<void>, onClose: () => void) {
  const [name, setName] = useState(project.name);
  const [due, setDue] = useState(project.due_date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = name.trim() !== project.name || due !== project.due_date;
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api(`/projects/${encodeURIComponent(project.id)}`, "PATCH", {
        name: name.trim(),
        due_date: due,
      });
      await onSaved();
      onClose();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    await api(`/projects/${encodeURIComponent(project.id)}`, "DELETE");
    await onDeleted();
  }
  return {
    name, setName, due, setDue, busy, error, changed, save, remove,
  };
}
