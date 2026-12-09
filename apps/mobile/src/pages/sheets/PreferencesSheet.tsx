import React from "react";
import { Switch, Text, View } from "react-native";
import type { Workspace } from "../../models/types";
import { Action, ErrorBox, Field, Sheet, c, s } from "../../components/ui";
import type { Api } from "../../api/client";
import { usePreferencesEditor } from "../../hooks/usePreferencesEditor";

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
  const {
    prefs, setPrefs, error, busy, success, enablePush, save,
  } = usePreferencesEditor(workspace, api, onSaved);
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
