import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Person, Team, Workspace } from "./types";
import type { Api } from "./forms";
import type { MoveTask } from "./KanbanBoard";
import { KanbanBoard } from "./KanbanBoard";
import { PeopleFilter } from "./PeopleFilter";
import { filterByOwners } from "./board-model";
import {
  Action,
  Avatar,
  ConfirmDelete,
  Empty,
  ErrorBox,
  Field,
  Icon,
  IconButton,
  Search,
  Sheet,
  c,
  s,
} from "./ui";

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please retry.";

function AvatarStack({ people, max = 4 }: { people: Person[]; max?: number }) {
  return (
    <View style={[s.row, { gap: 0 }]}>
      {people.slice(0, max).map((person, index) => (
        <View
          key={person.id}
          style={{
            marginLeft: index ? -8 : 0,
            borderWidth: 2,
            borderColor: c.white,
            borderRadius: 12,
          }}
        >
          <Avatar name={person.name} size={30} />
        </View>
      ))}
      {people.length > max && (
        <Text style={[s.muted, { marginLeft: 6, fontSize: 12 }]}>+{people.length - max}</Text>
      )}
    </View>
  );
}

export function TeamsPanel({
  data,
  api,
  offline,
  onSaved,
  onTask,
  onMove,
  onRetry,
}: {
  data: Workspace;
  api: Api;
  offline: boolean;
  onSaved: () => Promise<void>;
  onTask: (id: string) => void;
  onMove: MoveTask;
  onRetry: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const supported = Array.isArray(data.teams);
  const teams = data.teams ?? [];
  const members = (team: Team) => data.people.filter((p) => team.member_ids.includes(p.id));
  const teamTasks = (team: Team) => data.tasks.filter((t) => team.member_ids.includes(t.owner_id));
  const search = query.trim().toLowerCase();
  const shown = teams.filter(
    (team) =>
      !search ||
      team.name.toLowerCase().includes(search) ||
      members(team).some((p) => p.name.toLowerCase().includes(search)),
  );
  const open = teams.find((team) => team.id === openId);
  if (!supported)
    return (
      <ErrorBox message="Teams need the latest Orbit server. Redeploy the API, then pull to refresh." />
    );
  return (
    <View style={{ gap: 16 }}>
      <View style={s.between}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text accessibilityRole="header" style={s.h2}>
            Your teams
          </Text>
          <Text style={s.muted}>Group people across the hierarchy and see their work together.</Text>
        </View>
        <IconButton
          filled
          name="add"
          label="Create a team"
          onPress={() => setEditing("new")}
        />
      </View>
      {teams.length > 3 && (
        <Search value={query} onChange={setQuery} placeholder="Find a team or member" />
      )}
      {shown.map((team) => {
        const people = members(team);
        const tasks = teamTasks(team);
        const active = tasks.filter((t) => t.phase !== "Done").length;
        const overdue = tasks.filter((t) => t.overdue).length;
        return (
          <Pressable
            key={team.id}
            accessibilityRole="button"
            accessibilityLabel={`${team.name}, ${people.length} members, ${active} open tasks. Open team board.`}
            onPress={() => setOpenId(team.id)}
            style={({ pressed }) => [s.card, { opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={s.between}>
              <View style={[s.row, { flex: 1 }]}>
                <View style={{ padding: 8, borderRadius: 12, backgroundColor: c.mint }}>
                  <Icon name="people-outline" color={c.green} size={20} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.label}>{team.name}</Text>
                  <Text style={[s.muted, { fontSize: 12 }]}>
                    {people.length} {people.length === 1 ? "member" : "members"} / {active} open
                    {overdue ? ` / ${overdue} overdue` : ""}
                  </Text>
                </View>
              </View>
              <Icon name="chevron-forward" size={18} />
            </View>
            {people.length > 0 && <AvatarStack people={people} />}
          </Pressable>
        );
      })}
      {!teams.length && (
        <Empty
          title="No teams yet"
          message="Create a team to group people and filter their work together."
          action="Create a team"
          onPress={() => setEditing("new")}
        />
      )}
      {!!teams.length && !shown.length && (
        <Empty
          title="No matching teams"
          message="Try another team or member name."
          action="Clear search"
          onPress={() => setQuery("")}
        />
      )}
      {open && !editing && (
        <TeamBoard
          team={open}
          data={data}
          members={members(open)}
          offline={offline}
          onClose={() => setOpenId(null)}
          onEdit={() => setEditing(open)}
          onTask={(id) => {
            setOpenId(null);
            onTask(id);
          }}
          onMove={onMove}
          onRetry={onRetry}
        />
      )}
      {editing && (
        <TeamEditor
          team={editing === "new" ? null : editing}
          data={data}
          api={api}
          offline={offline}
          onClose={() => setEditing(null)}
          onSaved={async (deleted) => {
            await onSaved();
            setEditing(null);
            if (deleted) setOpenId(null);
          }}
        />
      )}
    </View>
  );
}

function TeamBoard({
  team,
  data,
  members,
  offline,
  onClose,
  onEdit,
  onTask,
  onMove,
  onRetry,
}: {
  team: Team;
  data: Workspace;
  members: Person[];
  offline: boolean;
  onClose: () => void;
  onEdit: () => void;
  onTask: (id: string) => void;
  onMove: MoveTask;
  onRetry: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const tasks = data.tasks.filter((t) => team.member_ids.includes(t.owner_id));
  const entries = members.map((person) => ({
    person,
    count: tasks.filter((t) => t.owner_id === person.id).length,
  }));
  const shown = filterByOwners(tasks, selected);
  return (
    <Sheet title={team.name} onClose={onClose} offline={offline} onRetry={() => void onRetry()}>
      <View style={s.between}>
        <Text style={[s.muted, { flex: 1 }]}>
          {members.length} {members.length === 1 ? "member" : "members"} / {tasks.length} tasks
        </Text>
        {team.manageable && (
          <Pressable
            accessibilityRole="button"
            onPress={onEdit}
            style={[s.row, { minHeight: 44, gap: 6 }]}
          >
            <Icon name="create-outline" color={c.green} size={18} />
            <Text style={[s.label, { color: c.green }]}>Edit team</Text>
          </Pressable>
        )}
      </View>
      <PeopleFilter
        entries={entries}
        selected={selected}
        onChange={setSelected}
        userId={data.user.id}
      />
      <KanbanBoard
        tasks={shown}
        onTask={onTask}
        onMove={onMove}
        offline={offline}
        onRetry={onRetry}
      />
      {!shown.length && (
        <Empty
          title={selected.length ? "No tasks for this filter" : "No tasks for this team"}
          message={
            selected.length
              ? "The selected people have no tasks in your scope."
              : "Work assigned to team members in your scope will appear here."
          }
          action={selected.length ? "Clear filter" : undefined}
          onPress={selected.length ? () => setSelected([]) : undefined}
        />
      )}
    </Sheet>
  );
}

function TeamEditor({
  team,
  data,
  api,
  offline,
  onClose,
  onSaved,
}: {
  team: Team | null;
  data: Workspace;
  api: Api;
  offline: boolean;
  onClose: () => void;
  onSaved: (deleted?: boolean) => Promise<void>;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(team?.member_ids ?? [data.user.id]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const search = query.trim().toLowerCase();
  const people = data.people.filter((p) =>
    `${p.name} ${p.title} ${p.team}`.toLowerCase().includes(search),
  );
  const toggle = (id: string) =>
    setMemberIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  async function save() {
    setBusy(true);
    setError("");
    try {
      const body = { name: name.trim(), member_ids: memberIds };
      if (team) await api(`/teams/${encodeURIComponent(team.id)}`, "PATCH", body);
      else await api("/teams", "POST", body);
      await onSaved();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title={team ? "Edit team" : "Create a team"} onClose={onClose} offline={offline}>
      <Field
        label="Team name"
        value={name}
        onChange={setName}
        placeholder="e.g. Platform squad"
        maxLength={60}
      />
      <View style={s.between}>
        <Text style={s.label}>Members</Text>
        <Text style={s.muted}>{memberIds.length} selected</Text>
      </View>
      <Text style={[s.muted, { fontSize: 12 }]}>
        You can add anyone in your reporting scope. Members outside your scope stay on the team.
      </Text>
      {data.people.length > 6 && (
        <Search value={query} onChange={setQuery} placeholder="Search people" />
      )}
      <View style={{ gap: 8 }}>
        {people.map((person) => {
          const active = memberIds.includes(person.id);
          return (
            <Pressable
              key={person.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              aria-checked={active}
              accessibilityLabel={person.name}
              onPress={() => toggle(person.id)}
              style={({ pressed }) => [
                s.row,
                {
                  minHeight: 56,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: active ? c.green : c.line,
                  backgroundColor: active ? c.mint : c.white,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Icon
                name={active ? "checkbox" : "square-outline"}
                color={active ? c.green : c.muted}
                size={22}
              />
              <Avatar name={person.name} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={s.label}>
                  {person.id === data.user.id ? `${person.name} (you)` : person.name}
                </Text>
                <Text style={[s.muted, { fontSize: 12 }]}>{person.title}</Text>
              </View>
            </Pressable>
          );
        })}
        {!people.length && <Text style={s.muted}>No one matches "{query.trim()}".</Text>}
      </View>
      {!!error && <ErrorBox message={error} />}
      <Action
        busy={busy}
        disabled={offline || name.trim().length < 2}
        onPress={() => {
          void save();
        }}
      >
        {team ? "Save team" : "Create team"}
      </Action>
      {team && (
        <ConfirmDelete
          label="Delete team"
          message="People and their tasks stay as they are. Only the grouping is removed."
          disabled={offline || busy}
          onConfirm={async () => {
            await api(`/teams/${encodeURIComponent(team.id)}`, "DELETE");
            await onSaved(true);
          }}
        />
      )}
    </Sheet>
  );
}
