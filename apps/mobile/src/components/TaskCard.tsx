import React from "react";
import type { Task } from "../models/types";
import { KanbanTaskCard } from "./KanbanBoard";

export function TaskCard({ task, onPress }: { task: Task; onPress: () => void }) {
  return <KanbanTaskCard task={task} onOpen={onPress} />;
}
