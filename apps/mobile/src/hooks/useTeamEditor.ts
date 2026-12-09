import { useState } from "react";
import type { Api } from "../api/client";
import type { Team, Workspace } from "../models/types";
import { message } from "./message";

export function useTeamEditor(team: Team | null, data: Workspace, api: Api, onSaved: (deleted?: boolean) => Promise<void>) {
  const [name, setName] = useState(team?.name ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(team?.member_ids ?? [data.user.id]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const search = query.trim().toLowerCase();
  const people = data.people.filter((p) =>
    `${p.name} ${p.title} ${p.team}`.toLowerCase().includes(search),
  );
  const toggle = (id: string) =>
    setMemberIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  async function save() {
    setBusy(true);
    setError("");
    try {
      const body = { name: name.trim(), member_ids: memberIds };
      if (team) await api(`/teams/${encodeURIComponent(team.id)}`, "PATCH", body);
      else await api("/teams", "POST", body);
      await onSaved();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!team) return;
    await api(`/teams/${encodeURIComponent(team.id)}`, "DELETE");
    await onSaved(true);
  }
  return {
    name, setName, memberIds, query, setQuery, busy, error, people, toggle, save, remove,
  };
}
