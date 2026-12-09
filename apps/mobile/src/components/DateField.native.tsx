import React, { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Icon, c, s, shortDate } from "./ui";

export default function DateField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>Due date</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Due date ${value}. Choose date.`}
        onPress={() => setOpen((v) => !v)}
        style={[s.input, s.between]}
      >
        <Text style={s.body}>
          {shortDate(value)} {value.slice(0, 4)}
        </Text>
        <Icon name="calendar-outline" color={c.green} />
      </Pressable>
      {open && (
        <DateTimePicker
          value={new Date(`${value}T12:00:00`)}
          mode="date"
          display={Platform.OS === "ios" ? "inline" : "default"}
          onChange={(event, date) => {
            if (Platform.OS === "android") setOpen(false);
            if (event.type === "set" && date)
              onChange(
                `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
              );
          }}
        />
      )}
    </View>
  );
}
