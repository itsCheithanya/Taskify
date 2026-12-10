import { useState } from "react";
import { request } from "../api/client";
import type { Person } from "../models/types";

export function useLogin(onLogin: (token: string) => Promise<void>) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [team, setTeam] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (signup) {
        if (password.length < 12) throw new Error("Use a password with at least 12 characters.");
        if (password !== confirmPassword) throw new Error("Passwords do not match.");
        await request<{ ok: boolean }>("/signup", null, "POST", {
          name, email: email.trim(), password, title, team,
          ...(phone.trim() ? { phone: phone.trim() } : {}),
        });
        setSignup(false);
        setPassword("");
        setConfirmPassword("");
        setCreated(true);
        return;
      }
      const result = await request<{ token: string; user: Person }>("/login", null, "POST", {
        email: email.trim(),
        password,
      });
      await onLogin(result.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The request failed. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return {
    email, setEmail, password, setPassword, signup, setSignup, name, setName, title, setTitle, team, setTeam, phone, setPhone, confirmPassword, setConfirmPassword, created, setCreated, busy, error, setError, submit,
  };
}
