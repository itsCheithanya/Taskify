import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PixelRatio, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";
import { linkVertical } from "d3-shape";
import type { Person, Task } from "../models/types";
import { reportingGraph } from "../models/board-model";
import { Avatar, Empty, Icon, IconButton, c, s } from "./ui";

export function HierarchyGraph({
  people,
  tasks,
  rootId,
  involvedOnly,
  query,
  onPerson,
}: {
  people: Person[];
  tasks: Task[];
  rootId: string;
  involvedOnly: boolean;
  query: string;
  onPerson: (person: Person) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [viewportWidth, setViewportWidth] = useState(320);
  const graph = useMemo(
    () =>
      reportingGraph(
        people,
        tasks,
        rootId,
        involvedOnly,
        query,
        154 * Math.max(1, PixelRatio.getFontScale()),
      ),
    [people, tasks, rootId, involvedOnly, query],
  );
  const xScroll = useRef<ScrollView>(null),
    yScroll = useRef<ScrollView>(null);
  const centerRoot = useCallback(
    (scale = zoom) => {
      const root = graph.nodes.find((node) => node.person.id === rootId);
      xScroll.current?.scrollTo({
        x: Math.max(0, root ? (root.x + graph.nodeWidth / 2) * scale - viewportWidth / 2 : 0),
        animated: false,
      });
    },
    [graph, rootId, viewportWidth, zoom],
  );
  useEffect(() => {
    centerRoot();
  }, [centerRoot]);
  if (!graph.nodes.length)
    return (
      <Empty
        title="No matching people"
        message="Try another search or project. The graph only includes people in your reporting scope."
      />
    );
  return (
    <View style={{ gap: 12 }}>
      <View style={[s.between, { flexWrap: "wrap" }]}>
        <View style={[s.row, { flex: 1 }]}>
          <Icon name="git-network-outline" size={18} color={c.green} />
          <Text style={s.muted}>{graph.nodes.length} people / Reports-to connections</Text>
        </View>
        <View style={s.row}>
          <IconButton
            name="remove"
            label="Zoom out graph"
            onPress={() =>
              setZoom((value) => Math.max(0.65, Math.round((value - 0.15) * 100) / 100))
            }
          />
          <Text accessibilityLiveRegion="polite" style={s.label}>
            {Math.round(zoom * 100)}%
          </Text>
          <IconButton
            name="add"
            label="Zoom in graph"
            onPress={() =>
              setZoom((value) => Math.min(1.45, Math.round((value + 0.15) * 100) / 100))
            }
          />
          <IconButton
            name="scan-outline"
            label="Reset graph view"
            onPress={() => {
              setZoom(1);
              centerRoot(1);
              yScroll.current?.scrollTo({ y: 0, animated: false });
            }}
          />
        </View>
      </View>
      <View
        onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width - 2)}
        style={{
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 19,
          overflow: "hidden",
          backgroundColor: "#FBFDFC",
          height: 540,
        }}
      >
        <ScrollView
          ref={xScroll}
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          onContentSizeChange={() => centerRoot()}
        >
          <ScrollView
            ref={yScroll}
            nestedScrollEnabled
            style={{ width: Math.max(290, graph.width * zoom) }}
            contentContainerStyle={{ minHeight: 538 }}
            showsVerticalScrollIndicator
          >
            <View
              style={{ width: graph.width * zoom, height: graph.height * zoom, minHeight: 538 }}
            >
              <View
                style={{
                  width: graph.width,
                  height: Math.max(graph.height, 538 / zoom),
                  transform: [{ scale: zoom }],
                  transformOrigin: "top left",
                }}
              >
                <Svg
                  width={graph.width}
                  height={Math.max(graph.height, 538 / zoom)}
                  style={{ position: "absolute" }}
                  accessible={Platform.OS === "web" ? undefined : false}
                  aria-hidden
                >
                  <Defs>
                    <Pattern id="dots" width={20} height={20} patternUnits="userSpaceOnUse">
                      <Circle cx={2} cy={2} r={1} fill="#D9E5DF" />
                    </Pattern>
                  </Defs>
                  <Rect width="100%" height="100%" fill="url(#dots)" />
                  {graph.edges.map((edge) => {
                    return (
                      <Path
                        key={`${edge.parentId}-${edge.childId}`}
                        d={
                          linkVertical()({
                            source: [edge.fromX, edge.fromY],
                            target: [edge.toX, edge.toY],
                          }) ?? undefined
                        }
                        fill="none"
                        stroke="#90ACA0"
                        strokeWidth={2}
                      />
                    );
                  })}
                </Svg>
                {graph.nodes.map((node) => {
                  const root = node.person.id === rootId;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${node.person.name}, ${node.person.title}, ${node.tasks} branch tasks, ${node.done} done, ${node.overdue} overdue. Open branch work.`}
                      key={node.person.id}
                      onPress={() => onPerson(node.person)}
                      style={({ pressed }) => ({
                        position: "absolute",
                        left: node.x,
                        top: node.y,
                        width: graph.nodeWidth,
                        minHeight: graph.nodeHeight,
                        borderRadius: 16,
                        padding: 15,
                        backgroundColor: root ? c.dark : c.white,
                        borderWidth: 1,
                        borderColor: root ? c.dark : "#C7D9D0",
                        gap: 9,
                        opacity: pressed ? 0.7 : 1,
                        shadowColor: c.ink,
                        shadowOffset: { width: 0, height: 3 },
                        shadowOpacity: 0.06,
                        shadowRadius: 6,
                        elevation: 2,
                      })}
                    >
                      <View style={s.row}>
                        <Avatar name={node.person.name} dark={root} size={34} />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              color: root ? c.white : c.ink,
                              fontSize: 14,
                              fontWeight: "700",
                              lineHeight: 20,
                            }}
                          >
                            {node.person.name}
                          </Text>
                          <Text style={{ color: root ? "#D5E5DC" : c.green, fontSize: 12 }}>
                            {node.person.team}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={{ color: root ? "#D5E5DC" : c.muted, fontSize: 12, lineHeight: 18 }}
                      >
                        {node.person.title}
                      </Text>
                      <View
                        style={{
                          height: 4,
                          backgroundColor: root ? "#476C5D" : c.line,
                          borderRadius: 4,
                        }}
                      >
                        <View
                          style={{
                            width: `${node.tasks ? (node.done / node.tasks) * 100 : 0}%`,
                            height: 4,
                            backgroundColor: root ? "#A6D8BA" : "#38865C",
                            borderRadius: 4,
                          }}
                        />
                      </View>
                      <View style={s.between}>
                        <Text style={{ color: root ? "#DFECE5" : c.muted, fontSize: 12 }}>
                          {node.done}/{node.tasks} branch tasks done
                        </Text>
                        <Icon name="arrow-forward" color={root ? c.white : c.green} size={16} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </ScrollView>
        </ScrollView>
      </View>
      <Text style={[s.muted, { fontSize: 12 }]}>
        Lines show reporting relationships, not task dependencies. Scroll to explore; use Tree for a
        linear view. Open a person for their Kanban board.
      </Text>
    </View>
  );
}
