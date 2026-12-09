import React from "react";
import { View } from "react-native";
import type { Project } from "../../models/types";
import { Action, ConfirmDelete, ErrorBox, Field, Sheet, s } from "../../components/ui";
import type { Api } from "../../api/client";
import DateField from "../../components/DateField";
import { useProjectEditor } from "../../hooks/useProjectEditor";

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
  const {
    name, setName, due, setDue, busy, error, changed, save, remove,
  } = useProjectEditor(project, api, onSaved, onDeleted, onClose);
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
        onConfirm={remove}
      />
    </Sheet>
  );
}
