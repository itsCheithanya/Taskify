import assert from "node:assert/strict";
import { test } from "node:test";
import { boardPeople, filterByOwners, filterTasks, groupTasks, personalTasks, reportingGraph } from "../models/board-model.ts";
import type { Person, Phase, Task } from "../models/types.ts";
import { homeTab, tabs } from "../models/navigation.ts";

test("all workspace roles share navigation including overview, personal work and teams", () => {
  assert.deepEqual(tabs, ["Overview", "My work", "Projects", "Teams", "Inbox"]);
  assert.equal(homeTab, "Overview");
});

const person = (id: string, parent_id: string | null): Person => ({
  id,
  parent_id,
  name: id,
  email: `${id}@orbit.demo`,
  role: parent_id ? "employee" : "ceo",
  title: "Team contributor",
  team: "Engineering",
});
const task = (
  id: string,
  owner_id: string,
  phase: Phase = "Not started",
  overdue = false,
): Task => ({
  id,
  owner_id,
  phase,
  overdue,
  title: `Implement ${id}`,
  project_id: "orion",
  project_name: "Orion",
  owner_name: owner_id,
  due_date: "2027-01-15",
  description: "",
  blocker: "",
  completed_at: null,
  completed_by: null,
  updated_at: "2026-12-01",
  version: 1,
});
const people = [
  person("head", null),
  person("guide", "head"),
  person("leaf", "guide"),
  person("peer", "guide"),
  person("sibling", "head"),
];

test("Kanban groups each task once and puts overdue work ahead of upcoming work", () => {
  const upcoming = { ...task("upcoming", "leaf", "In progress"), due_date: "2027-01-01" };
  const overdue = task("overdue", "leaf", "In progress", true);
  const tasks = [
    upcoming,
    overdue,
    task("done", "leaf", "Done"),
    task("blocked", "leaf", "Blocked"),
  ];
  const groups = groupTasks(tasks);
  assert.deepEqual(
    groups.find((group) => group.phase === "In progress")?.tasks.map((item) => item.id),
    ["overdue", "upcoming"],
  );
  assert.equal(groups.flatMap((group) => group.tasks).length, tasks.length);
  assert.deepEqual(
    tasks.map((item) => item.id),
    ["upcoming", "overdue", "done", "blocked"],
  );
});

test("personal work excludes tasks belonging to reporting descendants", () => {
  const tasks = [task("own", "guide"), task("report", "leaf")];
  assert.deepEqual(personalTasks(tasks, "guide").map((item) => item.id), ["own"]);
  assert.deepEqual(personalTasks(tasks, "head"), []);
});

test("Kanban combines phase or overdue filters with trimmed owner, project and task-ID search", () => {
  const tasks = [task("OR-1", "leaf", "In progress", true), task("OR-2", "peer", "Done")];
  assert.deepEqual(
    filterTasks(tasks, "Overdue", "  LEAF ").map((item) => item.id),
    ["OR-1"],
  );
  assert.deepEqual(
    filterTasks(tasks, "Done", "orion").map((item) => item.id),
    ["OR-2"],
  );
  assert.equal(filterTasks(tasks, "In progress", "OR-2").length, 0);
});

test("D3 graph limits nodes and totals to the selected reporting root and lays out non-overlapping cards", () => {
  const graph = reportingGraph(
    people,
    [task("a", "leaf", "Done"), task("b", "peer"), task("hidden", "sibling", "Blocked", true)],
    "guide",
    false,
    "",
  );
  assert.deepEqual(graph.nodes.map((node) => node.person.id).sort(), ["guide", "leaf", "peer"]);
  assert.equal(graph.edges.length, 2);
  assert.equal(graph.nodes.find((node) => node.person.id === "guide")?.tasks, 2);
  assert.equal(graph.nodes.find((node) => node.person.id === "guide")?.overdue, 0);
  for (const node of graph.nodes) {
    assert(node.x >= 0 && node.x + graph.nodeWidth <= graph.width);
    assert(node.y >= 0 && node.y + graph.nodeHeight <= graph.height);
    for (const other of graph.nodes)
      if (other !== node && other.y === node.y) {
        assert(Math.abs(other.x - node.x) >= graph.nodeWidth);
      }
  }
});

test("D3 graph retains connecting ancestors for search and project filters, and handles empty results", () => {
  const graph = reportingGraph(people, [task("a", "leaf")], "head", true, "leaf");
  assert.deepEqual(
    graph.nodes.map((node) => node.person.id),
    ["head", "guide", "leaf"],
  );
  assert.deepEqual(
    graph.edges.map((edge) => [edge.parentId, edge.childId]),
    [
      ["head", "guide"],
      ["guide", "leaf"],
    ],
  );
  assert.equal(reportingGraph(people, [], "head", true, "").nodes.length, 0);
  assert.equal(reportingGraph(people, [], "head", false, "unknown").nodes.length, 0);
});

test("a malformed reporting cycle cannot recurse indefinitely in the D3 adapter", () => {
  assert.throws(
    () => reportingGraph([person("a", "b"), person("b", "a")], [], "a", false, ""),
    /hierarchy contains a cycle/,
  );
});

test("matrix reporting displays every link but counts shared descendants only once", () => {
  const matrix = [
    person("head", null), person("left", "head"), person("right", "head"),
    { ...person("shared", "left"), parent_ids: ["left", "right"] },
  ];
  const graph = reportingGraph(matrix, [task("one", "shared")], "head", false, "");
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.nodes.find((node) => node.person.id === "head")?.tasks, 1);
  assert.deepEqual(graph.edges.filter((edge) => edge.childId === "shared").map((edge) => edge.parentId).sort(), ["left", "right"]);
  const filtered = reportingGraph(matrix, [task("one", "shared")], "head", true, "shared");
  assert.equal(filtered.nodes.length, 4);
  assert.equal(filtered.edges.length, 4);
});

test("person filter narrows the board to selected owners and lists busiest people first", () => {
  const tasks = [task("A", "leaf"), task("B", "peer"), task("C", "peer"), task("D", "guide")];
  assert.deepEqual(filterByOwners(tasks, []).length, 4);
  assert.deepEqual(filterByOwners(tasks, ["peer", "guide"]).map((item) => item.id), ["B", "C", "D"]);
  assert.deepEqual(
    boardPeople(tasks, people).map(({ person, count }) => [person.id, count]),
    [["peer", 2], ["guide", 1], ["leaf", 1]],
  );
});
