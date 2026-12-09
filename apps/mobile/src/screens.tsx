import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import type { Filter, Notice, Person, Phase, Project, Summary, Task, Workspace } from "./types";
import { KanbanBoard, KanbanTaskCard } from "./KanbanBoard";
import type { MoveTask } from "./KanbanBoard";
import {
  boardPeople,
  filterByOwners,
  filterTasks,
  parentIds,
  personalTasks,
  reportingBranches,
} from "./board-model";
import { PeopleFilter } from "./PeopleFilter";
import { TeamsPanel } from "./teams";
import type { Api } from "./forms";
import { HierarchyGraph } from "./HierarchyGraph";
import {
  Action,
  Avatar,
  Badge,
  Chip,
  Empty,
  ErrorBox,
  Icon,
  IconButton,
  Progress,
  Search,
  Sheet,
  StatGrid,
  c,
  phaseMeta,
  s,
  shortDate,
} from "./ui";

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
export function TaskCard({ task, onPress }: { task: Task; onPress: () => void }) {
  return <KanbanTaskCard task={task} onOpen={onPress} />;
}
function TaskLegend({ summary, onPress }: { summary: Summary; onPress: (f: Filter) => void }) {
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
export function Overview({
  data,
  onProjects,
  onTasks,
  onTeam,
  onProject,
}: {
  data: Workspace;
  onProjects: (f: string) => void;
  onTasks: (f: Filter) => void;
  onTeam: (id?: string) => void;
  onProject: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 1000;
  const { projectSummary: ps, summary, user } = data;
  const teams = data.people.filter((p) => parentIds(p).includes(user.id));
  return (
    <View style={{ gap: 26 }}>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 11, letterSpacing: 1.8, color: c.muted, fontWeight: "600" }}>
          {new Date(`${data.date}T12:00:00`)
            .toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
            .toUpperCase()}
        </Text>
        <Text accessibilityRole="header" style={[s.title, { fontSize: wide ? 38 : 28 }]}>
          Your team, in focus.
        </Text>
        <Text style={s.body}>The big picture. A clear next step.</Text>
      </View>
      <View
        style={[
          s.row,
          {
            backgroundColor: c.white,
            borderWidth: 1,
            borderColor: c.line,
            borderRadius: 12,
            padding: 14,
          },
        ]}
      >
        <Icon
          name="shield-checkmark-outline"
          size={18}
          color={c.green}
        />
        <Text style={[s.label, { flex: 1 }]}>
          {user.team} / Your reporting tree
        </Text>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.green }} />
      </View>
      <View style={{ flexDirection: wide ? "row" : "column", gap: 22, alignItems: "stretch" }}>
        <View style={{ flex: 1.3, gap: 18 }}>
          <View
            style={{
              padding: 23,
              borderRadius: 21,
              backgroundColor: c.dark,
              overflow: "hidden",
              gap: 16,
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                right: -40,
                top: -60,
                width: 220,
                height: 220,
                borderRadius: 110,
                borderWidth: 36,
                borderColor: "#21493F",
              }}
            />
            <View style={s.between}>
              <Text style={{ color: "#DFECE5", fontSize: 14, fontWeight: "500" }}>
                Project health
              </Text>
              <Icon name="pulse-outline" color="#B5D2C2" size={23} />
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => onProjects("All")}
              style={[s.row, { alignItems: "baseline", gap: 14 }]}
            >
              <Text style={{ fontSize: 54, fontWeight: "700", color: c.white, letterSpacing: -2 }}>
                {ps.total}
              </Text>
              <Text style={{ color: "#DFECE5", fontSize: 14, flex: 1 }}>
                projects in your reporting tree
              </Text>
            </Pressable>
            <View style={{ height: 1, backgroundColor: "#42635A" }} />
            <View style={{ flexDirection: "row" }}>
              {(
                [
                  ["Done", ps.done],
                  ["In progress", ps.inProgress],
                  ["Not started", ps.notStarted],
                ] as const
              ).map(([label, count]) => (
                <Pressable
                  key={label}
                  onPress={() => onProjects(label)}
                  accessibilityRole="button"
                  style={{ flex: 1, minHeight: 56, gap: 7 }}
                >
                  <Text style={{ fontSize: 26, fontWeight: "600", color: c.white }}>{count}</Text>
                  <Text style={{ fontSize: 12, color: "#DFECE5" }}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          {summary.overdue > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => onProjects("Overdue")}
              style={[
                s.row,
                {
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: c.redBg,
                  borderWidth: 1,
                  borderColor: "#F0C8CD",
                },
              ]}
            >
              <Icon name="alert-circle" color={c.red} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[s.label, { color: c.red }]}>
                  {summary.overdue} overdue tasks / {ps.overdue} projects
                </Text>
                <Text style={{ fontSize: 12, color: c.red }}>
                  Review the work that needs attention
                </Text>
              </View>
              <Icon name="arrow-forward" color={c.red} size={18} />
            </Pressable>
          )}
          <View style={[s.card, { gap: 16 }]}>
            <View style={s.between}>
              <Text style={s.h2}>Task snapshot</Text>
              <Text style={s.muted}>{summary.total} total</Text>
            </View>
            <Progress summary={summary} segments />
            <TaskLegend summary={summary} onPress={onTasks} />
          </View>
        </View>
        <View style={{ flex: 1, gap: 18 }}>
          <View style={s.between}>
            <Text style={s.h2}>Your teams</Text>
            <Pressable
              onPress={() => onTeam()}
              accessibilityRole="button"
              style={{ minHeight: 48, justifyContent: "center" }}
            >
              <Text style={[s.label, { color: c.green }]}>
                View all <Icon name="arrow-forward" color={c.green} size={13} />
              </Text>
            </Pressable>
          </View>
          {teams.map((person) => (
            <Pressable
              key={person.id}
              accessibilityRole="button"
              onPress={() => onTeam(person.id)}
              style={({ pressed }) => [s.card, s.row, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Avatar name={person.name} size={44} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.label}>{person.team}</Text>
                <Text style={s.muted}>{person.name}</Text>
                <Text style={{ color: c.green, fontSize: 12 }}>{person.title}</Text>
              </View>
              <Icon name="chevron-forward" size={16} />
            </Pressable>
          ))}
          {!teams.length && (
            <Empty
              title="Your reporting view"
              message="Open Teams to view your reporting hierarchy. People in your reporting tree appear here."
            />
          )}
          <View style={[s.row, { marginTop: 6 }]}>
            <Icon name="shield-checkmark-outline" color={c.green} size={17} />
            <Text style={[s.muted, { flex: 1, fontSize: 12 }]}>
              A private view, built around your reporting scope.
            </Text>
          </View>
        </View>
      </View>
      <View style={s.between}>
        <Text style={s.h2}>Projects to keep in view</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => onProjects("All")}
          style={{ minHeight: 48, justifyContent: "center" }}
        >
          <Text style={[s.label, { color: c.green }]}>All projects</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: wide ? "row" : "column", gap: 14 }}>
        {data.projects.slice(0, wide ? 3 : 2).map((p) => (
          <View key={p.id} style={{ flex: 1 }}>
            <ProjectCard project={p} onPress={() => onProject(p.id)} />
          </View>
        ))}
      </View>
    </View>
  );
}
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
export function Inbox({
  data,
  notices,
  onOpen,
  onPreferences,
}: {
  data: Workspace;
  notices: Notice[];
  onOpen: (n: Notice) => void;
  onPreferences: () => void;
}) {
  const [filter, setFilter] = useState("All");
  const filtered = notices.filter(
    (n) =>
      filter === "All" ||
      (filter === "Unread"
        ? !n.read_at
        : filter === "Escalations"
          ? n.kind === "escalation"
          : n.kind === "attention" || n.kind === "reminder"),
  );
  const unread = notices.filter((n) => !n.read_at).length;
  return (
    <View style={{ gap: 22 }}>
      <View style={s.between}>
        <View style={{ gap: 7 }}>
          <Text accessibilityRole="header" style={s.title}>
            Inbox
          </Text>
          <Text style={s.muted}>
            Your scoped project updates
          </Text>
        </View>
        <IconButton
          name="options-outline"
          label="Notification preferences"
          onPress={onPreferences}
        />
      </View>
      <View style={[s.row, { padding: 18, borderRadius: 15, backgroundColor: c.mint }]}>
        <View style={{ backgroundColor: "#D4E7DD", borderRadius: 12, padding: 10 }}>
          <Icon name="sunny-outline" color={c.green} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[s.label, { color: c.green }]}>Your day, with more context.</Text>
          <Text style={[s.muted, { color: c.green }]}>
            Daily brief at {data.preferences.daily_time} / {data.timezone}
          </Text>
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {["All", "Unread", "Attention", "Escalations"].map((f) => (
          <Chip
            key={f}
            title={f === "Unread" ? `Unread ${unread}` : f}
            danger={f === "Attention" || f === "Escalations"}
            active={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </ScrollView>
      {filtered.map((n) => (
        <Pressable
          accessibilityRole="button"
          key={n.id}
          onPress={() => onOpen(n)}
          style={({ pressed }) => [s.card, { opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={s.between}>
            <View style={[s.row, { flex: 1 }]}>
              {!n.read_at && (
                <View
                  accessibilityLabel="Unread"
                  style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.blue }}
                />
              )}
              <Text style={[s.h2, { fontSize: 17, flex: 1 }]}>{n.project_name}</Text>
            </View>
            <Text style={s.muted}>
              {n.kind === "reminder"
                ? "Your overdue tasks"
                : n.kind === "escalation"
                ? "Deadline escalation"
                : n.kind === "attention"
                  ? "Attention"
                  : "Daily brief"}
            </Text>
          </View>
          <Text style={s.muted}>
            {n.team} / {n.owner_name}
          </Text>
          <Text style={[s.muted, { fontSize: 12 }]}>
            Snapshot: {shortDate(n.created_at)}, {n.created_at.slice(11, 16)} / {data.timezone}
          </Text>
          <View style={s.rule} />
          {n.kind === "escalation" || n.kind === "reminder" ? (
            <View style={{ gap: 8 }}>
              <Text style={[s.label, { color: c.red }]}>
                {n.kind === "reminder"
                  ? `${n.reminders.length} of your ${n.reminders.length === 1 ? "tasks is" : "tasks are"} overdue and not completed`
                  : `${n.escalations.length} overdue ${n.escalations.length === 1 ? "task hasn't" : "tasks haven't"} been completed by their assignee`}
              </Text>
              {(n.kind === "reminder" ? n.reminders : n.escalations).map((escalation) => (
                <View
                  key={escalation.taskId}
                  style={[s.between, { backgroundColor: c.redBg, padding: 10, borderRadius: 10 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>{escalation.title}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>
                      {escalation.ownerName} / Due {shortDate(escalation.dueDate)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              {(
                [
                  ["Done", n.summary.done],
                  ["In progress", n.summary.inProgress],
                  ["Not started", n.summary.notStarted],
                  ["Blocked", n.summary.blocked],
                ] as const
              ).map(([phase, count]) => (
                <Text
                  key={phase}
                  style={{ width: "45%", color: phaseMeta[phase].color, fontSize: 14 }}
                >
                  {count} {phase}
                </Text>
              ))}
            </View>
          )}
          <View style={[s.between, { flexWrap: "wrap" }]}>
            <Text style={[s.label, { color: n.summary.overdue ? c.red : c.green, fontSize: 12 }]}>
              {n.summary.overdue ? `${n.summary.overdue} overdue tasks` : "No overdue work"}
            </Text>
            <Text style={[s.label, { color: c.green }]}>
              Review project <Icon name="arrow-forward" color={c.green} size={13} />
            </Text>
          </View>
          {n.changed && (
            <Text style={[s.muted, { color: c.amber }]}>
              Work has changed since this snapshot. Open for live totals.
            </Text>
          )}
        </Pressable>
      ))}
      {!filtered.length && (
        <Empty
          title="You're all caught up"
          message="Grouped project briefs and deadline alerts will appear here. Routine status changes stay out of your way."
        />
      )}
      <View style={{ backgroundColor: c.mint, padding: 18, borderRadius: 14, gap: 5 }}>
        <Text style={[s.label, { color: c.green }]}>Less noise. More context.</Text>
        <Text style={[s.muted, { color: c.green }]}>
          One daily brief. Immediate groups for deadline risk and new blockers.
        </Text>
      </View>
    </View>
  );
}
