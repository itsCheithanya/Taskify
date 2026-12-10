export const postgresTables = [
  "users",
  "projects",
  "tasks",
  "sessions",
  "delegates",
  "delegate_requests",
  "impersonation_requests",
  "reporting_links",
  "reporting_requests",
  "activity",
  "preferences",
  "notifications",
  "devices",
] as const;

export const postgresSchema = `
CREATE TABLE users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('ceo','manager','employee')),
  title TEXT NOT NULL, team TEXT NOT NULL,
  parent_id TEXT REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED, username TEXT UNIQUE
);
CREATE TABLE projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id),
  branch_id TEXT NOT NULL REFERENCES users(id), due_date TEXT NOT NULL,
  phase TEXT NOT NULL DEFAULT 'Not started' CHECK(phase IN ('Done','In progress','Not started'))
);
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  phase TEXT NOT NULL CHECK(phase IN ('Done','In progress','Not started','Blocked')),
  due_date TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', blocker TEXT NOT NULL DEFAULT '',
  completed_at TEXT, completed_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX tasks_owner ON tasks(owner_id);
CREATE INDEX tasks_project ON tasks(project_id);
CREATE INDEX users_parent ON users(parent_id);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL,
  impersonator_id TEXT REFERENCES users(id)
);
CREATE TABLE delegates (
  owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id)
);
CREATE TABLE delegate_requests (
  owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id),
  CHECK(owner_id <> delegate_id)
);
CREATE TABLE impersonation_requests (
  owner_id TEXT NOT NULL REFERENCES users(id), delegate_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY (owner_id, delegate_id),
  CHECK(owner_id <> delegate_id)
);
CREATE TABLE reporting_links (
  user_id TEXT NOT NULL REFERENCES users(id), manager_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY(user_id, manager_id), CHECK(user_id <> manager_id)
);
CREATE INDEX reporting_links_manager ON reporting_links(manager_id);
CREATE TABLE reporting_requests (
  user_id TEXT NOT NULL REFERENCES users(id), manager_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, PRIMARY KEY(user_id, manager_id), CHECK(user_id <> manager_id)
);
CREATE TABLE activity (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
  actor_id TEXT NOT NULL REFERENCES users(id), message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id), daily_time TEXT NOT NULL DEFAULT '09:00',
  push INTEGER NOT NULL DEFAULT 0, urgent INTEGER NOT NULL DEFAULT 1,
  quiet_start TEXT NOT NULL DEFAULT '20:00', quiet_end TEXT NOT NULL DEFAULT '08:00',
  muted_projects TEXT NOT NULL DEFAULT '[]', project_filter TEXT NOT NULL DEFAULT 'All',
  task_filter TEXT NOT NULL DEFAULT 'All'
);
CREATE TABLE notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), project_id TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL, snapshot TEXT NOT NULL, scope_key TEXT NOT NULL, created_at TEXT NOT NULL,
  read_at TEXT, push_sent INTEGER NOT NULL DEFAULT 0, UNIQUE(user_id, project_id, kind, created_at)
);
CREATE TABLE devices (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id)
);
`;

export const schemaVersion = 9;

// v8 adds named teams on top of the v7 base schema.
export const postgresTeamsSchema = `
CREATE TABLE teams (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE team_members (
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX team_members_user ON team_members(user_id);
`;

// v9 adds an optional contact phone number to users.
export const postgresPhoneSchema = `ALTER TABLE users ADD COLUMN phone TEXT;`;
