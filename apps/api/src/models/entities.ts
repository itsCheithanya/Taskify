export type Role = "ceo" | "manager" | "employee";
export type Phase = "Done" | "In progress" | "Not started" | "Blocked";
export interface Person {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string;
  team: string;
  parent_id: string | null;
  username?: string | null;
  phone?: string | null;
}
export interface Task {
  id: string;
  title: string;
  project_id: string;
  owner_id: string;
  phase: Phase;
  due_date: string;
  description: string;
  blocker: string;
  completed_at: string | null;
  completed_by: string | null;
  updated_at: string;
  version: number;
}
export interface Project {
  id: string;
  name: string;
  owner_id: string;
  branch_id: string;
  due_date: string;
  phase: Exclude<Phase, "Blocked">;
}
