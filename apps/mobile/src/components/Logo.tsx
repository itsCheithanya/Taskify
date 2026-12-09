import React from "react";
import { Text, View } from "react-native";
import { c, s } from "./ui";

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <View style={[s.row, { gap: 10 }]}>
      <View
        style={{
          width: small ? 32 : 39,
          height: small ? 32 : 39,
          borderRadius: 12,
          backgroundColor: c.green,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: small ? 18 : 23,
            height: small ? 18 : 23,
            borderRadius: 20,
            borderWidth: 2,
            borderColor: c.white,
            transform: [{ rotate: "-30deg" }, { scaleX: 0.73 }],
          }}
        />
        <View
          style={{
            position: "absolute",
            right: small ? 6 : 8,
            top: small ? 7 : 9,
            width: 5,
            height: 5,
            borderRadius: 3,
            backgroundColor: "#B5D9C6",
          }}
        />
      </View>
      <Text
        style={{ color: c.ink, fontWeight: "700", fontSize: small ? 26 : 32, letterSpacing: -1.5 }}
      >
        orbit
      </Text>
    </View>
  );
}
