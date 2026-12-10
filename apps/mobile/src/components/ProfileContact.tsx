import { Text, View } from "react-native";
import type { Api } from "../api/client";
import type { Workspace } from "../models/types";
import { useProfileEditor } from "../hooks/useProfileEditor";
import { Action, ErrorBox, Field, c, s } from "./ui";

export function ProfileContact({ workspace, api, onSaved, notificationsGranted }: {
  workspace: Workspace;
  api: Api;
  onSaved: () => Promise<void>;
  notificationsGranted: boolean;
}) {
  const { phone, setPhone, busy, error, success, changed, save } = useProfileEditor(workspace, api, onSaved);
  return (
    <View style={{ gap: 10 }}>
      <Field
        label="Phone number"
        value={phone}
        onChange={setPhone}
        placeholder="+91 98765 43210"
        keyboardType="phone-pad"
        hint="Include your country code"
        maxLength={32}
      />
      {error ? <ErrorBox message={error} /> : null}
      {success ? <Text style={[s.muted, { color: c.green }]}>{success}</Text> : null}
      <Action secondary disabled={busy || !changed} onPress={() => { void save(); }}>
        {busy ? "Saving..." : "Save phone number"}
      </Action>
      <Text style={s.muted}>
        Deadline reminders on this device: {notificationsGranted ? "on" : "off (allow notifications in system settings)"}
      </Text>
    </View>
  );
}
