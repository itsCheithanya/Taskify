import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Phase, Workspace } from "../../models/types";
import { Action, Chip, ErrorBox, Field, Icon, Sheet, c, s } from "../../components/ui";
import type { Api } from "../../api/client";
import DateField from "../../components/DateField";
import { useCreateWork } from "../../hooks/useCreateWork";
import { DescriptionField } from "../../components/DescriptionField";
import { Choice } from "../../components/PersonChoice";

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
  const {
    kind, setKind, title, setTitle, projectId, setProjectId, ownerId, setOwnerId, due, setDue, description, setDescription, phase, setPhase, blocker, setBlocker, advanced, setAdvanced, error, busy, owners, save,
  } = useCreateWork(workspace, initialProject, initialPhase, api, onSaved, onClose);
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
