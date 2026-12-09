import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Person, Team } from "../models/types";
import { Action, Avatar, Chip, Icon, Search, Sheet, c, s } from "./ui";

export type PersonCount = { person: Person; count: number };
const SLOT = 48;

function Ring({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <View
      style={{
        padding: 2,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: active ? c.green : "transparent",
        backgroundColor: active ? c.mint : "transparent",
      }}
    >
      {children}
    </View>
  );
}

/** Jira-style avatar row: tap people to show only their work; overflow opens a checklist. */
export function PeopleFilter({
  entries,
  selected,
  onChange,
  teams = [],
  userId,
}: {
  entries: PersonCount[];
  selected: string[];
  onChange: (ids: string[]) => void;
  teams?: Team[];
  userId?: string;
}) {
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  if (!entries.length) return null;
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const capacity = Math.max(1, Math.floor((width - SLOT) / SLOT));
  const visible = entries.length <= capacity + 1 ? entries : entries.slice(0, capacity);
  const hidden = entries.length - visible.length;
  const hiddenSelected = entries.slice(visible.length).filter((e) => selected.includes(e.person.id)).length;
  const names = entries.filter((e) => selected.includes(e.person.id));
  const total = names.reduce((sum, e) => sum + e.count, 0);
  const available = new Set(entries.map((e) => e.person.id));
  const usefulTeams = teams
    .map((team) => ({ team, ids: team.member_ids.filter((id) => available.has(id)) }))
    .filter((t) => t.ids.length);
  const search = query.trim().toLowerCase();
  const matches = entries.filter(({ person }) =>
    `${person.name} ${person.title} ${person.team}`.toLowerCase().includes(search),
  );
  const label = (person: Person) => (person.id === userId ? `${person.name} (you)` : person.name);
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.between, { minHeight: SLOT }]}>
        <View
          accessibilityLabel="Filter by assignee"
          style={[s.row, { flex: 1, gap: 0 }]}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        >
          {width > 0 &&
            visible.map(({ person, count }) => {
              const active = selected.includes(person.id);
              return (
                <Pressable
                  key={person.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  aria-checked={active}
                  accessibilityLabel={`${label(person)}, ${count} tasks`}
                  onPress={() => toggle(person.id)}
                  style={({ pressed }) => ({
                    width: SLOT,
                    height: SLOT,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Ring active={active}>
                    <Avatar name={person.name} size={34} dark={active} />
                  </Ring>
                </Pressable>
              );
            })}
          {width > 0 && hidden > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${hidden} more people${hiddenSelected ? `, ${hiddenSelected} selected` : ""}`}
              onPress={() => setOpen(true)}
              style={({ pressed }) => ({
                width: SLOT,
                height: SLOT,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ring active={hiddenSelected > 0}>
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 11,
                    backgroundColor: hiddenSelected ? c.dark : c.slateBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: hiddenSelected ? c.white : c.ink }}>
                    +{hidden}
                  </Text>
                </View>
              </Ring>
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open people filter"
          onPress={() => setOpen(true)}
          style={({ pressed }) => [
            s.row,
            {
              minHeight: SLOT,
              gap: 6,
              paddingHorizontal: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: selected.length ? c.green : c.line,
              backgroundColor: selected.length ? c.mint : c.white,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon name="filter-outline" size={16} color={selected.length ? c.green : c.ink} />
          <Text style={[s.label, { color: selected.length ? c.green : c.ink }]}>
            {selected.length ? `People ${selected.length}` : "People"}
          </Text>
        </Pressable>
      </View>
      {names.length > 0 && (
        <View style={[s.between, { flexWrap: "wrap" }]}>
          <Text style={[s.muted, { flex: 1 }]}>
            Showing {total} {total === 1 ? "task" : "tasks"} for{" "}
            {names.length === 1 ? label(names[0]!.person) : `${names.length} people`}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChange([])}
            style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
          >
            <Text style={[s.label, { color: c.green }]}>Clear filter</Text>
          </Pressable>
        </View>
      )}
      {open && (
        <Sheet title="Filter by people" onClose={() => setOpen(false)}>
          <Search value={query} onChange={setQuery} placeholder="Search people" />
          {usefulTeams.length > 0 && !search && (
            <View style={{ gap: 8 }}>
              <Text style={s.label}>Teams</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {usefulTeams.map(({ team, ids }) => {
                  const active = ids.every((id) => selected.includes(id));
                  return (
                    <Chip
                      key={team.id}
                      title={`${team.name} ${ids.length}`}
                      active={active}
                      onPress={() =>
                        onChange(
                          active
                            ? selected.filter((id) => !ids.includes(id))
                            : [...new Set([...selected, ...ids])],
                        )
                      }
                    />
                  );
                })}
              </View>
            </View>
          )}
          <Text style={s.label}>People</Text>
          <View style={{ gap: 8 }}>
            {matches.map(({ person, count }) => {
              const active = selected.includes(person.id);
              return (
                <Pressable
                  key={person.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: active }}
                  aria-checked={active}
                  accessibilityLabel={`${label(person)}, ${count} tasks`}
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
                    <Text style={s.label}>{label(person)}</Text>
                    <Text style={[s.muted, { fontSize: 12 }]}>{person.title}</Text>
                  </View>
                  <Text style={s.muted}>{count}</Text>
                </Pressable>
              );
            })}
            {!matches.length && <Text style={s.muted}>No one matches "{query.trim()}".</Text>}
          </View>
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Action secondary disabled={!selected.length} onPress={() => onChange([])}>
                Clear filters
              </Action>
            </View>
            <View style={{ flex: 1 }}>
              <Action onPress={() => setOpen(false)}>
                {selected.length ? `Show ${total} ${total === 1 ? "task" : "tasks"}` : "Done"}
              </Action>
            </View>
          </View>
        </Sheet>
      )}
    </View>
  );
}
