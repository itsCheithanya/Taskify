import { useEffect, useState } from "react";
import type { Api } from "../api/client";
import type { Workspace } from "../models/types";
import { message } from "./message";

export function useProfileEditor(workspace: Workspace, api: Api, onSaved: () => Promise<void>) {
  const saved = workspace.user.phone ?? "";
  const [phone, setPhone] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useEffect(() => setPhone(saved), [saved]);
  async function save() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api("/profile", "PUT", { phone: phone.trim() || null });
      await onSaved();
      setSuccess(phone.trim() ? "Phone number saved." : "Phone number removed.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return { phone, setPhone, busy, error, success, changed: phone.trim() !== saved, save };
}
