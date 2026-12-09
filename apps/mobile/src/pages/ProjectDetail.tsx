import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Filter, Phase, Project, Workspace } from "../models/types";
import { KanbanBoard } from "../components/KanbanBoard";
import type { MoveTask } from "../models/types";
import { boardPeople, filterByOwners, filterTasks } from "../models/board-model";
import { PeopleFilter } from "../components/PeopleFilter";
import { Action, Avatar, Badge, Chip, Empty, ErrorBox, Icon, IconButton, Progress, Search, Sheet, c, s } from "../components/ui";
import { TaskCard } from "../components/TaskCard";
export function ProjectDetail({
  project: p,
  data,
  onTask,
  onBack,
  onCreate,
  onPhase,
  onRetry,
  offline,
  onMove,
  onEdit,
}: {
  project: Project;
  data: Workspace;
  onTask: (id: string) => void;
  onBack: () => void;
  onCreate: (phase?: Phase) => void;
  onPhase: (phase: Project["phase"]) => Promise<void>;
  onRetry: () => Promise<void>;
  offline: boolean;
  onMove: MoveTask;
  onEdit: () => void;
}) {
  const [tab, setTab] = useState("Board");
  const [filter, setFilter] = useState<Filter>("All");
  const [query, setQuery] = useState("");
  const [owners, setOwners] = useState<string[]>([]);
  const [editPhase, setEditPhase] = useState(false);
  const [phaseDraft, setPhaseDraft] = useState(p.phase);
  const [phaseBusy, setPhaseBusy] = useState(false);
  const [phaseError, setPhaseError] = useState("");
  const tasks = data.tasks.filter((t) => t.project_id === p.id);
  const narrowed = filterTasks(tasks, filter, query);
  const selected = filterByOwners(narrowed, owners);
  const people = data.people.filter((person) => tasks.some((t) => t.owner_id === person.id));
  const canEdit = data.people.some((person) => person.id === p.owner_id);
  return (
    <View style={{ gap: 22 }}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        style={[s.row, { minHeight: 48, alignSelf: "flex-start" }]}
      >
        <Icon name="arrow-back" color={c.ink} size={20} />
        <Text style={s.body}>Projects</Text>
      </Pressable>
      <View style={s.between}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text accessibilityRole="header" style={s.title}>
            {p.name}
          </Text>
          <Text style={s.muted}>
            {p.team} / {p.owner_name}
          </Text>
        </View>
        <View style={[s.row, { gap: 8 }]}>
          {canEdit && <IconButton name="create-outline" label="Edit or delete project" onPress={onEdit} />}
          <IconButton name="add" filled label="Assign a task" onPress={() => onCreate()} />
        </View>
      </View>
      <View style={s.between}>
        <Badge phase={p.phase} />
        {p.owner_id === data.user.id && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setEditPhase(true);
              setPhaseDraft(p.phase);
              setPhaseError("");
            }}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text style={[s.label, { color: c.green }]}>Update project status</Text>
          </Pressable>
        )}
      </View>
      <View style={[s.card, { padding: 14, gap: 12 }]}>
        <View style={[s.between, { flexWrap: "wrap" }]}>
          <View style={[s.row, { flex: 1, gap: 6 }]}>
            <Icon name="lock-closed-outline" color={c.green} size={14} />
            <Text style={[s.muted, { color: c.green, flex: 1 }]}>{p.scope}</Text>
          </View>
          <Text style={s.label}>
            {p.summary.done}/{p.summary.total} done
          </Text>
        </View>
        <Progress summary={p.summary} />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {(["All", "Not started", "In progress", "Blocked", "Done"] as Filter[]).map((value) => (
            <Chip
              key={value}
              title={value}
              active={filter === value}
              onPress={() => {
                setFilter(value);
                setTab("Board");
              }}
            />
          ))}
        </ScrollView>
      </View>
      {p.summary.overdue > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setTab("Board");
            setFilter("Overdue");
          }}
          style={[s.between, { backgroundColor: c.redBg, padding: 15, borderRadius: 12 }]}
        >
          <Text style={[s.label, { color: c.red }]}>
            {p.summary.overdue} overdue tasks in your scope
          </Text>
          <Icon name="chevron-forward" color={c.red} size={17} />
        </Pressable>
      )}
      <View
        accessibilityRole="tablist"
        style={[s.row, { borderBottomWidth: 1, borderColor: c.line, gap: 25 }]}
      >
        {["Board", "People", "Activity"].map((t) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
            aria-selected={tab === t}
            key={t}
            onPress={() => setTab(t)}
            style={{
              minHeight: 48,
              justifyContent: "center",
              borderBottomWidth: 3,
              borderBottomColor: tab === t ? c.green : "transparent",
              paddingHorizontal: 5,
            }}
          >
            <Text style={[s.label, { color: tab === t ? c.green : c.muted }]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      {tab === "Board" && (
        <>
          <Search value={query} onChange={setQuery} placeholder="Search scoped tasks" />
          <PeopleFilter
            entries={boardPeople(narrowed, data.people)}
            selected={owners}
            onChange={setOwners}
            teams={data.teams}
            userId={data.user.id}
          />
          {filter !== "All" && (
            <View style={s.row}>
              <Chip title={`${filter} / Clear`} active onPress={() => setFilter("All")} />
            </View>
          )}
          <View style={s.between}>
            <Text accessibilityRole="header" style={s.h2}>
              Task board
            </Text>
            <Text style={s.muted}>{selected.length} tasks in view</Text>
          </View>
          <KanbanBoard
            tasks={selected}
            onTask={onTask}
            onMove={onMove}
            onCreate={onCreate}
            offline={offline}
            onRetry={onRetry}
            focusPhase={filter === "All" || filter === "Overdue" ? undefined : filter}
          />
          {!selected.length && (
            <Empty
              title="No tasks found"
              message="No tasks match this view."
              action="Clear filters"
              onPress={() => {
                setQuery("");
                setFilter("All");
                setOwners([]);
              }}
            />
          )}
        </>
      )}
      {tab === "People" &&
        people.map((person) => (
          <Pressable
            key={person.id}
            accessibilityRole="button"
            accessibilityLabel={`${person.name}, ${tasks.filter((t) => t.owner_id === person.id).length} tasks. Show their tasks.`}
            onPress={() => {
              setOwners([person.id]);
              setFilter("All");
              setQuery("");
              setTab("Board");
            }}
            style={({ pressed }) => [s.card, s.row, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Avatar name={person.name} />
            <View style={{ flex: 1 }}>
              <Text style={s.label}>{person.name}</Text>
              <Text style={s.muted}>{person.title}</Text>
            </View>
            <Text style={s.muted}>
              {tasks.filter((t) => t.owner_id === person.id).length} tasks
            </Text>
            <Icon name="chevron-forward" size={18} />
          </Pressable>
        ))}
      {tab === "Activity" && (
        <>
          <Text style={s.muted}>
            Latest task changes in your scope. Open a task for its full activity and comments.
          </Text>
          {[...tasks]
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
            .slice(0, 20)
            .map((t) => (
              <TaskCard key={t.id} task={t} onPress={() => onTask(t.id)} />
            ))}
        </>
      )}
      {editPhase && (
        <Sheet
          title="Project status"
          onClose={() => setEditPhase(false)}
          offline={offline}
          onRetry={() => {
            void onRetry();
          }}
        >
          <Text style={s.body}>
            Project status is independent of task phases. Restricted viewers continue to see status
            derived from their branch's work.
          </Text>
          {(["Not started", "In progress", "Done"] as Project["phase"][]).map((phase) => (
            <Chip
              key={phase}
              title={phase}
              active={phaseDraft === phase}
              onPress={() => setPhaseDraft(phase)}
            />
          ))}
          {!!phaseError && <ErrorBox message={phaseError} />}
          <Action
            busy={phaseBusy}
            disabled={offline}
            onPress={() => {
              void (async () => {
                setPhaseBusy(true);
                setPhaseError("");
                try {
                  await onPhase(phaseDraft);
                  setEditPhase(false);
                } catch (error) {
                  setPhaseError(
                    error instanceof Error
                      ? error.message
                      : "Could not save project status. Please retry.",
                  );
                } finally {
                  setPhaseBusy(false);
                }
              })();
            }}
          >
            Save project status
          </Action>
        </Sheet>
      )}
    </View>
  );
}
