export type Phase = "Done" | "In progress" | "Not started" | "Blocked";
export type Filter = "All" | "Overdue" | Phase;
export interface Person {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  role: "ceo" | "manager" | "employee";
  title: string;
  team: string;
  parent_id: string | null;
  parent_ids?: string[];
  phone?: string | null;
}
export interface Summary {
  total: number;
  done: number;
  inProgress: number;
  notStarted: number;
  blocked: number;
  overdue: number;
}
export interface Project {
  id: string;
  name: string;
  owner_id: string;
  branch_id: string;
  assignable_owner_ids: string[];
  owner_name: string;
  team: string;
  due_date: string;
  phase: Exclude<Phase, "Blocked">;
  summary: Summary;
  scope: string;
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
  owner_name: string;
  project_name: string;
  overdue: boolean;
}
export interface Preferences {
  daily_time: string;
  push: number;
  urgent: number;
  quiet_start: string;
  quiet_end: string;
  muted_projects: string;
  project_filter: string;
  task_filter: string;
}
export interface Team {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  /** True when the team's creator is in your reporting scope. */
  manageable: boolean;
  /** Members visible in your scope. */
  member_ids: string[];
}
export interface Workspace {
  user: Person;
  people: Person[];
  projects: Project[];
  tasks: Task[];
  /** Missing when the API predates teams (schema v7). */
  teams?: Team[];
  summary: Summary;
  projectSummary: {
    total: number;
    done: number;
    inProgress: number;
    notStarted: number;
    overdue: number;
  };
  preferences: Preferences;
  timezone: string;
  date: string;
  updatedAt: string;
  pushAvailable: boolean;
  actualUser: Person;
  impersonating: boolean;
  reporting: { managers: Person[]; reports: Person[]; incomingRequests: Person[]; outgoingRequests: Person[] };
  delegation: {
    myDelegates: Person[];
    delegatedToMe: Person[];
    incomingRequests: Person[];
    outgoingRequests: Person[];
    incomingAccessRequests: Person[];
    outgoingAccessRequests: Person[];
  };
}
export interface Escalation {
  taskId: string;
  title: string;
  ownerId: string;
  ownerName: string;
  dueDate: string;
}
export interface Notice {
  id: string;
  project_id: string;
  project_name: string;
  team: string;
  owner_name: string;
  kind: "brief" | "attention" | "escalation" | "reminder" | "due_soon";
  summary: Summary;
  created_at: string;
  read_at: string | null;
  changed: boolean;
  escalations: Escalation[];
  reminders: Escalation[];
  dueSoon: Escalation[];
}
export interface Activity {
  id: string;
  actor_name: string;
  message: string;
  created_at: string;
}
export interface TaskDetail {
  task: Task;
  managers: { name: string }[];
  activity: Activity[];
}

export type MoveTask = (task: Task, phase: Phase, blocker: string) => Promise<void>;
