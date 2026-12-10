import { Inject, Injectable } from "@nestjs/common";
import type { Person } from "../models/entities.ts";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { summarize } from "../models/scope.ts";
import { refreshInbox } from "./notifications.ts";
import { DATABASE, WorkspaceContext } from "./workspace-context.ts";
import { unavailable } from "./errors.ts";

@Injectable()
export class InboxService {
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    private readonly context: WorkspaceContext,
  ) {}

  async inbox(user: Person) {
    (await refreshInbox(this.db, this.context.timezone, this.context.now()));
    const { tasks, projects } = (await this.context.forUser(user));
    const rows = (await this.db
      .prepare(
        "SELECT id,project_id,kind,snapshot,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC",
      )
      .all(user.id));
    const notifications = rows.flatMap((n) => {
      const project = projects.find((p) => p.id === n.project_id);
      if (!project) return [];
      const snapshot = JSON.parse(String(n.snapshot)) as {
        summary: ReturnType<typeof summarize>;
        taskVersions: string;
        snapshotAt?: string;
        escalations?: {
          taskId: string;
          title: string;
          ownerId: string;
          ownerName: string;
          dueDate: string;
        }[];
        reminders?: {
          taskId: string;
          title: string;
          ownerId: string;
          ownerName: string;
          dueDate: string;
        }[];
        dueSoon?: {
          taskId: string;
          title: string;
          ownerId: string;
          ownerName: string;
          dueDate: string;
        }[];
      };
      const owners = tasks
        .filter((t) => t.project_id === project.id)
        .map((t) => `${t.id}:${t.owner_id}`)
        .sort()
        .join("|");
      if (snapshot.taskVersions !== owners) return [];
      return [
        {
          id: n.id,
          project_id: n.project_id,
          kind: n.kind,
          created_at: snapshot.snapshotAt ?? n.created_at,
          read_at: n.read_at,
          project_name: project.name,
          team: project.team,
          owner_name: project.owner_name,
          summary: snapshot.summary,
          changed: JSON.stringify(snapshot.summary) !== JSON.stringify(project.summary),
          escalations: snapshot.escalations ?? [],
          reminders: snapshot.reminders ?? [],
          dueSoon: snapshot.dueSoon ?? [],
        },
      ];
    });
    notifications.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return { notifications };
  }

  async readNotice(user: Person, id: string) {
    const result = (await this.db
      .prepare("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?")
      .run(new Date().toISOString(), id, user.id));
    if (!result.changes) throw unavailable();
    return { ok: true };
  }
}
