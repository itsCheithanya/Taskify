import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { Phase, Workspace } from "../../models/types";
import { Action, Badge, Chip, ConfirmDelete, ErrorBox, Field, Icon, LinkedText, Sheet, c, phaseMeta, s, shortDate } from "../../components/ui";
import type { Api } from "../../api/client";
import DateField from "../../components/DateField";
import { useTaskEditor } from "../../hooks/useTaskEditor";
import { DescriptionField } from "../../components/DescriptionField";
import { Choice } from "../../components/PersonChoice";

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
  const {
    detail, error, setError, editing, setEditing, title, setTitle, projectId, setProjectId, ownerId, setOwnerId, due, setDue, description, setDescription, phase, setPhase, blocker, setBlocker, comment, setComment, busy, success, setSuccess, retry, setRetry, save, task, owner, owners, remove,
  } = useTaskEditor(taskId, workspace, api, onSaved, onDeleted);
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
                onConfirm={remove}
              />
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
