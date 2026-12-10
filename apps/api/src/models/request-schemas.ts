import { z } from "zod";
import { phases } from "./scope.ts";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date (YYYY-MM-DD).");
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const teamSchema = z.object({
      name: z.string().trim().min(2, "Team name needs at least 2 characters.").max(60),
      member_ids: z.array(z.string()).max(200),
    });

// Accepts international formats such as +91 98765 43210; blank input clears the number.
const phoneSchema = z.string().trim().max(32)
  .transform((value) => value.replace(/[\s().-]/g, ""))
  .pipe(z.union([z.literal(""), z.string().regex(/^\+?[0-9]{7,15}$/, "Enter a valid phone number, e.g. +919876543210.")]))
  .transform((value) => value || null);

export const requestSchemas = {
  login: z
  .object({ email: z.string().trim().min(3).max(254), password: z.string().min(1).max(256) }),
  signup: z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
    password: z.string().min(12).max(256),
    title: z.string().trim().min(2).max(100),
    team: z.string().trim().min(2).max(100),
    phone: phoneSchema.optional(),
  }),
  profile: z.object({ phone: phoneSchema.nullable() }),
  updateTask: z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
    project_id: z.string().min(1).optional(),
    owner_id: z.string().min(1).optional(),
    due_date: dateSchema.optional(),
    description: z.string().trim().max(5000).optional(),
    phase: z.enum(phases).optional(),
    blocker: z.string().trim().max(1000).optional(),
    version: z.number().int().positive(),
  }),
  comment: z.object({ message: z.string().trim().min(1).max(2000) }),
  createTask: z
  .object({
    title: z.string().trim().min(2).max(150),
    project_id: z.string(),
    owner_id: z.string(),
    due_date: dateSchema,
    description: z.string().trim().max(5000).default(""),
    phase: z.enum(phases).default("Not started"),
    blocker: z.string().trim().max(1000).default(""),
  })
  .refine((value) => value.phase !== "Blocked" || value.blocker.length >= 3, {
    message: "Add a short reason for the blocker.",
    path: ["blocker"],
  }),
  createProject: z
  .object({
    name: z.string().trim().min(2).max(100),
    owner_id: z.string(),
    due_date: dateSchema,
  }),
  updateProject: z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    due_date: dateSchema.optional(),
    phase: z.enum(["Done", "In progress", "Not started"]).optional(),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: "Nothing to update.",
  }),
  preferences: z
  .object({
    daily_time: timeSchema,
    push: z.boolean(),
    urgent: z.boolean(),
    quiet_start: timeSchema,
    quiet_end: timeSchema,
    muted_projects: z.array(z.string()).max(500),
    project_filter: z.enum(["All", "Overdue", "Done", "In progress", "Not started"]),
    task_filter: z.enum(["All", "Overdue", "Done", "In progress", "Not started", "Blocked"]),
  }),
  device: z
  .object({ token: z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/) }),
  reportingEmail: z.object({ email: z.string().trim().email().max(254) }),
  accept: z.object({ accept: z.boolean() }),
  identity: z.object({ identity: z.string().trim().min(1).max(254) }),
  impersonate: z.object({ personId: z.string().min(1) }),
  createTeam: teamSchema,
  updateTeam: teamSchema.partial(),
};

export type RequestBody<K extends keyof typeof requestSchemas> = z.output<(typeof requestSchemas)[K]>;
