import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Switch, Text, View } from "react-native";
import Constants from "expo-constants";
import type { Person, Phase, Preferences, Project, TaskDetail, Workspace } from "./types";
import {
  Action,
  Avatar,
  Badge,
  Chip,
  ConfirmDelete,
  ErrorBox,
  Field,
  Icon,
  LinkedText,
  Sheet,
  c,
  phaseMeta,
  s,
  shortDate,
} from "./ui";
import { ApiError } from "./api";
import DateField from "./DateField";
import { normalizeUrl, splitLinks } from "./links";

export type Api = <T>(path: string, method?: string, data?: unknown) => Promise<T>;
export type PrefsInput = Omit<Preferences, "push" | "urgent" | "muted_projects"> & {
  push: boolean;
  urgent: boolean;
  muted_projects: string[];
};
export function prefsInput(prefs: Preferences): PrefsInput {
  return {
    ...prefs,
    push: !!prefs.push,
    urgent: !!prefs.urgent,
    muted_projects: JSON.parse(prefs.muted_projects) as string[],
  };
}
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please retry.";

/** Multiline description with a guided "add link" helper; links render as tappable text. */
export function DescriptionField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const normalized = normalizeUrl(url);
  const links = splitLinks(value).filter((part) => part.url);
  function addLink() {
    if (!normalized) return;
    const separator = !value || value.endsWith("\n") ? "" : value.endsWith(" ") ? "" : "\n";
    onChange(`${value}${separator}${normalized}`);
    setUrl("");
    setAdding(false);
  }
  return (
    <View style={{ gap: 12 }}>
      <Field
        label="Description (optional)"
        value={value}
        onChange={onChange}
        multiline
        maxLength={5000}
        placeholder="Add context, acceptance criteria or paste a link..."
        hint="Links starting with https:// or www. become tappable."
      />
      {links.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={s.label}>Links in this description</Text>
          {links.map((link, index) => (
            <View key={`${link.url}-${index}`} style={[s.row, { gap: 8 }]}>
              <Icon name="link-outline" size={16} color={c.blue} />
              <LinkedText text={link.text} style={[s.muted, { flex: 1 }]} />
            </View>
          ))}
        </View>
      )}
      {adding ? (
        <View style={[s.card, { padding: 16, gap: 12 }]}>
          <Field
            label="Link address"
            value={url}
            onChange={setUrl}
            keyboardType="url"
            placeholder="https://example.com/spec"
          />
          {!!url.trim() && !normalized && (
            <Text style={{ color: c.red, fontSize: 13 }}>
              Enter a web address such as https://example.com.
            </Text>
          )}
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Action
                secondary
                onPress={() => {
                  setAdding(false);
                  setUrl("");
                }}
              >
                Cancel
              </Action>
            </View>
            <View style={{ flex: 1 }}>
              <Action disabled={!normalized} onPress={addLink}>
                Add link
              </Action>
            </View>
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAdding(true)}
          style={({ pressed }) => [s.row, { minHeight: 44, gap: 8, alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name="link-outline" size={18} color={c.green} />
          <Text style={[s.label, { color: c.green }]}>Add a link</Text>
        </Pressable>
      )}
    </View>
  );
}

export function TaskSheet({
  taskId,
  workspace,
  api,
  offline,
  onClose,
  onSaved,
  onDeleted,
}: {
  taskId: string;
  workspace: Workspace;
  api: Api;
  offline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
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
    setError("");
    api<TaskDetail>(`/tasks/${encodeURIComponent(taskId)}`)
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
  return (
    <Sheet
      title={editing ? "Edit task" : "Task details"}
      onClose={onClose}
      offline={offline}
      onRetry={() => {
        void onSaved();
      }}
    >
      {!detail && !error && (
        <View style={{ padding: 40 }}>
          <ActivityIndicator color={c.green} />
          <Text style={[s.muted, { textAlign: "center", marginTop: 12 }]}>Loading task...</Text>
        </View>
      )}
      {!!error && (
        <ErrorBox
          message={error}
          retry={
            !detail && error !== "This item is unavailable."
              ? () => setRetry((v) => v + 1)
              : undefined
          }
        />
      )}
      {!!success && (
        <Text accessibilityRole="alert" style={{ color: c.green, fontWeight: "600" }}>
          {success}
        </Text>
      )}
      {detail && task && (
        <>
          <Text style={{ fontSize: 11, letterSpacing: 1.3, color: c.muted }}>
            {workspace.projects.find((p) => p.id === task.project_id)?.name.toUpperCase()} /{" "}
            {owner?.team.toUpperCase()}
          </Text>
          <Text accessibilityRole="header" style={s.title}>
            {task.title}
          </Text>
          <Text style={s.muted}>
            {task.id} / {task.owner_id === workspace.user.id ? "Assigned to you" : owner?.name}
          </Text>
          {editing ? (
            <>
              <Field label="Task title" value={title} onChange={setTitle} placeholder="What needs to happen?" />
              <Text style={s.label}>Project</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {workspace.projects.map((project) => (
                  <Chip key={project.id} title={project.name} active={projectId === project.id}
                    onPress={() => {
                      setProjectId(project.id);
                      if (!project.assignable_owner_ids.includes(ownerId)) setOwnerId("");
                    }} />
                ))}
              </View>
              <Text style={s.label}>Assignee / authorized branch members</Text>
              {owners.map((person) => (
                <Choice key={person.id} person={person} active={ownerId === person.id} onPress={() => setOwnerId(person.id)} />
              ))}
              {!owners.length && <Text style={s.muted}>No authorized assignees are available for this project.</Text>}
              <DateField value={due} onChange={setDue} />
              <DescriptionField value={description} onChange={setDescription} />
              <Text style={s.label}>Task phase</Text>
              {(["Not started", "In progress", "Blocked", "Done"] as Phase[]).map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: phase === p }}
                  aria-checked={phase === p}
                  onPress={() => setPhase(p)}
                  style={[
                    s.card,
                    s.between,
                    phase === p && { backgroundColor: c.mint, borderColor: c.green },
                  ]}
                >
                  <View style={s.row}>
                    <Icon name={phaseMeta[p].icon} color={phaseMeta[p].color} />
                    <Text style={s.label}>{p}</Text>
                  </View>
                  <Icon
                    name={phase === p ? "radio-button-on" : "radio-button-off"}
                    color={phase === p ? c.green : c.muted}
                  />
                </Pressable>
              ))}
              {phase === "Blocked" && (
                <Field
                  label="Blocker reason (required)"
                  value={blocker}
                  onChange={setBlocker}
                  multiline
                  placeholder="What is preventing progress?"
                />
              )}
              <Action
                busy={busy}
                disabled={offline || title.trim().length < 2 || !projectId || !due ||
                  !owners.some((person) => person.id === ownerId) ||
                  (phase === "Blocked" && blocker.trim().length < 3)}
                onPress={() => {
                  void save("status");
                }}
              >
                Save task
              </Action>
              <Action
                secondary
                disabled={busy}
                onPress={() => {
                  setEditing(false);
                  setTitle(task.title);
                  setProjectId(task.project_id);
                  setOwnerId(task.owner_id);
                  setDue(task.due_date);
                  setDescription(task.description);
                  setPhase(task.phase);
                  setBlocker(task.blocker);
                  setError("");
                }}
              >
                Cancel
              </Action>
            </>
          ) : (
            <>
              <View style={[s.row, { flexWrap: "wrap" }]}>
                <Badge phase={task.phase} />
                {task.phase !== "Done" && task.due_date < workspace.date && (
                  <Text style={{ color: c.red, fontWeight: "600", fontSize: 13 }}>
                    Overdue / Due {shortDate(task.due_date)}
                  </Text>
                )}
              </View>
              <View style={s.card}>
                {(
                  [
                    [
                      "Assignee",
                      `${owner?.name ?? "You"}${task.owner_id === workspace.user.id ? " (you)" : ""}`,
                    ],
                    ["Reports to", detail.managers.map((manager) => manager.name).join(", ") || "No one"],
                    ["Due date", shortDate(task.due_date)],
                  ] as const
                ).map(([label, value], i) => (
                  <React.Fragment key={label}>
                    {i > 0 && <View style={s.rule} />}
                    <View style={[s.between, { flexWrap: "wrap" }]}>
                      <Text style={s.muted}>{label}</Text>
                      <Text style={s.label}>{value}</Text>
                    </View>
                  </React.Fragment>
                ))}
              </View>
              <Text style={s.h2}>What needs to happen</Text>
              {task.description ? (
                <LinkedText text={task.description} style={s.body} />
              ) : (
                <Text style={s.muted}>No description added. Edit the task to add context or links.</Text>
              )}
              {!!task.blocker && (
                <View style={{ backgroundColor: c.amberBg, borderRadius: 14, padding: 18, gap: 8 }}>
                  <Text style={[s.label, { color: c.amber }]}>Blocker</Text>
                  <LinkedText text={task.blocker} style={s.body} />
                </View>
              )}
              {task.completed_at && (
                <Text style={[s.muted, { color: c.green }]}>
                  Completed {new Date(task.completed_at).toLocaleString()} by{" "}
                  {workspace.people.find((p) => p.id === task.completed_by)?.name ??
                    "another user"}
                  {task.completed_at.slice(0, 10) > task.due_date ? " / Completed late" : ""}
                </Text>
              )}
              <Action
                disabled={offline}
                onPress={() => {
                  setEditing(true);
                  setSuccess("");
                }}
              >
                Edit task
              </Action>
              <Text style={s.h2}>Activity & updates</Text>
              {detail.activity.map((a) => (
                <View
                  key={a.id}
                  style={{ borderLeftWidth: 2, borderLeftColor: c.line, paddingLeft: 14, gap: 4 }}
                >
                  <LinkedText text={a.message} style={s.body} />
                  <Text style={s.muted}>
                    {a.actor_name} / {new Date(a.created_at).toLocaleString()}
                  </Text>
                </View>
              ))}
              {!detail.activity.length && (
                <Text style={s.muted}>
                  No updates yet. Share a little context with your team.
                </Text>
              )}
              <Field
                label="Add an update"
                value={comment}
                onChange={setComment}
                multiline
                placeholder="Share progress or ask a question..."
              />
              <Action
                secondary
                busy={busy}
                disabled={offline || !comment.trim()}
                onPress={() => {
                  void save("comment");
                }}
              >
                Post update
              </Action>
              <View style={[s.rule, { marginTop: 8 }]} />
              <ConfirmDelete
                label="Delete task"
                message="This permanently removes the task and its activity history for everyone."
                disabled={offline || busy}
                onConfirm={async () => {
                  await api(`/tasks/${encodeURIComponent(taskId)}`, "DELETE");
                  await onDeleted();
                }}
              />
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

function Choice({
  person,
  active,
  onPress,
}: {
  person: Person;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      aria-checked={active}
      onPress={onPress}
      style={[
        s.row,
        {
          minHeight: 58,
          padding: 10,
          borderWidth: 1,
          borderColor: active ? c.green : c.line,
          backgroundColor: active ? c.mint : c.white,
          borderRadius: 12,
        },
      ]}
    >
      <Avatar name={person.name} size={32} />
      <View style={{ flex: 1 }}>
        <Text style={s.label}>{person.name}</Text>
        <Text style={[s.muted, { fontSize: 12 }]}>{person.title}</Text>
      </View>
      <Icon
        name={active ? "radio-button-on" : "radio-button-off"}
        color={active ? c.green : c.muted}
        size={19}
      />
    </Pressable>
  );
}
export function CreateSheet({
  workspace,
  initialProject,
  initialPhase = "Not started",
  api,
  offline,
  onClose,
  onSaved,
  onRetry,
}: {
  workspace: Workspace;
  initialProject: string | null;
  initialPhase?: Phase;
  api: Api;
  offline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onRetry: () => Promise<void>;
}) {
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
  return (
    <Sheet
      title={kind === "task" ? "Create & assign work" : "Create a project"}
      onClose={onClose}
      offline={offline}
      onRetry={() => {
        void onRetry();
      }}
    >
      <View style={s.row}>
        <Chip title="Task" active={kind === "task"} onPress={() => setKind("task")} />
        <Chip title="Project" active={kind === "project"} onPress={() => setKind("project")} />
      </View>
      <Field
        label={kind === "task" ? "Task title" : "Project name"}
        value={title}
        onChange={setTitle}
        placeholder={kind === "task" ? "What needs to happen?" : "Give this project a clear name"}
      />
      {kind === "task" && (
        <>
          <Text style={s.label}>Project</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {workspace.projects.map((p) => (
              <Chip
                key={p.id}
                title={p.name}
                active={projectId === p.id}
                onPress={() => {
                  setProjectId(p.id);
                  setOwnerId("");
                }}
              />
            ))}
          </View>
          {!workspace.projects.length && <Text style={s.muted}>Create a project first.</Text>}
        </>
      )}
      <Text style={s.label}>
        Owner / authorized {kind === "project" ? "people" : "branch members"}
      </Text>
      {owners.map((p) => (
        <Choice key={p.id} person={p} active={ownerId === p.id} onPress={() => setOwnerId(p.id)} />
      ))}
      <DateField value={due} onChange={setDue} />
      {kind === "task" && (
        <>
          <Text style={s.label}>Task phase</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {(["Not started", "In progress", "Blocked", "Done"] as Phase[]).map((value) => (
              <Chip
                key={value}
                title={value}
                active={phase === value}
                onPress={() => setPhase(value)}
              />
            ))}
          </View>
          {phase === "Blocked" && (
            <Field
              label="What's blocking this task? (required)"
              value={blocker}
              onChange={setBlocker}
              multiline
              placeholder="Explain what needs to be resolved (at least 3 characters)"
            />
          )}
        </>
      )}
      {kind === "task" && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: advanced }}
            aria-expanded={advanced}
            onPress={() => setAdvanced((v) => !v)}
            style={[s.between, { minHeight: 48 }]}
          >
            <Text style={[s.label, { color: c.green }]}>Additional details</Text>
            <Icon name={advanced ? "chevron-up" : "chevron-down"} color={c.green} size={17} />
          </Pressable>
          {advanced && <DescriptionField value={description} onChange={setDescription} />}
        </>
      )}
      {!!error && <ErrorBox message={error} />}
      <Action
        busy={busy}
        disabled={
          offline ||
          title.trim().length < 2 ||
          !owners.some((p) => p.id === ownerId) ||
          !due ||
          (kind === "task" && (!projectId || (phase === "Blocked" && blocker.trim().length < 3)))
        }
        onPress={() => {
          void save();
        }}
      >
        {kind === "task" ? "Create task" : "Create project"}
      </Action>
      <Text style={[s.muted, { fontSize: 12 }]}>
        Only people in the authorized owning branch can be assigned. Sharing a project never grants
        access.
      </Text>
    </Sheet>
  );
}
export function ProjectSheet({
  project,
  taskCount,
  api,
  offline,
  onClose,
  onSaved,
  onDeleted,
}: {
  project: Project;
  taskCount: number;
  api: Api;
  offline: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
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
  return (
    <Sheet title="Edit project" onClose={onClose} offline={offline}>
      <Field label="Project name" value={name} onChange={setName} maxLength={100} />
      <DateField value={due} onChange={setDue} />
      {!!error && <ErrorBox message={error} />}
      <Action
        busy={busy}
        disabled={offline || !changed || name.trim().length < 2 || !due}
        onPress={() => {
          void save();
        }}
      >
        Save changes
      </Action>
      <View style={[s.rule, { marginTop: 8 }]} />
      <ConfirmDelete
        label="Delete project"
        message={
          taskCount
            ? `This also deletes its ${taskCount} ${taskCount === 1 ? "task" : "tasks"} and their activity. This can't be undone.`
            : "This project has no tasks. This can't be undone."
        }
        disabled={offline || busy}
        onConfirm={async () => {
          await api(`/projects/${encodeURIComponent(project.id)}`, "DELETE");
          await onDeleted();
        }}
      />
    </Sheet>
  );
}
export function PreferencesSheet({
  workspace,
  api,
  onClose,
  onSaved,
  offline,
}: {
  workspace: Workspace;
  api: Api;
  onClose: () => void;
  onSaved: () => Promise<void>;
  offline: boolean;
}) {
  const [prefs, setPrefs] = useState(() => prefsInput(workspace.preferences));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  async function enablePush(value: boolean) {
    setError("");
    if (!value) {
      setPrefs((p) => ({ ...p, push: false }));
      return;
    }
    if (Platform.OS === "web") {
      setError(
        "Push is available in the iOS or Android development/production build. The in-app inbox works here.",
      );
      return;
    }
    if (!workspace.pushAvailable) {
      setError("Push delivery is not configured on this server. Your inbox remains available.");
      return;
    }
    try {
      const Notifications = await import("expo-notifications");
      if (Platform.OS === "android")
        await Notifications.setNotificationChannelAsync("default", {
          name: "Project briefs",
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      const permission = await Notifications.requestPermissionsAsync();
      if (permission.status !== "granted") {
        setError("Notification permission was not granted. You can continue using your inbox.");
        return;
      }
      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) {
        setError("An EAS project ID is needed for push. Configure your native build first.");
        return;
      }
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      setDeviceToken(token);
      setPrefs((p) => ({ ...p, push: true }));
    } catch (e) {
      setError(message(e));
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (deviceToken && prefs.push) await api("/devices", "POST", { token: deviceToken });
      await api("/preferences", "PUT", prefs);
      await onSaved();
      setSuccess("Preferences saved.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      title="Notification preferences"
      onClose={onClose}
      offline={offline}
      onRetry={() => {
        void onSaved();
      }}
    >
      <Text style={s.muted}>
        All times use {workspace.timezone}. Muting push never erases your inbox history.
      </Text>
      <Field
        label="Daily brief time (HH:MM)"
        value={prefs.daily_time}
        onChange={(v) => setPrefs((p) => ({ ...p, daily_time: v }))}
      />
      <View style={s.between}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.label}>Push notifications</Text>
          <Text style={s.muted}>Generic lock-screen previews only.</Text>
        </View>
        <Switch
          accessibilityLabel="Push notifications"
          value={prefs.push}
          onValueChange={(v) => {
            void enablePush(v);
          }}
          trackColor={{ true: c.green }}
        />
      </View>
      <View style={s.between}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.label}>Urgent alerts</Text>
          <Text style={s.muted}>New blockers and deadline risk.</Text>
        </View>
        <Switch
          accessibilityLabel="Urgent alerts"
          value={prefs.urgent}
          onValueChange={(v) => setPrefs((p) => ({ ...p, urgent: v }))}
          trackColor={{ true: c.green }}
        />
      </View>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Field
            label="Quiet hours start"
            value={prefs.quiet_start}
            onChange={(v) => setPrefs((p) => ({ ...p, quiet_start: v }))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Quiet hours end"
            value={prefs.quiet_end}
            onChange={(v) => setPrefs((p) => ({ ...p, quiet_end: v }))}
          />
        </View>
      </View>
      <Text style={s.label}>Mute push per project</Text>
      {workspace.projects.map((project) => (
        <View key={project.id} style={s.between}>
          <Text style={[s.body, { flex: 1 }]}>{project.name}</Text>
          <Switch
            accessibilityLabel={`Mute ${project.name}`}
            value={prefs.muted_projects.includes(project.id)}
            onValueChange={(v) =>
              setPrefs((p) => ({
                ...p,
                muted_projects: v
                  ? [...p.muted_projects, project.id]
                  : p.muted_projects.filter((id) => id !== project.id),
              }))
            }
            trackColor={{ true: c.green }}
          />
        </View>
      ))}
      {!!error && <ErrorBox message={error} />}
      {!!success && (
        <Text accessibilityRole="alert" style={{ color: c.green }}>
          {success}
        </Text>
      )}
      <Action
        busy={busy}
        disabled={offline}
        onPress={() => {
          void save();
        }}
      >
        Save preferences
      </Action>
    </Sheet>
  );
}
