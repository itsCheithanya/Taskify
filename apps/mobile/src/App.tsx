import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  KeyboardAvoidingView,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { ApiError, request, tokenStore } from "./api";
import type { Filter, Notice, Person, Phase, Workspace } from "./types";
import { Action, Avatar, ErrorBox, Field, Icon, IconButton, Sheet, c, s } from "./ui";
import { Inbox, MyWork, Overview, ProjectDetail, Projects, Teams } from "./screens";
import { KanbanBoard } from "./KanbanBoard";
import type { MoveTask } from "./KanbanBoard";
import { boardPeople, filterByOwners, filterTasks } from "./board-model";
import { PeopleFilter } from "./PeopleFilter";
import { Chip, Empty, Search } from "./ui";
import { CreateSheet, PreferencesSheet, ProjectSheet, TaskSheet, prefsInput } from "./forms";
import type { Api } from "./forms";

import { homeTab, tabs } from "./navigation";
import type { Tab } from "./navigation";
const tabIcons = {
  Overview: "grid-outline",
  "My work": "checkmark-circle-outline",
  Projects: "briefcase-outline",
  Teams: "git-network-outline",
  Inbox: "file-tray-outline",
} as const;
function Logo({ small = false }: { small?: boolean }) {
  return (
    <View style={[s.row, { gap: 10 }]}>
      <View
        style={{
          width: small ? 32 : 39,
          height: small ? 32 : 39,
          borderRadius: 12,
          backgroundColor: c.green,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: small ? 18 : 23,
            height: small ? 18 : 23,
            borderRadius: 20,
            borderWidth: 2,
            borderColor: c.white,
            transform: [{ rotate: "-30deg" }, { scaleX: 0.73 }],
          }}
        />
        <View
          style={{
            position: "absolute",
            right: small ? 6 : 8,
            top: small ? 7 : 9,
            width: 5,
            height: 5,
            borderRadius: 3,
            backgroundColor: "#B5D9C6",
          }}
        />
      </View>
      <Text
        style={{ color: c.ink, fontWeight: "700", fontSize: small ? 26 : 32, letterSpacing: -1.5 }}
      >
        orbit
      </Text>
    </View>
  );
}
function Login({ onLogin, notice }: { onLogin: (token: string) => Promise<void>; notice: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [team, setTeam] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { width } = useWindowDimensions();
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
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          padding: 26,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: width > 900 ? 940 : 430,
            flexDirection: width > 900 ? "row" : "column",
            borderRadius: 26,
            overflow: "hidden",
            backgroundColor: c.white,
            borderWidth: 1,
            borderColor: c.line,
          }}
        >
          {width > 900 && (
            <View
              style={{
                flex: 1,
                backgroundColor: c.dark,
                padding: 40,
                justifyContent: "space-between",
                minHeight: 610,
              }}
            >
              <View style={{ gap: 25 }}>
                <Icon name="planet-outline" color="#A1CBB7" size={40} />
                <Text
                  style={{
                    color: c.white,
                    fontSize: 43,
                    lineHeight: 49,
                    fontWeight: "600",
                    letterSpacing: -1.5,
                  }}
                >
                  The signal.{"\n"}Not the noise.
                </Text>
                <Text style={{ color: "#CEE0D5", fontSize: 16, lineHeight: 26 }}>
                  A calm workspace for your projects, your people, and the work that matters.
                </Text>
              </View>
              <View style={{ gap: 18 }}>
                {[
                  ["layers-outline", "One clear picture of progress"],
                  ["git-network-outline", "Clarity at every level"],
                  ["shield-checkmark-outline", "Private by reporting branch"],
                ].map(([icon, text]) => (
                  <View key={text} style={s.row}>
                    <Icon name={icon as "layers-outline"} size={19} color="#A1CBB7" />
                    <Text style={{ color: "#E0EBE4", fontSize: 13 }}>{text}</Text>
                  </View>
                ))}
              </View>
              <Text style={{ color: "#9EBDAD", fontSize: 11, letterSpacing: 2 }}>
                NORTHSTAR / TEAM WORKSPACE
              </Text>
            </View>
          )}
          <View style={{ flex: 1, padding: width > 900 ? 38 : 26, gap: 22 }}>
            <Logo />
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="header" style={[s.title, { marginTop: 16 }]}>
                {signup ? "Create your account." : "Welcome back."}
              </Text>
              <Text style={s.muted}>
                {signup
                  ? "Create an account to join your workspace."
                  : "A little focus goes a long way. Sign in to your workspace."}
              </Text>
            </View>
            {!!notice && (
              <Text accessibilityRole="alert" style={{ color: c.amber, lineHeight: 21 }}>
                {notice}
              </Text>
            )}
            {created && !signup && (
              <Text accessibilityRole="alert" style={{ color: c.green, lineHeight: 21 }}>
                Account created. Sign in with your email and password.
              </Text>
            )}
            {signup && (
              <Field label="Full name" value={name} onChange={setName} placeholder="Your name" />
            )}
            <Field
              label={signup ? "Email" : "Email or username"}
              value={email}
              onChange={setEmail}
              placeholder={signup ? "you@example.com" : "Username or email"}
              keyboardType="email-address"
            />
            {signup && (
              <>
                <Field label="Job title" value={title} onChange={setTitle} placeholder="Your job title" />
                <Field label="Team" value={team} onChange={setTeam} placeholder="Your team" />
              </>
            )}
            <Field
              label="Password"
              value={password}
              onChange={setPassword}
              placeholder={signup ? "At least 12 characters" : "Your password"}
              secure
            />
            {signup && (
              <>
                <Field label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} secure />
              </>
            )}
            {!!error && <ErrorBox message={error} />}
            <Action
              busy={busy}
              disabled={!email.trim() || !password || (signup && (!name.trim() || !title.trim() || !team.trim() || !confirmPassword))}
              onPress={() => {
                void submit();
              }}
            >
              {signup ? "Create account" : "Sign in to Orbit"}
            </Action>
            <Action secondary disabled={busy} onPress={() => {
              setSignup(!signup);
              setError("");
              setCreated(false);
              setPassword("");
              setConfirmPassword("");
            }}>
              {signup ? "Back to sign in" : "Create an account"}
            </Action>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
function Orbit() {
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
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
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
    async <T,>(path: string, method = "GET", data?: unknown) => {
      try {
        return await request<T>(path, token, method, data);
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
  if (booting)
    return (
      <View style={styles.center}>
        <ActivityIndicator color={c.green} />
        <Text style={s.muted}>Opening Orbit...</Text>
      </View>
    );
  if (!token)
    return (
      <Login
        notice={notice}
        onLogin={async (next) => {
          await tokenStore.set(next);
          setNotice("");
          setToken(next);
        }}
      />
    );
  if (!workspace)
    return (
      <View style={[styles.center, { padding: 28 }]}>
        <Logo />
        <Text style={s.body}>
          {error ? "Your workspace could not be loaded." : "Bringing your work into focus..."}
        </Text>
        {error ? (
          <ErrorBox
            message={error}
            retry={() => {
              void refresh();
            }}
          />
        ) : (
          <ActivityIndicator color={c.green} />
        )}
        <Action
          secondary
          onPress={() => {
            void clearSession("");
          }}
        >
          Back to sign in
        </Action>
      </View>
    );
  const unread = notices.filter((n) => !n.read_at).length;
  const selectedProject = workspace.projects.find((p) => p.id === projectId);
  const nav = (desktop: boolean) => (
    <View
      accessibilityRole="tablist"
      style={desktop ? { gap: 8 } : { flexDirection: "row", flex: 1 }}
    >
      {tabs.map((t) => (
        <Pressable
          key={t}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === t }}
          aria-selected={tab === t}
          accessibilityLabel={`${t}${t === "Inbox" && unread ? `, ${unread} unread groups` : ""}`}
          onPress={() => navigate(t)}
          style={({ pressed }) =>
            desktop
              ? [
                  s.row,
                  {
                    minHeight: 50,
                    borderRadius: 11,
                    paddingHorizontal: 16,
                    backgroundColor: tab === t ? c.mint : pressed ? "#EFF3F1" : "transparent",
                    gap: 13,
                  },
                ]
              : {
                  flex: 1,
                  minHeight: 66,
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 6,
                  borderTopWidth: 3,
                  borderTopColor: tab === t ? c.green : "transparent",
                  backgroundColor: pressed ? c.mint : c.white,
                }
          }
        >
          <View>
            <Icon
              name={tabIcons[t]}
              color={tab === t ? c.green : c.muted}
              size={desktop ? 20 : 22}
            />
            {t === "Inbox" && unread > 0 && (
              <View
                style={{
                  position: "absolute",
                  right: -6,
                  top: -4,
                  width: 8,
                  height: 8,
                  borderRadius: 5,
                  backgroundColor: c.blue,
                  borderWidth: 1,
                  borderColor: c.white,
                }}
              />
            )}
          </View>
          <Text
            style={{
              fontSize: desktop ? 14 : 11,
              fontWeight: tab === t ? "700" : "500",
              color: tab === t ? c.green : c.muted,
            }}
          >
            {t}
          </Text>
          {desktop && t === "Inbox" && unread > 0 && (
            <Text
              style={{
                marginLeft: "auto",
                color: c.green,
                backgroundColor: "#DCEBE2",
                paddingHorizontal: 7,
                borderRadius: 5,
                fontSize: 11,
              }}
            >
              {unread}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, flexDirection: "row" }}>
      {wide && (
        <View
          style={{
            width: 230,
            backgroundColor: c.white,
            borderRightWidth: 1,
            borderColor: c.line,
            padding: 22,
            paddingBottom: Math.max(insets.bottom, 24),
            gap: 40,
          }}
        >
          <Logo small />
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontSize: 10,
                fontWeight: "700",
                color: c.muted,
                letterSpacing: 1.8,
                marginLeft: 16,
                marginBottom: 8,
              }}
            >
              WORKSPACE
            </Text>
            {nav(true)}
          </View>
          <Action onPress={() => openCreate()}>+ Create work</Action>
          <View style={{ flex: 1 }} />
          <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 20, gap: 14 }}>
            <View style={s.row}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  backgroundColor: c.mint,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="business-outline" size={17} color={c.green} />
              </View>
              <View>
                <Text style={s.label}>Orbit</Text>
                <Text style={{ fontSize: 11, color: c.muted }}>A little more focus.</Text>
              </View>
            </View>
            <Text style={{ fontSize: 10, color: c.muted, letterSpacing: 1.4 }}>
              ORBIT / MADE FOR CLARITY
            </Text>
          </View>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View
          style={[
            s.between,
            {
              paddingHorizontal: wide ? 34 : 24,
              paddingVertical: 13,
              backgroundColor: c.white,
              borderBottomWidth: 1,
              borderColor: c.line,
            },
          ]}
        >
          {wide ? (
            <View style={s.row}>
              <Text style={s.muted}>Workspace</Text>
              <Icon name="chevron-forward" size={13} />
              <Text style={s.label}>{projectId ? "Project details" : tab}</Text>
            </View>
          ) : (
            <Logo small />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Account and sign out${workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length ? `, ${workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length} pending requests` : ""}`}
            onPress={() => { setAccount(true); void refresh(); }}
            style={[
              s.row,
              {
                minHeight: 48,
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: 25,
                paddingLeft: 7,
                paddingRight: 13,
                gap: 8,
              },
            ]}
          >
            <Avatar name={workspace.user.name} size={28} />
            <Text style={[s.label, { fontSize: 12 }]}>Orbit user</Text>
            {workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length > 0 && (
              <Text style={[s.label, { color: c.purple }]}>{workspace.delegation.incomingRequests.length + workspace.delegation.incomingAccessRequests.length + workspace.reporting.incomingRequests.length}</Text>
            )}
            {workspace.impersonating && <Icon name="eye-outline" size={14} color={c.purple} />}
            <Icon name="chevron-down" size={13} />
          </Pressable>
        </View>
        {workspace.impersonating && (
          <View
            accessibilityRole="alert"
            style={[
              s.between,
              { backgroundColor: c.purpleBg, paddingHorizontal: 22, paddingVertical: 12, gap: 10 },
            ]}
          >
            <View style={[s.row, { flex: 1, flexWrap: "wrap" }]}>
              <Icon name="eye-outline" size={16} color={c.purple} />
              <Text style={{ color: c.purple, fontSize: 13, flex: 1 }}>
                Viewing {workspace.user.name}'s workspace as {workspace.actualUser.name}'s delegate.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={impersonateBusy}
              onPress={() => {
                void stopImpersonate();
              }}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: c.purple, fontWeight: "700" }}>Stop</Text>
            </Pressable>
          </View>
        )}
        {offline && (
          <View
            accessibilityRole="alert"
            style={{
              backgroundColor: c.amberBg,
              paddingHorizontal: 22,
              paddingVertical: 12,
              gap: 5,
            }}
          >
            <Text style={{ color: c.amber, fontSize: 13, fontWeight: "600" }}>
              Connection unavailable / changes disabled
            </Text>
            <Text style={{ color: c.amber, fontSize: 12 }}>
              Showing last authorized data from {new Date(workspace.updatedAt).toLocaleTimeString()}
              . {error}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void refresh();
              }}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: c.amber, fontWeight: "700" }}>Retry connection</Text>
            </Pressable>
          </View>
        )}
        {!!notice && (
          <View
            accessibilityRole="alert"
            style={[s.between, { padding: 14, backgroundColor: c.amberBg }]}
          >
            <Text style={{ color: c.amber, flex: 1, fontSize: 13 }}>{notice}</Text>
            <IconButton name="close-outline" label="Dismiss notice" onPress={() => setNotice("")} />
          </View>
        )}
        <ScrollView
          ref={scroll}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => {
                void refresh();
              }}
              tintColor={c.green}
            />
          }
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: wide ? 34 : 24,
            paddingBottom: 36,
            alignItems: "center",
          }}
        >
          <View style={{ width: "100%", maxWidth: 1120 }}>
            {selectedProject ? (
              <ProjectDetail
                key={selectedProject.id}
                project={selectedProject}
                data={workspace}
                onBack={() => setProjectId(null)}
                onTask={setTaskId}
                onCreate={openCreate}
                onMove={moveTask}
                offline={offline}
                onRetry={refresh}
                onPhase={async (phase) => {
                  await api(`/projects/${selectedProject.id}`, "PATCH", { phase });
                  await refresh();
                }}
                onEdit={() => setEditProject(true)}
              />
            ) : tab === "Overview" ? (
              <Overview
                data={workspace}
                onProjects={(f) => {
                  updateProjectFilter(f);
                  navigate("Projects");
                }}
                onTasks={(f) => {
                  setSnapshotFilter(f);
                  setSnapshotQuery("");
                  setSnapshotPeople([]);
                }}
                onTeam={(id) => {
                  setTeamFocus(id);
                  navigate("Teams");
                }}
                onProject={openProject}
              />
            ) : tab === "Projects" ? (
              <Projects
                data={workspace}
                filter={projectFilter}
                setFilter={updateProjectFilter}
                onProject={openProject}
                onCreate={() => openCreate()}
              />
            ) : tab === "Teams" ? (
              <Teams
                key={teamFocus ?? workspace.user.id}
                data={workspace}
                onTask={setTaskId}
                initialFocus={teamFocus}
                api={api}
                offline={offline}
                onSaved={refresh}
                onMove={moveTask}
              />
            ) : tab === "Inbox" ? (
              <Inbox
                data={workspace}
                notices={notices}
                onOpen={(n) => {
                  void openNotice(n);
                }}
                onPreferences={() => setPreferences(true)}
              />
            ) : (
              <MyWork
                data={workspace}
                onCreate={() => openCreate()}
                filter={taskFilter}
                setFilter={updateTaskFilter}
                onTask={setTaskId}
                onMove={moveTask}
                offline={offline}
                onRetry={refresh}
              />
            )}
            <View style={[s.row, { justifyContent: "center", marginTop: 32, gap: 6 }]}>
              <Icon name="sync-outline" size={12} />
              <Text style={{ fontSize: 11, color: c.muted }}>
                Updated{" "}
                {new Date(workspace.updatedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                / Your reporting scope
              </Text>
            </View>
          </View>
        </ScrollView>
        {!wide && (
          <View
            style={{
              flexDirection: "row",
              paddingBottom: insets.bottom,
              backgroundColor: c.white,
              borderTopWidth: 1,
              borderColor: c.line,
            }}
          >
            {nav(false)}
          </View>
        )}
      </View>
      {taskId && (
        <TaskSheet
          key={taskId}
          taskId={taskId}
          workspace={workspace}
          api={api}
          offline={offline}
          onClose={() => setTaskId(null)}
          onSaved={refresh}
          onDeleted={async () => {
            setTaskId(null);
            await refresh();
            setNotice("Task deleted.");
          }}
        />
      )}
      {editProject && selectedProject && (
        <ProjectSheet
          key={selectedProject.id}
          project={selectedProject}
          taskCount={workspace.tasks.filter((t) => t.project_id === selectedProject.id).length}
          api={api}
          offline={offline}
          onClose={() => setEditProject(false)}
          onSaved={async () => {
            await refresh();
            setNotice("Project updated.");
          }}
          onDeleted={async () => {
            setEditProject(false);
            setProjectId(null);
            await refresh();
            setNotice("Project deleted.");
          }}
        />
      )}
      {snapshotFilter && !taskId && (
        <Sheet title="Tasks in focus" onClose={() => setSnapshotFilter(null)}>
          <Text style={s.muted}>
            Your reporting scope / Live task totals
          </Text>
          <Search
            value={snapshotQuery}
            onChange={setSnapshotQuery}
            placeholder="Find a task or owner"
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {(["All", "Done", "In progress", "Not started", "Blocked", "Overdue"] as Filter[]).map(
              (f) => (
                <Chip
                  key={f}
                  title={f}
                  active={snapshotFilter === f}
                  onPress={() => setSnapshotFilter(f)}
                />
              ),
            )}
          </ScrollView>
          <PeopleFilter
            entries={boardPeople(filterTasks(workspace.tasks, snapshotFilter, snapshotQuery), workspace.people)}
            selected={snapshotPeople}
            onChange={setSnapshotPeople}
            teams={workspace.teams}
            userId={workspace.user.id}
          />
          <KanbanBoard
            tasks={filterByOwners(
              filterTasks(workspace.tasks, snapshotFilter, snapshotQuery),
              snapshotPeople,
            )}
            onTask={setTaskId}
            onMove={moveTask}
            offline={offline}
            onRetry={refresh}
            focusPhase={
              snapshotFilter === "All" || snapshotFilter === "Overdue" ? undefined : snapshotFilter
            }
          />
        </Sheet>
      )}
      {create && (
        <CreateSheet
          workspace={workspace}
          initialProject={projectId}
          initialPhase={createPhase}
          api={api}
          offline={offline}
          onClose={() => setCreate(false)}
          onRetry={refresh}
          onSaved={async () => {
            await refresh();
            setNotice("Work created successfully.");
          }}
        />
      )}
      {preferences && (
        <PreferencesSheet
          workspace={workspace}
          api={api}
          offline={offline}
          onClose={() => setPreferences(false)}
          onSaved={refresh}
        />
      )}
      {account && (
        <Sheet title="Your workspace" onClose={() => setAccount(false)}>
          <View style={s.row}>
            <Avatar name={workspace.user.name} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={s.h2}>{workspace.user.name}</Text>
              <Text style={s.muted}>{workspace.user.title}</Text>
            </View>
          </View>
          <Text style={s.body}>{workspace.user.email}</Text>
          <Text style={s.muted}>
            Orbit user
            {workspace.user.username ? ` / ${workspace.user.username}` : ""}
          </Text>
          <View style={[s.row, { padding: 15, backgroundColor: c.mint, borderRadius: 12 }]}>
            <Icon name="shield-checkmark-outline" color={c.green} />
            <Text style={[s.muted, { flex: 1, color: c.green }]}>
              Your own assignments and reporting descendants. Other branches remain private.
            </Text>
          </View>
          {!workspace.impersonating && (
            <View style={{ gap: 10 }}>
              <Text style={s.label}>Reports to</Text>
              <Text style={s.muted}>Invite existing users by email. After they accept, they can see and manage work in your reporting scope. This does not grant impersonation access.</Text>
              <Field label="Manager's email" value={reportingEmail} onChange={setReportingEmail} placeholder="Enter an account email" />
              <Action secondary disabled={reportingBusy || !reportingEmail.trim()} onPress={() => { void changeReporting("/reporting/requests", "POST", { email: reportingEmail }); }}>Invite reporting manager</Action>
              {workspace.reporting.outgoingRequests.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Awaiting acceptance: {person.name} ({person.email})</Text>
                  <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/requests/${person.id}`, "DELETE"); }}>Cancel</Action>
                </View>
              ))}
              {workspace.reporting.managers.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Reports to: {person.name} ({person.email})</Text>
                  <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/links/${person.id}`, "DELETE"); }}>Remove</Action>
                </View>
              ))}
              {workspace.reporting.incomingRequests.map((person) => (
                <View key={person.id} style={[s.card, { gap: 8 }]}>
                  <Text style={s.label}>{person.name} ({person.email}) wants to report to you</Text>
                  <Text style={s.muted}>Accept to see and manage work in their reporting scope. You will not be able to impersonate them without separate permission.</Text>
                  <View style={s.row}>
                    <Action disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/requests/${person.id}`, "POST", { accept: true }); }}>Accept</Action>
                    <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/requests/${person.id}`, "POST", { accept: false }); }}>Decline</Action>
                  </View>
                </View>
              ))}
              {workspace.reporting.reports.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Reports to you: {person.name} ({person.email})</Text>
                  <Action secondary disabled={reportingBusy} onPress={() => { void changeReporting(`/reporting/links/${person.id}`, "DELETE"); }}>Remove</Action>
                </View>
              ))}
              {!!reportingError && <ErrorBox message={reportingError} />}
            </View>
          )}
          {!workspace.impersonating && (
            <View style={{ gap: 10 }}>
              <Text style={s.label}>View another user's tree</Text>
              <Text style={s.muted}>Request access by username or email. Once approved, select View to see their tree and workspace.</Text>
              <Field label="User's email or username" value={accessIdentity} onChange={setAccessIdentity} placeholder="Enter an account email or username" />
              <Action secondary disabled={delegateBusy || !accessIdentity.trim()} onPress={() => { void requestAccess(); }}>Request access</Action>
              {workspace.delegation.outgoingAccessRequests.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Awaiting approval: {person.name} ({person.email})</Text>
                  <Action secondary disabled={delegateBusy} onPress={() => { void cancelAccess(person.id); }}>Cancel</Action>
                </View>
              ))}
              {workspace.delegation.delegatedToMe.map((person) => (
                <View key={person.id} style={[s.card, s.row]}>
                  <Avatar name={person.name} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>{person.name}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>{person.email}</Text>
                  </View>
                  <Action
                    secondary
                    disabled={impersonateBusy}
                    onPress={() => {
                      void startImpersonate(person.id);
                    }}
                  >
                    View
                  </Action>
                </View>
              ))}
            </View>
          )}
          {!workspace.impersonating && (
            <View style={{ gap: 10 }}>
              {workspace.delegation.incomingAccessRequests.length > 0 && (
                <View style={{ gap: 10 }}>
                  <Text style={s.label}>Requests to view your workspace</Text>
                  {workspace.delegation.incomingAccessRequests.map((person) => (
                    <View key={person.id} style={[s.card, { gap: 8 }]}>
                      <Text style={s.label}>{person.name} ({person.email})</Text>
                      <Text style={s.muted}>Accept to allow this person to view and act in your workspace, including your reporting tree.</Text>
                      <View style={s.row}>
                        <Action disabled={delegateBusy} onPress={() => { void respondAccess(person.id, true); }}>Accept</Action>
                        <Action secondary disabled={delegateBusy} onPress={() => { void respondAccess(person.id, false); }}>Decline</Action>
                      </View>
                    </View>
                  ))}
                </View>
              )}
              {workspace.delegation.incomingRequests.length > 0 && (
                <View style={{ gap: 10 }}>
                  <Text style={s.label}>Requests to view another workspace</Text>
                  {workspace.delegation.incomingRequests.map((person) => (
                    <View key={person.id} style={[s.card, { gap: 8 }]}>
                      <Text style={s.label}>{person.name} ({person.email})</Text>
                      <Text style={s.muted}>Accept to view and act in their workspace on their behalf.</Text>
                      <View style={s.row}>
                        <Action disabled={delegateBusy} onPress={() => { void respondDelegate(person.id, true); }}>Accept</Action>
                        <Action secondary disabled={delegateBusy} onPress={() => { void respondDelegate(person.id, false); }}>Decline</Action>
                      </View>
                    </View>
                  ))}
                </View>
              )}
              <Text style={s.label}>People who can view your workspace for you</Text>
              <Text style={[s.muted, { fontSize: 12 }]}>
                Useful when you're too busy to check in, e.g. an assistant reviewing tasks on your
                behalf. They see and can act on exactly what you can see.
              </Text>
              {workspace.delegation.myDelegates.map((person) => (
                <View key={person.id} style={[s.card, s.row]}>
                  <Avatar name={person.name} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>{person.name}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>{person.email}</Text>
                  </View>
                  <IconButton
                    name="close-outline"
                    label={`Remove ${person.name}'s delegate access`}
                    onPress={() => {
                      void removeDelegate(person.id);
                    }}
                  />
                </View>
              ))}
              {!workspace.delegation.myDelegates.length && (
                <Text style={[s.muted, { fontSize: 12 }]}>No one has delegate access yet.</Text>
              )}
              {workspace.delegation.outgoingRequests.map((person) => (
                <View key={person.id} style={[s.row, { flexWrap: "wrap" }]}>
                  <Text style={[s.muted, { flex: 1 }]}>Awaiting acceptance: {person.name} ({person.email})</Text>
                  <Action secondary disabled={delegateBusy} onPress={() => { void cancelDelegateRequest(person.id); }}>Cancel</Action>
                </View>
              ))}
              {!!delegateError && <ErrorBox message={delegateError} />}
              {!showAddDelegate ? (
                <Action secondary onPress={() => setShowAddDelegate(true)}>
                  Add someone
                </Action>
              ) : (
                <View style={{ gap: 8 }}>
                  <Field label="Email or username" value={delegateIdentity} onChange={setDelegateIdentity} placeholder="Enter an account email or username" />
                  <Action disabled={delegateBusy || !delegateIdentity.trim()} onPress={() => { void addDelegate(); }}>Send request</Action>
                  <Action secondary onPress={() => setShowAddDelegate(false)}>
                    Close
                  </Action>
                </View>
              )}
            </View>
          )}
          <Action
            secondary
            onPress={() => {
              setAccount(false);
              setPreferences(true);
            }}
          >
            Notification preferences
          </Action>
          <Action
            onPress={() => {
              if (workspace.impersonating) {
                void stopImpersonate();
                return;
              }
              void (async () => {
                try {
                  await api("/logout", "POST");
                  await clearSession("");
                } catch (e) {
                  setNotice(
                    e instanceof Error ? e.message : "Could not sign out. Retry when connected.",
                  );
                  setAccount(false);
                }
              })();
            }}
          >
            {workspace.impersonating ? "Stop viewing on behalf" : "Sign out"}
          </Action>
        </Sheet>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: c.bg,
    justifyContent: "center",
    alignItems: "center",
    gap: 20,
  },
});
export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Orbit />
    </SafeAreaProvider>
  );
}
