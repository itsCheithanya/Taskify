import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Person, Workspace } from "../models/types";
import { KanbanBoard } from "../components/KanbanBoard";
import type { MoveTask } from "../models/types";
import { parentIds, reportingBranches } from "../models/board-model";
import { TeamsPanel } from "./TeamsPanel";
import type { Api } from "../api/client";
import { HierarchyGraph } from "../components/HierarchyGraph";
import { Action, Avatar, Chip, Empty, Icon, Search, Sheet, c, s } from "../components/ui";

export function Teams({
  data,
  onTask,
  initialFocus,
  api,
  offline,
  onSaved,
  onMove,
}: {
  data: Workspace;
  onTask: (id: string) => void;
  initialFocus?: string;
  api: Api;
  offline: boolean;
  onSaved: () => Promise<void>;
  onMove: MoveTask;
}) {
  const [projectId, setProjectId] = useState("all");
  const [mode, setMode] = useState<"Graph" | "Tree" | "Teams">("Graph");
  const [focusId, setFocusId] = useState(initialFocus ?? data.user.id);
  const [path, setPath] = useState<string[]>([initialFocus ?? data.user.id]);
  const [personWork, setPersonWork] = useState<Person | null>(null);
  const [query, setQuery] = useState("");
  const allTasks = data.tasks.filter((t) => projectId === "all" || t.project_id === projectId);
  const descendants = useMemo(() => reportingBranches(data.people), [data.people]);
  const branchTasks = (id: string) => allTasks.filter((t) => descendants.get(id)?.has(t.owner_id));
  const focus = data.people.find((p) => p.id === focusId) ?? data.user;
  const breadcrumbs: Person[] = [focus];
  let breadcrumbParent = parentIds(focus).find((id) => descendants.get(data.user.id)?.has(id));
  while (breadcrumbParent) {
    const ancestor = data.people.find((p) => p.id === breadcrumbParent);
    if (!ancestor) break;
    breadcrumbs.unshift(ancestor);
    breadcrumbParent = parentIds(ancestor).find((id) => descendants.get(data.user.id)?.has(id));
  }
  const renderNode = (person: Person, level: number, ancestors: string[] = []): React.ReactNode => {
    const count = branchTasks(person.id).length;
    if (projectId !== "all" && !count) return null;
    const children = data.people.filter(
      (p) => parentIds(p).includes(person.id) && (projectId === "all" || branchTasks(p.id).length),
    );
    const chain = [...ancestors, person.id];
    const expanded = chain.every((id, index) => path[index] === id);
    const root = person.id === focus.id;
    return (
      <View key={person.id} style={{ gap: 10, marginLeft: level === 0 ? 0 : 14 }}>
        <View
          style={[
            s.card,
            s.row,
            {
              padding: 10,
              backgroundColor: root ? c.dark : expanded ? c.mint : c.white,
              borderColor: expanded ? "#A4C5B6" : c.line,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${person.name}, ${person.title}, ${count} scoped tasks, level ${level + 1}. Open work.`}
            onPress={() => setPersonWork(person)}
            style={[s.row, { flex: 1, minHeight: 52 }]}
          >
            <Avatar name={person.name} dark={root} size={36} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[s.label, { color: root ? c.white : c.ink }]}>
                {person.id === data.user.id ? `${person.name} (you)` : person.name}
              </Text>
              <Text style={[s.muted, { fontSize: 12, color: root ? "#D5E5DC" : c.muted }]}>
                {person.title} / {count} tasks
              </Text>
            </View>
          </Pressable>
          {children.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${person.name}'s branch`}
              accessibilityState={{ expanded }}
              aria-expanded={expanded}
              onPress={() => {
                if (expanded) setPath(chain.slice(0, -1));
                else setPath(chain);
              }}
              style={{
                minWidth: 48,
                minHeight: 48,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon
                name={expanded ? "chevron-down" : "chevron-forward"}
                color={root ? c.white : c.muted}
                size={18}
              />
            </Pressable>
          )}
        </View>
        {expanded && level < 2 && children.map((child) => renderNode(child, level + 1, chain))}
        {expanded && level >= 2 && children.length > 0 && (
          <Action
            secondary
            onPress={() => {
              setFocusId(person.id);
              setPath([person.id]);
            }}
          >
            Open {person.name.split(" ")[0]}'s branch
          </Action>
        )}
      </View>
    );
  };
  const matching = data.people.filter(
    (p) =>
      `${p.name} ${p.title} ${p.team}`.toLowerCase().includes(query.toLowerCase()) &&
      (projectId === "all" || branchTasks(p.id).length > 0),
  );
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 7 }}>
        <Text accessibilityRole="header" style={s.title}>
          {mode === "Teams" ? "Teams" : "Reporting hierarchy"}
        </Text>
        <Text style={s.muted}>
          {mode === "Teams"
            ? "Named groups of people you can filter work by"
            : `${data.user.team} / Your reporting tree`}
        </Text>
      </View>
      <View style={[s.between, { flexWrap: "wrap" }]}>
        <View
          accessibilityRole="tablist"
          style={[s.row, { padding: 4, borderRadius: 13, backgroundColor: "#E8EFEB", gap: 3 }]}
        >
          {(["Graph", "Tree", "Teams"] as const).map((view) => (
            <Pressable
              key={view}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === view }}
              aria-selected={mode === view}
              onPress={() => setMode(view)}
              style={({ pressed }) => ({
                minHeight: 48,
                minWidth: 88,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                paddingHorizontal: 12,
                borderRadius: 10,
                backgroundColor: mode === view ? c.white : "transparent",
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <Icon
                name={
                  view === "Graph"
                    ? "git-network-outline"
                    : view === "Tree"
                      ? "list-outline"
                      : "people-outline"
                }
                color={mode === view ? c.green : c.muted}
                size={18}
              />
              <Text style={[s.label, { color: mode === view ? c.green : c.muted }]}>{view}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {mode === "Teams" ? (
        <TeamsPanel
          data={data}
          api={api}
          offline={offline}
          onSaved={onSaved}
          onTask={onTask}
          onMove={onMove}
          onRetry={onSaved}
        />
      ) : (
      <>
      <Search value={query} onChange={setQuery} placeholder="Find a person or team" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        <Chip
          title="All projects"
          active={projectId === "all"}
          onPress={() => setProjectId("all")}
        />
        {data.projects.map((p) => (
          <Chip
            key={p.id}
            title={p.name}
            active={projectId === p.id}
            onPress={() => setProjectId(p.id)}
          />
        ))}
      </ScrollView>
      <Text style={s.muted}>
        {mode === "Graph"
          ? "Explore the D3 reporting graph. Open a person to see their branch's task board."
          : "Tap a name for work. Tap an arrow to expand a branch. People with multiple managers appear under each manager."}
      </Text>
      {focus.id !== data.user.id && (
        <View style={[s.row, { flexWrap: "wrap" }]}>
          {breadcrumbs.map((person) => (
            <Pressable
              accessibilityRole="button"
              key={person.id}
              onPress={() => {
                setFocusId(person.id);
                setPath([person.id]);
              }}
              style={[s.row, { minHeight: 48 }]}
            >
              <Text style={[s.label, { color: c.green }]}>
                {person.id === data.user.id ? "Your branch" : person.name.split(" ")[0]}
              </Text>
              <Icon name="chevron-forward" size={13} />
            </Pressable>
          ))}
        </View>
      )}
      {mode === "Graph" ? (
        <HierarchyGraph
          people={data.people}
          tasks={allTasks}
          rootId={focus.id}
          involvedOnly={projectId !== "all"}
          query={query}
          onPerson={setPersonWork}
        />
      ) : query ? (
        matching.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => setPersonWork(p)}
            style={[s.card, s.row]}
            accessibilityRole="button"
          >
            <Avatar name={p.name} />
            <View style={{ flex: 1 }}>
              <Text style={s.label}>{p.name}</Text>
              <Text style={s.muted}>
                {p.title} / {branchTasks(p.id).length} tasks
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} />
          </Pressable>
        ))
      ) : (
        renderNode(focus, 0)
      )}
      {mode === "Tree" && !!query && !matching.length && (
        <Empty
          title="No matching people"
          message="Search only includes people in your reporting branch."
          action="Clear search"
          onPress={() => setQuery("")}
        />
      )}
      {mode === "Tree" && !query && projectId !== "all" && !branchTasks(data.user.id).length && (
        <Empty
          title="No involved people"
          message="No tasks from this project are assigned in your branch."
        />
      )}
      </>
      )}
      {personWork && data.people.some((p) => p.id === personWork.id) && (
        <Sheet title={`${personWork.name}'s branch`} onClose={() => setPersonWork(null)}>
          <Text style={s.muted}>
            {personWork.title} / {branchTasks(personWork.id).length} scoped tasks
          </Text>
          <Action
            secondary
            onPress={() => {
              setFocusId(personWork.id);
              setPath([personWork.id]);
              setPersonWork(null);
            }}
          >
            Focus this branch
          </Action>
          <KanbanBoard
            tasks={branchTasks(personWork.id)}
            onTask={(id) => {
              setPersonWork(null);
              onTask(id);
            }}
          />
          {!branchTasks(personWork.id).length && (
            <Empty
              title="No tasks assigned yet"
              message="Work assigned in this branch will appear here."
            />
          )}
        </Sheet>
      )}
    </View>
  );
}
