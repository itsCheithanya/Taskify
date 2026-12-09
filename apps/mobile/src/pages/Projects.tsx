import React, { useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import type { Workspace } from "../models/types";
import { Chip, Empty, IconButton, Search, c, s } from "../components/ui";
import { ProjectCard } from "../components/ProjectCard";
export function Projects({
  data,
  filter,
  setFilter,
  onProject,
  onCreate,
}: {
  data: Workspace;
  filter: string;
  setFilter: (f: string) => void;
  onProject: (id: string) => void;
  onCreate: () => void;
}) {
  const [query, setQuery] = useState("");
  const { width } = useWindowDimensions();
  const projects = data.projects.filter(
    (p) =>
      (filter === "All" || (filter === "Overdue" ? p.summary.overdue > 0 : p.phase === filter)) &&
      `${p.name} ${p.owner_name} ${p.team}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <View style={{ gap: 22 }}>
      <View style={s.between}>
        <View style={{ gap: 7, flex: 1 }}>
          <Text accessibilityRole="header" style={s.title}>
            Projects
          </Text>
          <Text style={s.muted}>
            {data.projects.length} projects /{" "}
            your reporting scope
          </Text>
        </View>
        <IconButton filled name="add" label="Create project or task" onPress={onCreate} />
      </View>
      <Search value={query} onChange={setQuery} placeholder="Find a project or owner" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {["All", "Overdue", "In progress", "Done", "Not started"].map((f) => (
          <Chip
            key={f}
            title={`${f}${f === "All" ? ` ${data.projects.length}` : f === "Overdue" ? ` ${data.projectSummary.overdue}` : ""}`}
            active={filter === f}
            danger={f === "Overdue"}
            onPress={() => setFilter(f)}
          />
        ))}
      </ScrollView>
      <View style={s.between}>
        <Text style={{ fontSize: 11, letterSpacing: 1.4, fontWeight: "600", color: c.muted }}>
          ATTENTION FIRST
        </Text>
        <Text style={s.muted}>{projects.length} results</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {projects.map((p) => (
          <View key={p.id} style={{ width: width >= 1100 ? "48.9%" : "100%", flexGrow: 1 }}>
            <ProjectCard project={p} onPress={() => onProject(p.id)} />
          </View>
        ))}
      </View>
      {!projects.length && (
        <Empty
          title="No projects found"
          message="Try a different search or clear your filters."
          action="Clear filters"
          onPress={() => {
            setQuery("");
            setFilter("All");
          }}
        />
      )}
    </View>
  );
}
