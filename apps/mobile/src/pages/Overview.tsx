import React from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import type { Filter, Workspace } from "../models/types";
import { parentIds } from "../models/board-model";
import { Avatar, Empty, Icon, Progress, c, s } from "../components/ui";
import { ProjectCard } from "../components/ProjectCard";
import { TaskLegend } from "../components/TaskLegend";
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
