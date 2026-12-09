import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Project } from "../models/types";
import { Badge, Icon, Progress, c, s, shortDate } from "./ui";

export function ProjectCard({ project: p, onPress }: { project: Project; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${p.name}, ${p.phase}, ${p.summary.done} of ${p.summary.total} tasks done, ${p.summary.overdue} overdue`}
      style={({ pressed }) => [s.card, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={s.between}>
        <View style={[s.row, { flex: 1 }]}>
          <View
            style={{
              width: 36,
              height: 36,
              backgroundColor: c.mint,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="layers-outline" color={c.green} size={19} />
          </View>
          <Text style={[s.h2, { fontSize: 17, flex: 1 }]}>{p.name}</Text>
        </View>
        <Icon name="chevron-forward" size={17} />
      </View>
      <Text style={s.muted}>
        {p.team} / {p.owner_name}
      </Text>
      <View style={[s.between, { flexWrap: "wrap" }]}>
        <Badge phase={p.phase} />
        <Text style={[s.label, { fontSize: 12, color: p.summary.overdue ? c.red : c.green }]}>
          {p.summary.overdue ? `${p.summary.overdue} tasks overdue` : "On track"}
        </Text>
      </View>
      <Progress summary={p.summary} />
      <View style={s.between}>
        <Text style={s.muted}>
          {p.summary.done} of {p.summary.total} tasks done
        </Text>
        <Text style={s.muted}>Due {shortDate(p.due_date)}</Text>
      </View>
    </Pressable>
  );
}
