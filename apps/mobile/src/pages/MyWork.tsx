import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { Filter, Workspace } from "../models/types";
import { KanbanBoard } from "../components/KanbanBoard";
import type { MoveTask } from "../models/types";
import { filterTasks, personalTasks } from "../models/board-model";
import { Chip, Empty, IconButton, Search, s } from "../components/ui";

export function MyWork({
  data,
  onCreate,
  filter,
  setFilter,
  onTask,
  onMove,
  offline,
  onRetry,
}: {
  data: Workspace;
  onCreate: () => void;
  filter: Filter;
  setFilter: (f: Filter) => void;
  onTask: (id: string) => void;
  onMove: MoveTask;
  offline: boolean;
  onRetry: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const ownTasks = personalTasks(data.tasks, data.user.id);
  const selected = filterTasks(ownTasks, filter, query);
  return (
    <View style={{ gap: 22 }}>
      <View style={s.between}>
        <View style={{ gap: 7, flex: 1 }}>
          <Text accessibilityRole="header" style={s.title}>
            My work
          </Text>
          <Text style={s.muted}>Your personal Kanban. Every task has a clear next step.</Text>
        </View>
        <IconButton filled name="add" label="Create project or task" onPress={onCreate} />
      </View>
      <Search value={query} onChange={setQuery} placeholder="Find a task or project" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {(["All", "Overdue", "In progress", "Blocked", "Not started", "Done"] as Filter[]).map(
          (f) => (
            <Chip
              key={f}
              title={f}
              active={filter === f}
              danger={f === "Overdue"}
              onPress={() => setFilter(f)}
            />
          ),
        )}
      </ScrollView>
      <View style={s.between}>
        <Text accessibilityRole="header" style={s.h2}>
          My task board
        </Text>
        <Text style={s.muted}>{selected.length} tasks / Your assignments</Text>
      </View>
      <KanbanBoard
        tasks={selected}
        onTask={onTask}
        onMove={onMove}
        offline={offline}
        onRetry={onRetry}
        focusPhase={filter === "All" || filter === "Overdue" ? undefined : filter}
      />
      {!selected.length && (
        <Empty
          title={ownTasks.length ? "No matching tasks" : "No tasks assigned yet"}
          message="Your assigned work will appear here. No other branch's tasks are shown."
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
