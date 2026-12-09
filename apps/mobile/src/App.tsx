import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Workspace } from "./pages/Workspace";

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Workspace />
    </SafeAreaProvider>
  );
}
