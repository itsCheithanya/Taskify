import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Person } from "../models/types";
import { Avatar, Icon, c, s } from "./ui";

export function Choice({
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
