import type { Filter, Person, Phase, Task } from "./types.ts";
import { hierarchy, tree } from "d3-hierarchy";

export const boardPhases: Phase[] = ["Not started", "In progress", "Blocked", "Done"];
export function personalTasks(tasks: Task[], userId: string) {
  return tasks.filter((task) => task.owner_id === userId);
}
export function filterTasks(tasks: Task[], filter: Filter, query: string) {
  const search = query.trim().toLowerCase();
  return tasks.filter(
    (task) =>
      (filter === "All" || (filter === "Overdue" ? task.overdue : task.phase === filter)) &&
      `${task.title} ${task.id} ${task.project_name} ${task.owner_name}`
        .toLowerCase()
        .includes(search),
  );
}
export function groupTasks(tasks: Task[]) {
  return boardPhases.map((phase) => ({
    phase,
    tasks: tasks
      .filter((task) => task.phase === phase)
      .sort(
        (a, b) =>
          Number(b.overdue) - Number(a.overdue) ||
          a.due_date.localeCompare(b.due_date) ||
          a.title.localeCompare(b.title),
      ),
  }));
}
export function parentIds(person: Person) {
  return person.parent_ids ?? (person.parent_id ? [person.parent_id] : []);
}
export function reportingBranches(people: Person[]) {
  const result = new Map<string, Set<string>>();
  for (const person of people) {
    const ids = new Set([person.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const child of people)
        if (parentIds(child).some((id) => ids.has(id)) && !ids.has(child.id)) {
          ids.add(child.id);
          changed = true;
        }
    }
    result.set(person.id, ids);
  }
  return result;
}
export function reportingGraph(
  people: Person[],
  tasks: Task[],
  rootId: string,
  involvedOnly: boolean,
  query: string,
  nodeHeight = 154,
) {
  const nodeWidth = 232,
    gap = 28,
    levelGap = 68,
    padding = 28;
  const byId = new Map(people.map((person) => [person.id, person]));
  const branches = reportingBranches(people);
  const reachable = branches.get(rootId) ?? new Set<string>();
  const search = query.trim().toLowerCase();
  const counts = (id: string) => tasks.filter((task) => branches.get(id)?.has(task.owner_id));
  const allowed = new Set<string>();
  for (const person of people) {
    if (!reachable.has(person.id) || (involvedOnly && !counts(person.id).length)) continue;
    if (search && !`${person.name} ${person.title} ${person.team}`.toLowerCase().includes(search))
      continue;
    const pending = [person.id];
    while (pending.length) {
      const current = pending.pop()!;
      if (allowed.has(current) || !reachable.has(current)) continue;
      allowed.add(current);
      const entry = byId.get(current);
      if (entry) pending.push(...parentIds(entry));
    }
  }
  const active = new Set<string>();
  const checked = new Set<string>();
  const checkCycle = (id: string) => {
    if (active.has(id)) throw new Error("Reporting hierarchy contains a cycle.");
    if (checked.has(id)) return;
    active.add(id);
    for (const parent of parentIds(byId.get(id)!)) {
      if (allowed.has(parent)) checkCycle(parent);
    }
    active.delete(id);
    checked.add(id);
  };
  for (const id of allowed) checkCycle(id);
  const treeChildren = new Map<string, string[]>();
  const visited = new Set<string>([rootId]);
  const pending = [rootId];
  while (pending.length) {
    const parent = pending.shift()!;
    for (const child of people) {
      if (allowed.has(child.id) && parentIds(child).includes(parent) && !visited.has(child.id)) {
        visited.add(child.id);
        treeChildren.set(parent, [...(treeChildren.get(parent) ?? []), child.id]);
        pending.push(child.id);
      }
    }
  }
  const nodes: {
    person: Person;
    x: number;
    y: number;
    tasks: number;
    done: number;
    overdue: number;
  }[] = [];
  const edges: {
    parentId: string;
    childId: string;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
  }[] = [];
  if (!allowed.has(rootId)) return { nodes, edges, width: 0, height: 0, nodeWidth, nodeHeight };
  interface Branch {
    person: Person;
    children: Branch[];
  }
  const branch = (id: string, ancestors: Set<string>): Branch => {
    if (ancestors.has(id)) throw new Error("Reporting hierarchy contains a cycle.");
    const path = new Set(ancestors).add(id);
    return { person: byId.get(id)!, children: (treeChildren.get(id) ?? []).map((child) => branch(child, path)) };
  };
  const layout = tree<Branch>().nodeSize([nodeWidth + gap, nodeHeight + levelGap])(
    hierarchy(branch(rootId, new Set())),
  );
  const descendants = layout.descendants();
  const minX = Math.min(...descendants.map((node) => node.x));
  const maxX = Math.max(...descendants.map((node) => node.x));
  for (const point of descendants) {
    const own = counts(point.data.person.id);
    nodes.push({
      person: point.data.person,
      x: point.x - minX + padding,
      y: point.y + padding,
      tasks: own.length,
      done: own.filter((task) => task.phase === "Done").length,
      overdue: own.filter((task) => task.overdue).length,
    });
  }
  for (const { source, target } of layout.links())
    edges.push({
      parentId: source.data.person.id,
      childId: target.data.person.id,
      fromX: source.x - minX + padding + nodeWidth / 2,
      fromY: source.y + padding + nodeHeight,
      toX: target.x - minX + padding + nodeWidth / 2,
      toY: target.y + padding,
    });
  const locations = new Map(nodes.map((node) => [node.person.id, node]));
  for (const node of nodes) {
    for (const parentId of parentIds(node.person)) {
      const parent = locations.get(parentId);
      if (!parent || edges.some((edge) => edge.parentId === parentId && edge.childId === node.person.id)) continue;
      edges.push({
        parentId, childId: node.person.id,
        fromX: parent.x + nodeWidth / 2, fromY: parent.y + nodeHeight,
        toX: node.x + nodeWidth / 2, toY: node.y,
      });
    }
  }
  return {
    nodes,
    edges,
    width: maxX - minX + nodeWidth + padding * 2,
    height: Math.max(...nodes.map((node) => node.y)) + nodeHeight + padding,
    nodeWidth,
    nodeHeight,
  };
}
export function filterByOwners(tasks: Task[], ownerIds: string[]) {
  return ownerIds.length ? tasks.filter((task) => ownerIds.includes(task.owner_id)) : tasks;
}
/** People who own at least one of the tasks, busiest first, with their task counts. */
export function boardPeople(tasks: Task[], people: Person[]) {
  const counts = new Map<string, number>();
  for (const task of tasks) counts.set(task.owner_id, (counts.get(task.owner_id) ?? 0) + 1);
  return people
    .filter((person) => counts.has(person.id))
    .map((person) => ({ person, count: counts.get(person.id)! }))
    .sort((a, b) => b.count - a.count || a.person.name.localeCompare(b.person.name));
}
