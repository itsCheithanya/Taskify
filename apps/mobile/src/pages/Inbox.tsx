import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Notice, Workspace } from "../models/types";
import { Chip, Empty, Icon, IconButton, c, phaseMeta, s, shortDate } from "../components/ui";

export function Inbox({
  data,
  notices,
  onOpen,
  onPreferences,
}: {
  data: Workspace;
  notices: Notice[];
  onOpen: (n: Notice) => void;
  onPreferences: () => void;
}) {
  const [filter, setFilter] = useState("All");
  const filtered = notices.filter(
    (n) =>
      filter === "All" ||
      (filter === "Unread"
        ? !n.read_at
        : filter === "Escalations"
          ? n.kind === "escalation"
          : n.kind === "attention" || n.kind === "reminder" || n.kind === "due_soon"),
  );
  const unread = notices.filter((n) => !n.read_at).length;
  return (
    <View style={{ gap: 22 }}>
      <View style={s.between}>
        <View style={{ gap: 7 }}>
          <Text accessibilityRole="header" style={s.title}>
            Inbox
          </Text>
          <Text style={s.muted}>
            Your scoped project updates
          </Text>
        </View>
        <IconButton
          name="options-outline"
          label="Notification preferences"
          onPress={onPreferences}
        />
      </View>
      <View style={[s.row, { padding: 18, borderRadius: 15, backgroundColor: c.mint }]}>
        <View style={{ backgroundColor: "#D4E7DD", borderRadius: 12, padding: 10 }}>
          <Icon name="sunny-outline" color={c.green} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[s.label, { color: c.green }]}>Your day, with more context.</Text>
          <Text style={[s.muted, { color: c.green }]}>
            Daily brief at {data.preferences.daily_time} / {data.timezone}
          </Text>
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {["All", "Unread", "Attention", "Escalations"].map((f) => (
          <Chip
            key={f}
            title={f === "Unread" ? `Unread ${unread}` : f}
            danger={f === "Attention" || f === "Escalations"}
            active={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </ScrollView>
      {filtered.map((n) => (
        <Pressable
          accessibilityRole="button"
          key={n.id}
          onPress={() => onOpen(n)}
          style={({ pressed }) => [s.card, { opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={s.between}>
            <View style={[s.row, { flex: 1 }]}>
              {!n.read_at && (
                <View
                  accessibilityLabel="Unread"
                  style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.blue }}
                />
              )}
              <Text style={[s.h2, { fontSize: 17, flex: 1 }]}>{n.project_name}</Text>
            </View>
            <Text style={s.muted}>
              {n.kind === "due_soon"
                ? "Due soon"
                : n.kind === "reminder"
                ? "Your overdue tasks"
                : n.kind === "escalation"
                ? "Deadline escalation"
                : n.kind === "attention"
                  ? "Attention"
                  : "Daily brief"}
            </Text>
          </View>
          <Text style={s.muted}>
            {n.team} / {n.owner_name}
          </Text>
          <Text style={[s.muted, { fontSize: 12 }]}>
            Snapshot: {shortDate(n.created_at)}, {n.created_at.slice(11, 16)} / {data.timezone}
          </Text>
          <View style={s.rule} />
          {n.kind === "escalation" || n.kind === "reminder" || n.kind === "due_soon" ? (
            <View style={{ gap: 8 }}>
              <Text style={[s.label, { color: n.kind === "due_soon" ? c.amber : c.red }]}>
                {n.kind === "due_soon"
                  ? `${n.dueSoon.length} of your ${n.dueSoon.length === 1 ? "tasks is" : "tasks are"} due today or tomorrow`
                  : n.kind === "reminder"
                  ? `${n.reminders.length} of your ${n.reminders.length === 1 ? "tasks is" : "tasks are"} overdue and not completed`
                  : `${n.escalations.length} overdue ${n.escalations.length === 1 ? "task hasn't" : "tasks haven't"} been completed by their assignee`}
              </Text>
              {(n.kind === "due_soon" ? n.dueSoon : n.kind === "reminder" ? n.reminders : n.escalations).map((escalation) => (
                <View
                  key={escalation.taskId}
                  style={[s.between, { backgroundColor: n.kind === "due_soon" ? c.amberBg : c.redBg, padding: 10, borderRadius: 10 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>{escalation.title}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>
                      {escalation.ownerName} / Due {shortDate(escalation.dueDate)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {(
                [
                  ["Done", n.summary.done],
                  ["In progress", n.summary.inProgress],
                  ["Not started", n.summary.notStarted],
                  ["Blocked", n.summary.blocked],
                ] as const
              ).map(([phase, count]) => (
                <Text
                  key={phase}
                  style={{ width: "45%", color: phaseMeta[phase].color, fontSize: 14 }}
                >
                  {count} {phase}
                </Text>
              ))}
            </View>
          )}
          <View style={[s.between, { flexWrap: "wrap" }]}>
            <Text style={[s.label, { color: n.summary.overdue ? c.red : c.green, fontSize: 12 }]}>
              {n.summary.overdue ? `${n.summary.overdue} overdue tasks` : "No overdue work"}
            </Text>
            <Text style={[s.label, { color: c.green }]}>
              Review project <Icon name="arrow-forward" color={c.green} size={13} />
            </Text>
          </View>
          {n.changed && (
            <Text style={[s.muted, { color: c.amber }]}>
              Work has changed since this snapshot. Open for live totals.
            </Text>
          )}
        </Pressable>
      ))}
      {!filtered.length && (
        <Empty
          title="You're all caught up"
          message="Grouped project briefs and deadline alerts will appear here. Routine status changes stay out of your way."
        />
      )}
      <View style={{ backgroundColor: c.mint, padding: 18, borderRadius: 14, gap: 5 }}>
        <Text style={[s.label, { color: c.green }]}>Less noise. More context.</Text>
        <Text style={[s.muted, { color: c.green }]}>
          One daily brief. Immediate groups for deadline risk and new blockers.
        </Text>
      </View>
    </View>
  );
}
