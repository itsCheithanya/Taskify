import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Filter, Phase, Summary } from "../models/types";
import { Icon, phaseMeta, s } from "./ui";

export function TaskLegend({ summary, onPress }: { summary: Summary; onPress: (f: Filter) => void }) {
  const entries: [Phase, number][] = [
    ["Done", summary.done],
    ["In progress", summary.inProgress],
    ["Not started", summary.notStarted],
    ["Blocked", summary.blocked],
  ];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {entries.map(([phase, n]) => (
        <Pressable
          accessibilityRole="button"
          key={phase}
          onPress={() => onPress(phase)}
          style={{
            width: "50%",
            minHeight: 48,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon name={phaseMeta[phase].icon} size={16} color={phaseMeta[phase].color} />
          <Text style={[s.body, { fontSize: 14 }]}>
            {n} {phase}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
