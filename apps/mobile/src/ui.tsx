import React from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  KeyboardAvoidingView,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Phase, Summary } from "./types";

export const c = {
  bg: "#F6F8F9",
  white: "#FFFFFF",
  ink: "#192F38",
  muted: "#536671",
  line: "#DCE5E7",
  green: "#12634C",
  dark: "#153D36",
  mint: "#EAF3EF",
  blue: "#2455AB",
  blueBg: "#EAF0FF",
  red: "#AB303C",
  redBg: "#FFF0F1",
  amber: "#865019",
  amberBg: "#FFF3DF",
  slateBg: "#EDF1F4",
  purple: "#7741B3",
  purpleBg: "#F5EEFC",
};
export const phaseMeta: Record<
  Phase,
  { color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  Done: { color: c.green, bg: c.mint, icon: "checkmark-circle-outline" },
  "In progress": { color: c.purple, bg: c.purpleBg, icon: "time-outline" },
  "Not started": { color: c.muted, bg: c.slateBg, icon: "ellipse-outline" },
  Blocked: { color: c.amber, bg: c.amberBg, icon: "pause-circle-outline" },
};
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  card: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    gap: 12,
  },
  title: { fontSize: 27, fontWeight: "700", color: c.ink, letterSpacing: -0.8 },
  h2: { fontSize: 19, fontWeight: "700", color: c.ink, letterSpacing: -0.3 },
  body: { fontSize: 15, lineHeight: 23, color: c.ink },
  muted: { fontSize: 13, lineHeight: 20, color: c.muted },
  label: { fontSize: 13, color: c.ink, fontWeight: "600" },
  section: { gap: 16 },
  rule: { height: 1, backgroundColor: c.line },
  button: {
    minHeight: 48,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: c.green,
    flexDirection: "row",
    gap: 8,
  },
  input: {
    minHeight: 50,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.ink,
  },
});
export function Icon({
  name,
  color = c.muted,
  size = 22,
}: {
  name: keyof typeof Ionicons.glyphMap;
  color?: string;
  size?: number;
}) {
  return (
    <Ionicons
      name={name}
      size={size}
      color={color}
      accessible={false}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
export function Action({
  children,
  onPress,
  secondary,
  disabled,
  busy,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy }}
      aria-disabled={disabled || busy}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && { backgroundColor: c.white, borderWidth: 1, borderColor: c.line },
        { opacity: disabled || busy ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      {busy && <ActivityIndicator size="small" color={secondary ? c.green : c.white} />}
      <Text style={{ color: secondary ? c.green : c.white, fontSize: 14, fontWeight: "700" }}>
        {children}
      </Text>
    </Pressable>
  );
}
export function IconButton({
  name,
  onPress,
  label,
  filled = false,
}: {
  name: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  filled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 48,
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 14,
        backgroundColor: filled ? c.green : pressed ? c.mint : c.white,
        borderWidth: filled ? 0 : 1,
        borderColor: c.line,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name={name} color={filled ? c.white : c.ink} />
    </Pressable>
  );
}
export function Avatar({
  name,
  size = 40,
  dark = false,
}: {
  name: string;
  size?: number;
  dark?: boolean;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: dark ? "#365E53" : "#E1EEE8",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: dark ? c.white : c.green, fontWeight: "700", fontSize: size * 0.32 }}>
        {name
          .split(" ")
          .map((p) => p[0])
          .slice(0, 2)
          .join("")}
      </Text>
    </View>
  );
}
export function Badge({ phase }: { phase: Phase }) {
  const meta = phaseMeta[phase];
  return (
    <View
      style={[
        s.row,
        {
          alignSelf: "flex-start",
          gap: 5,
          paddingVertical: 5,
          paddingHorizontal: 9,
          borderRadius: 20,
          backgroundColor: meta.bg,
        },
      ]}
    >
      <Icon name={meta.icon} color={meta.color} size={14} />
      <Text style={{ fontSize: 12, fontWeight: "600", color: meta.color }}>{phase}</Text>
    </View>
  );
}
export function Chip({
  title,
  active,
  onPress,
  danger,
}: {
  title: string;
  active?: boolean;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      aria-pressed={!!active}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        justifyContent: "center",
        paddingHorizontal: 17,
        paddingVertical: 10,
        borderRadius: 25,
        borderWidth: 1,
        borderColor: active ? c.dark : c.line,
        backgroundColor: active ? c.dark : c.white,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: active ? c.white : danger ? c.red : c.muted,
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View style={[s.row, s.input, { paddingVertical: 0 }]}>
      <Icon name="search-outline" size={19} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        value={value}
        onChangeText={onChange}
        style={{ flex: 1, minHeight: 48, fontSize: 14, color: c.ink }}
      />
      {!!value && (
        <Pressable
          accessibilityLabel="Clear search"
          accessibilityRole="button"
          onPress={() => onChange("")}
          style={{ minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="close-outline" size={20} />
        </Pressable>
      )}
    </View>
  );
}
export function Progress({ summary, segments = false }: { summary: Summary; segments?: boolean }) {
  const parts = segments
    ? [
        { count: summary.done, color: "#258468" },
        { count: summary.inProgress, color: "#497CD5" },
        { count: summary.notStarted, color: "#8999AC" },
        { count: summary.blocked, color: "#AA692A" },
      ]
    : [{ count: summary.done, color: "#258468" }];
  return (
    <View
      accessibilityLabel={`${summary.done} of ${summary.total} tasks done`}
      style={{
        height: segments ? 10 : 6,
        backgroundColor: "#E0E8EC",
        borderRadius: 8,
        flexDirection: "row",
        overflow: "hidden",
      }}
    >
      {parts.map((p, i) => (
        <View
          key={i}
          style={{
            width: `${summary.total ? (p.count / summary.total) * 100 : 0}%`,
            backgroundColor: p.color,
          }}
        />
      ))}
    </View>
  );
}
export function StatGrid({
  summary,
  onPress,
}: {
  summary: Summary;
  onPress?: (phase: Phase) => void;
}) {
  const entries: [Phase, number][] = [
    ["Done", summary.done],
    ["In progress", summary.inProgress],
    ["Not started", summary.notStarted],
    ["Blocked", summary.blocked],
  ];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {entries.map(([phase, n]) => (
        <Pressable
          key={phase}
          disabled={!onPress}
          onPress={() => onPress?.(phase)}
          accessibilityRole={onPress ? "button" : undefined}
          accessibilityLabel={`${n} ${phase} tasks`}
          style={({ pressed }) => ({
            width: "48%",
            flexGrow: 1,
            minHeight: 62,
            padding: 13,
            backgroundColor: c.white,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: c.line,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View style={s.row}>
            <Icon name={phaseMeta[phase].icon} size={15} color={phaseMeta[phase].color} />
            <Text style={[s.muted, { color: phaseMeta[phase].color }]}>{phase}</Text>
          </View>
          <Text style={{ fontSize: 24, fontWeight: "700", color: c.ink, marginTop: 4 }}>{n}</Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Empty({
  title,
  message,
  action,
  onPress,
}: {
  title: string;
  message: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={{ alignItems: "center", padding: 30, gap: 12 }}>
      <View style={{ backgroundColor: c.mint, padding: 16, borderRadius: 24 }}>
        <Icon name="leaf-outline" color={c.green} size={30} />
      </View>
      <Text style={[s.h2, { textAlign: "center" }]}>{title}</Text>
      <Text style={[s.muted, { textAlign: "center" }]}>{message}</Text>
      {action && onPress && (
        <Action secondary onPress={onPress}>
          {action}
        </Action>
      )}
    </View>
  );
}
export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  secure,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  keyboardType?: "default" | "email-address";
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        secureTextEntry={secure}
        autoCapitalize="none"
        keyboardType={keyboardType}
        multiline={multiline}
        style={[s.input, multiline && { minHeight: 100, textAlignVertical: "top" }]}
      />
    </View>
  );
}
export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: c.redBg, borderRadius: 12, padding: 14, gap: 8 }}
    >
      <Text style={{ fontSize: 14, lineHeight: 21, color: c.red }}>{message}</Text>
      {retry && (
        <Action secondary onPress={retry}>
          Retry
        </Action>
      )}
    </View>
  );
}
export function Sheet({
  title,
  children,
  onClose,
  offline,
  onRetry,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  offline?: boolean;
  onRetry?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "rgba(12,35,30,0.42)",
          alignItems: "center",
          paddingTop: insets.top + 16,
        }}
      >
        <Pressable
          accessibilityLabel="Close dialog"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: c.bg,
            width: "100%",
            maxWidth: 580,
            maxHeight: "94%",
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            paddingBottom: Math.max(insets.bottom, 24),
          }}
        >
          <View
            style={[s.between, { padding: 20, borderBottomWidth: 1, borderBottomColor: c.line }]}
          >
            <Text accessibilityRole="header" style={[s.h2, { flex: 1 }]}>
              {title}
            </Text>
            <IconButton name="close-outline" label="Close" onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 22, gap: 18 }}
          >
            {offline && (
              <ErrorBox
                message="Connection unavailable. Your draft is preserved; reconnect before saving."
                retry={onRetry}
              />
            )}
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function shortDate(value: string) {
  return new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}
