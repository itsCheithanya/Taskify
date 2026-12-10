import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Linking, ScrollView } from "react-native";
import { ApiError, request, tokenStore } from "../api/client";
import type { Api } from "../api/client";
import type { Filter, MoveTask, Notice, Phase, Workspace } from "../models/types";
import { homeTab } from "../models/navigation";
import type { Tab } from "../models/navigation";
import { prefsInput } from "../models/preferences";
import { useTaskReminders } from "./useTaskReminders";

export function useWorkspace() {
  const [token, setToken] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [tab, setTab] = useState<Tab>("Overview");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState("All");
  const [taskFilter, setTaskFilter] = useState<Filter>("All");
  const [snapshotFilter, setSnapshotFilter] = useState<Filter | null>(null);
  const [snapshotQuery, setSnapshotQuery] = useState("");
  const [snapshotPeople, setSnapshotPeople] = useState<string[]>([]);
  const [editProject, setEditProject] = useState(false);
  const [create, setCreate] = useState(false);
  const [createPhase, setCreatePhase] = useState<Phase>("Not started");
  const [preferences, setPreferences] = useState(false);
  const [account, setAccount] = useState(false);
  const [teamFocus, setTeamFocus] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refreshId = useRef(0);
  const pendingLink = useRef<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const initialized = useRef(false);
  const activeToken = useRef(token);
  activeToken.current = token;

  const clearSession = useCallback(async (reason: string) => {
    refreshId.current++;
    setWorkspace(null);
    setNotices([]);
    setToken(null);
    setTaskId(null);
    setProjectId(null);
    setCreate(false);
    setPreferences(false);
    setAccount(false);
    setTeamFocus(undefined);
    setSnapshotFilter(null);
    setOffline(false);
    setError("");
    setNotice(reason);
    initialized.current = false;
    await tokenStore.clear();
    await tokenStore.clearBase();
  }, []);
  const api: Api = useCallback(
    async <T,>(path: string, method = "GET", data?: unknown, signal?: AbortSignal) => {
      try {
        return await request<T>(path, token, method, data, signal);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await clearSession(e.message);
        if (e instanceof ApiError && e.status === 0) {
          setOffline(true);
          setError(e.message);
        }
        throw e;
      }
    },
    [token, clearSession],
  );
  const refresh = useCallback(async () => {
    if (!token) return;
    const id = ++refreshId.current;
    setLoading(true);
    try {
      const [next, inbox] = await Promise.all([
        api<Workspace>("/workspace"),
        api<{ notifications: Notice[] }>("/inbox"),
      ]);
      if (id !== refreshId.current) return;
      setWorkspace(next);
      setNotices(inbox.notifications);
      setOffline(false);
      setError("");
      setProjectId((current) =>
        current && !next.projects.some((p) => p.id === current) ? null : current,
      );
      setTaskId((current) =>
        current && !next.tasks.some((t) => t.id === current) ? null : current,
      );
      if (!initialized.current) {
        initialized.current = true;
        setTab(homeTab);
        setProjectFilter(next.preferences.project_filter);
        setTaskFilter(next.preferences.task_filter as Filter);
        if (pendingLink.current) {
          setTaskId(pendingLink.current);
          pendingLink.current = null;
        }
      }
    } catch (e) {
      if (id !== refreshId.current) return;
      setOffline(true);
      setError(e instanceof Error ? e.message : "Could not load workspace. Please retry.");
    } finally {
      if (id === refreshId.current) setLoading(false);
    }
  }, [token, api]);
  const moveTask: MoveTask = async (task, phase, blocker) => {
    try {
      await api(`/tasks/${task.id}`, "PATCH", { phase, blocker, version: task.version });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) await refresh();
      throw error;
    }
    await refresh();
  };
  const [showAddDelegate, setShowAddDelegate] = useState(false);
  const [delegateBusy, setDelegateBusy] = useState(false);
  const [delegateIdentity, setDelegateIdentity] = useState("");
  const [delegateError, setDelegateError] = useState("");
  const [accessIdentity, setAccessIdentity] = useState("");
  const [reportingEmail, setReportingEmail] = useState("");
  const [reportingError, setReportingError] = useState("");
  const [reportingBusy, setReportingBusy] = useState(false);
  async function changeReporting(path: string, method: "POST" | "DELETE", body?: object) {
    setReportingBusy(true);
    setReportingError("");
    try {
      await api(path, method, body);
      if (path === "/reporting/requests") setReportingEmail("");
      await refresh();
    } catch (e) {
      setReportingError(e instanceof Error ? e.message : "Could not update reporting relationship. Please retry.");
    } finally {
      setReportingBusy(false);
    }
  }
  async function requestAccess() {
    setDelegateBusy(true);
    setDelegateError("");
    try {
      await api("/delegates/access-requests", "POST", { identity: accessIdentity });
      setAccessIdentity("");
      await refresh();
    } catch (e) {
      setDelegateError(e instanceof Error ? e.message : "Could not request access. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  async function respondAccess(personId: string, accept: boolean) {
    setDelegateBusy(true);
    setDelegateError("");
    try {
      await api(`/delegates/access-requests/${personId}`, "POST", { accept });
      await refresh();
    } catch (e) {
      setDelegateError(e instanceof Error ? e.message : "Could not respond to request. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  async function cancelAccess(personId: string) {
    setDelegateBusy(true);
    setDelegateError("");
    try {
      await api(`/delegates/access-requests/${personId}`, "DELETE");
      await refresh();
    } catch (e) {
      setDelegateError(e instanceof Error ? e.message : "Could not cancel request. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  async function addDelegate() {
    setDelegateBusy(true);
    setDelegateError("");
    try {
      await api("/delegates", "POST", { identity: delegateIdentity });
      setDelegateIdentity("");
      setShowAddDelegate(false);
      await refresh();
    } catch (e) {
      setDelegateError(e instanceof Error ? e.message : "Could not send request. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  async function respondDelegate(personId: string, accept: boolean) {
    setDelegateBusy(true);
    setDelegateError("");
    try {
      await api(`/delegates/requests/${personId}`, "POST", { accept });
      await refresh();
    } catch (e) {
      setDelegateError(e instanceof Error ? e.message : "Could not respond to request. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  async function removeDelegate(personId: string) {
    setDelegateBusy(true);
    try {
      await api(`/delegates/${personId}`, "DELETE");
      await refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not revoke delegate access. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  async function cancelDelegateRequest(personId: string) {
    setDelegateBusy(true);
    setDelegateError("");
    try {
      await api(`/delegates/requests/${personId}`, "DELETE");
      await refresh();
    } catch (e) {
      setDelegateError(e instanceof Error ? e.message : "Could not cancel request. Please retry.");
    } finally {
      setDelegateBusy(false);
    }
  }
  function openCreate(phase: Phase = "Not started") {
    setCreatePhase(phase);
    setCreate(true);
  }
  const [impersonateBusy, setImpersonateBusy] = useState(false);
  async function startImpersonate(personId: string) {
    setImpersonateBusy(true);
    try {
      const current = token;
      const result = await api<{ token: string }>("/impersonate", "POST", { personId });
      if (current) await tokenStore.setBase(current);
      await tokenStore.set(result.token);
      setAccount(false);
      setProjectId(null);
      setTaskId(null);
      setCreate(false);
      setTeamFocus(undefined);
      setSnapshotFilter(null);
      initialized.current = false;
      setTab("Overview");
      setToken(result.token);
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "Could not switch to that workspace. Please retry.",
      );
    } finally {
      setImpersonateBusy(false);
    }
  }
  async function stopImpersonate() {
    setImpersonateBusy(true);
    try {
      try {
        await api("/logout", "POST");
      } catch {
        // The impersonation token may already be invalid; still restore the real identity below.
      }
      const base = await tokenStore.getBase();
      await tokenStore.clearBase();
      setAccount(false);
      setProjectId(null);
      setTaskId(null);
      setCreate(false);
      setTeamFocus(undefined);
      setSnapshotFilter(null);
      initialized.current = false;
      setTab("Overview");
      if (base) {
        await tokenStore.set(base);
        setToken(base);
      } else {
        await clearSession("");
      }
    } finally {
      setImpersonateBusy(false);
    }
  }
  useEffect(() => {
    tokenStore
      .get()
      .then((saved) => {
        setToken(saved);
      })
      .catch((e) =>
        setNotice(
          `Could not restore sign-in: ${e instanceof Error ? e.message : "storage unavailable"}`,
        ),
      )
      .finally(() => setBooting(false));
  }, []);
  useEffect(() => {
    if (token) void refresh();
  }, [token, refresh]);
  useEffect(() => {
    if (!token) return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 60_000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [token, refresh]);
  useEffect(() => {
    const open = (url: string) => {
      const match = url.match(/(?:task\/)([^?#/]+)/);
      if (!match?.[1]) return;
      const id = decodeURIComponent(match[1]);
      if (activeToken.current) setTaskId(id);
      else pendingLink.current = id;
    };
    Linking.getInitialURL()
      .then((url) => {
        if (url) open(url);
      })
      .catch((e) => setNotice(`Could not open link: ${String(e)}`));
    const sub = Linking.addEventListener("url", ({ url }) => open(url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (taskId) {
        setTaskId(null);
        return true;
      }
      if (projectId) {
        setProjectId(null);
        return true;
      }
      if (workspace && tab !== homeTab) {
        setTab(homeTab);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [taskId, projectId, tab, workspace]);
  function navigate(next: Tab) {
    setProjectId(null);
    setTab(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function openProject(id: string) {
    setProjectId(id);
    setTab("Projects");
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  async function saveFilter(kind: "project" | "task", value: string) {
    if (!workspace) return;
    const input = {
      ...prefsInput(workspace.preferences),
      ...(kind === "project" ? { project_filter: value } : { task_filter: value }),
    };
    try {
      await api("/preferences", "PUT", input);
      setWorkspace((current) =>
        current
          ? {
              ...current,
              preferences: {
                ...current.preferences,
                project_filter: input.project_filter,
                task_filter: input.task_filter,
              },
            }
          : current,
      );
    } catch (e) {
      setNotice(
        `Filter changed for this session, but could not be saved: ${e instanceof Error ? e.message : "Please retry."}`,
      );
    }
  }
  const updateProjectFilter = (f: string) => {
    setProjectFilter(f);
    void saveFilter("project", f);
  };
  const updateTaskFilter = (f: Filter) => {
    setTaskFilter(f);
    void saveFilter("task", f);
  };
  async function openNotice(n: Notice) {
    try {
      await api(`/inbox/${n.id}`, "PATCH");
      setNotices((current) =>
        current.map((item) =>
          item.id === n.id ? { ...item, read_at: new Date().toISOString() } : item,
        ),
      );
      openProject(n.project_id);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not open this update. Retry.");
    }
  }
  const { notificationsGranted } = useTaskReminders(workspace, token, api, (id) => {
    if (activeToken.current) setTaskId(id);
    else pendingLink.current = id;
  });
  async function signIn(next: string) {
    await tokenStore.set(next);
    setNotice("");
    setToken(next);
  }

  async function changeProjectPhase(id: string, phase: Workspace["projects"][number]["phase"]) {
    await api(`/projects/${id}`, "PATCH", { phase });
    await refresh();
  }

  async function signOut() {
    if (workspace?.impersonating) {
      await stopImpersonate();
      return;
    }
    try {
      await api("/logout", "POST");
      await clearSession("");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not sign out. Retry when connected.");
      setAccount(false);
    }
  }
  return {
    token, booting, workspace, notices, tab, projectId, setProjectId, taskId, setTaskId, projectFilter, taskFilter, snapshotFilter, setSnapshotFilter, snapshotQuery, setSnapshotQuery, snapshotPeople, setSnapshotPeople, editProject, setEditProject, create, setCreate, createPhase, preferences, setPreferences, account, setAccount, teamFocus, setTeamFocus, loading, offline, error, notice, setNotice, scroll, clearSession, api, refresh, moveTask, showAddDelegate, setShowAddDelegate, delegateBusy, delegateIdentity, setDelegateIdentity, delegateError, accessIdentity, setAccessIdentity, reportingEmail, setReportingEmail, reportingError, reportingBusy, changeReporting, requestAccess, respondAccess, cancelAccess, addDelegate, respondDelegate, removeDelegate, cancelDelegateRequest, openCreate, impersonateBusy, startImpersonate, stopImpersonate, navigate, openProject, updateProjectFilter, updateTaskFilter, openNotice, signIn, signOut, changeProjectPhase, notificationsGranted,
  };
}
