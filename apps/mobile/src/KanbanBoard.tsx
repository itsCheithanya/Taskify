import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Phase, Task } from "./types";
import { boardPhases, groupTasks } from "./board-model";
import {
  Action,
  Avatar,
  Badge,
  Chip,
  ErrorBox,
  Field,
  Icon,
  Sheet,
  c,
  phaseMeta,
  s,
  shortDate,
} from "./ui";

export type MoveTask = (task: Task, phase: Phase, blocker: string) => Promise<void>;
export function KanbanTaskCard({
  task,
  onOpen,
  onMove,
}: {
  task: Task;
  onOpen: () => void;
  onMove?: () => void;
}) {
  const meta = phaseMeta[task.phase];
  return (
    <View
      style={{
        backgroundColor: c.white,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#E5E8EB",
        shadowColor: "#192F38",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.06,
        shadowRadius: 5,
        elevation: 2,
        overflow: "hidden",
      }}
    >
      <View style={{ height: 3, backgroundColor: meta.color, opacity: 0.65 }} />
      <View style={[s.between, { paddingLeft: 15, paddingRight: 4, paddingTop: 4 }]}>
        <View style={[s.row, { flex: 1, gap: 7 }]}>
          <View style={{ padding: 5, backgroundColor: meta.bg, borderRadius: 7 }}>
            <Icon name={meta.icon} color={meta.color} size={15} />
          </View>
          <Text style={{ color: c.muted, fontSize: 12, flex: 1 }}>{task.id}</Text>
        </View>
        {onMove && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Move ${task.title}`}
            onPress={onMove}
            style={({ pressed }) => ({
              width: 48,
              minHeight: 48,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? meta.bg : c.white,
            })}
          >
            <Icon name="swap-horizontal-outline" size={18} color={meta.color} />
          </Pressable>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${task.title}, ${task.phase}, ${task.owner_name}${task.overdue ? ", overdue" : ""}`}
        onPress={onOpen}
        style={({ pressed }) => ({
          padding: 16,
          paddingTop: onMove ? 0 : 10,
          gap: 13,
          opacity: pressed ? 0.65 : 1,
          minHeight: 120,
        })}
      >
        <Text style={{ fontSize: 15, lineHeight: 22, fontWeight: "600", color: c.ink }}>
          {task.title}
        </Text>
        <Text style={{ fontSize: 12, color: c.muted }}>{task.project_name}</Text>
        {task.phase === "Blocked" && !!task.blocker && (
          <View style={{ padding: 9, backgroundColor: c.amberBg, borderRadius: 8 }}>
            <Text style={{ fontSize: 12, lineHeight: 18, color: c.amber }}>{task.blocker}</Text>
          </View>
        )}
        <View style={[s.between, { flexWrap: "wrap" }]}>
          <View style={[s.row, { gap: 7, flex: 1, minWidth: 100 }]}>
            <Avatar name={task.owner_name} size={25} />
            <Text style={{ color: c.muted, fontSize: 12, flexShrink: 1 }}>{task.owner_name}</Text>
          </View>
          <View
            style={[
              s.row,
              {
                gap: 4,
                backgroundColor: task.overdue ? c.redBg : c.bg,
                padding: 5,
                borderRadius: 6,
              },
            ]}
          >
            <Icon
              name={task.overdue ? "alert-circle-outline" : "calendar-outline"}
              size={13}
              color={task.overdue ? c.red : c.muted}
            />
            <Text style={{ fontSize: 11, color: task.overdue ? c.red : c.muted }}>
              {task.overdue ? "Overdue" : shortDate(task.due_date)}
            </Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}
export function KanbanBoard({
  tasks,
  onTask,
  onMove,
  onCreate,
  offline = false,
  onRetry,
  focusPhase,
}: {
  tasks: Task[];
  onTask: (id: string) => void;
  onMove?: MoveTask;
  onCreate?: (phase: Phase) => void;
  offline?: boolean;
  onRetry?: () => Promise<void>;
  focusPhase?: Phase;
}) {
  const [width, setWidth] = useState(320);
  const [active, setActive] = useState(0);
  const [moveId, setMoveId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("Not started");
  const [blocker, setBlocker] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const horizontal = useRef<ScrollView>(null);
  const groups = groupTasks(tasks);
  const columnsFit = width >= 1024;
  const columnWidth = columnsFit ? (width - 42) / 4 : Math.min(304, Math.max(236, width - 24));
  const current = tasks.find((task) => task.id === moveId);
  useEffect(() => {
    if (focusPhase) setActive(boardPhases.indexOf(focusPhase));
  }, [focusPhase]);
  useEffect(() => {
    horizontal.current?.scrollTo({
      x: columnsFit ? 0 : active * (columnWidth + 14),
      animated: false,
    });
  }, [columnWidth, columnsFit, active]);
  function chooseMove(task: Task) {
    setMoveId(task.id);
    setPhase(task.phase);
    setBlocker(task.blocker);
    setVersion(task.version);
    setError("");
  }
  async function save() {
    if (!current || !onMove) return;
    setBusy(true);
    setError("");
    try {
      await onMove({ ...current, version }, phase, blocker);
      setMoveId(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not move this task. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View
      style={{ gap: 12, width: "100%" }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {!columnsFit && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {groups.map((group, index) => (
            <Chip
              key={group.phase}
              title={`${group.phase} ${group.tasks.length}`}
              active={active === index}
              onPress={() => setActive(index)}
            />
          ))}
        </ScrollView>
      )}
      <ScrollView
        ref={horizontal}
        horizontal
        showsHorizontalScrollIndicator={!columnsFit}
        nestedScrollEnabled
        directionalLockEnabled
        snapToInterval={columnsFit ? undefined : columnWidth + 14}
        decelerationRate="fast"
        onMomentumScrollEnd={(event) =>
          setActive(Math.min(3, Math.round(event.nativeEvent.contentOffset.x / (columnWidth + 14))))
        }
        contentContainerStyle={{ gap: 14, alignItems: "flex-start", paddingBottom: 8 }}
      >
        {groups.map((group) => {
          const meta = phaseMeta[group.phase];
          return (
            <View
              key={group.phase}
              accessibilityLabel={`${group.phase} column, ${group.tasks.length} tasks`}
              style={{
                width: columnWidth,
                borderRadius: 19,
                backgroundColor: meta.bg,
                padding: 12,
                paddingTop: 8,
                gap: 10,
              }}
            >
              <View style={[s.between, { minHeight: 48 }]}>
                <View style={[s.row, { gap: 7 }]}>
                  <Icon name={meta.icon} size={19} color={meta.color} />
                  <Text
                    accessibilityRole="header"
                    style={{ fontSize: 13, color: meta.color, fontWeight: "700" }}
                  >
                    {group.phase}
                  </Text>
                  <Text
                    style={{
                      color: meta.color,
                      fontSize: 12,
                      backgroundColor: c.white,
                      borderRadius: 7,
                      minWidth: 22,
                      textAlign: "center",
                      padding: 3,
                    }}
                  >
                    {group.tasks.length}
                  </Text>
                </View>
              </View>
              <ScrollView
                nestedScrollEnabled
                style={{ maxHeight: 620 }}
                contentContainerStyle={{ gap: 11, paddingBottom: 5 }}
                showsVerticalScrollIndicator
              >
                {group.tasks.map((task) => (
                  <KanbanTaskCard
                    key={task.id}
                    task={task}
                    onOpen={() => onTask(task.id)}
                    onMove={onMove ? () => chooseMove(task) : undefined}
                  />
                ))}
                {!group.tasks.length && (
                  <View
                    style={{
                      minHeight: 138,
                      borderWidth: 1,
                      borderStyle: "dashed",
                      borderColor: meta.color,
                      opacity: 0.7,
                      borderRadius: 13,
                      padding: 18,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                    }}
                  >
                    <Icon name="checkmark-done-outline" color={meta.color} size={24} />
                    <Text
                      style={{
                        fontSize: 12,
                        color: meta.color,
                        textAlign: "center",
                        lineHeight: 18,
                      }}
                    >
                      No tasks here.
                      {onCreate ? "\nStart something new below." : "\nYour board stays in sync."}
                    </Text>
                  </View>
                )}
              </ScrollView>
              {onCreate && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Add task to ${group.phase}`}
                  disabled={offline}
                  aria-disabled={offline}
                  onPress={() => onCreate(group.phase)}
                  style={({ pressed }) => ({
                    minHeight: 48,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    paddingHorizontal: 10,
                    borderRadius: 10,
                    backgroundColor: pressed ? c.white : "transparent",
                    opacity: offline ? 0.45 : 1,
                  })}
                >
                  <Icon name="add" size={20} color={meta.color} />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: meta.color }}>
                    Add task
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
      <Text style={[s.muted, { fontSize: 12 }]}>
        {onMove
          ? "Open a card for details. Use its move button to change status."
          : "Open a card to review the work and update its status."}
      </Text>
      {moveId && (
        <Sheet
          title="Move task"
          onClose={() => {
            if (!busy) setMoveId(null);
          }}
          offline={offline}
          onRetry={
            onRetry
              ? () => {
                  void onRetry();
                }
              : undefined
          }
        >
          {!current ? (
            <ErrorBox message="This task is no longer in this view. Close and reopen it from the latest board." />
          ) : (
            <>
              <Text style={s.h2}>{current.title}</Text>
              <Badge phase={current.phase} />
              <Text style={s.muted}>
                Choose a column. The card moves only after the change is saved.
              </Text>
              {boardPhases.map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: phase === p }}
                  aria-checked={phase === p}
                  onPress={() => setPhase(p)}
                  style={({ pressed }) => [
                    s.card,
                    s.between,
                    {
                      backgroundColor: phase === p ? phaseMeta[p].bg : c.white,
                      opacity: pressed ? 0.7 : 1,
                      borderColor: phase === p ? phaseMeta[p].color : c.line,
                    },
                  ]}
                >
                  <View style={s.row}>
                    <Icon name={phaseMeta[p].icon} color={phaseMeta[p].color} />
                    <Text style={s.label}>{p}</Text>
                  </View>
                  <Icon
                    name={phase === p ? "radio-button-on" : "radio-button-off"}
                    color={phaseMeta[p].color}
                  />
                </Pressable>
              ))}
              {phase === "Blocked" && (
                <Field
                  label="Blocker reason (required)"
                  value={blocker}
                  onChange={setBlocker}
                  multiline
                  placeholder="What is preventing progress?"
                />
              )}
              {!!error && <ErrorBox message={error} />}
              <Action
                busy={busy}
                disabled={offline || (phase === "Blocked" && blocker.trim().length < 3)}
                onPress={() => {
                  void save();
                }}
              >
                Move task
              </Action>
            </>
          )}
        </Sheet>
      )}
    </View>
  );
}
