import { sql } from "./db";
import { INITIAL_PROJECTS, INITIAL_TASKS, LIMITS } from "./constants";
import { broadcast } from "./events";
import type { AppState, Project, Task, TaskPatch } from "./types";

type ProjectRow = { id: string; name: string };
type TaskRow = {
  id: string;
  name: string;
  phase_id: string;
  design_stage: string;
  major_item: string;
  task_type: string;
  start_date: string;
  duration_days: number;
  status: string;
  remarks: string;
  assignee: string;
};

const ready = globalThis as unknown as { storeReady?: Promise<void> };

function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    name: row.name,
    phaseId: row.phase_id,
    designStage: row.design_stage,
    majorItem: row.major_item,
    taskType: row.task_type,
    startDate: row.start_date,
    durationDays: Number(row.duration_days) || 14,
    status: row.status,
    remarks: row.remarks ?? "",
    assignee: row.assignee ?? "",
  };
}

function clip(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

function requireText(value: unknown, max: number, label: string) {
  const text = clip(value, max);
  if (!text) throw Object.assign(new Error(`${label}不能為空`), { status: 400 });
  return text;
}

async function ensureReady() {
  ready.storeReady ??= (async () => {
    await sql("select 1");
    await seedIfEmpty();
  })().catch((error: unknown) => {
    ready.storeReady = undefined;
    throw error;
  });
  await ready.storeReady;
}

async function seedIfEmpty() {
  const rows = await sql<{ count: string }>("select count(*)::text as count from projects");
  if (Number(rows[0]?.count ?? 0) > 0) return;

  for (const [index, project] of INITIAL_PROJECTS.entries()) {
    await sql("insert into projects (id, name, sort_order) values ($1, $2, $3) on conflict (id) do nothing", [
      project.id,
      project.name,
      index,
    ]);
  }
  for (const [index, task] of INITIAL_TASKS.entries()) {
    await sql(
      `insert into tasks (
        id, name, phase_id, design_stage, major_item, task_type, start_date,
        duration_days, status, remarks, assignee, sort_order
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      on conflict (id) do nothing`,
      [
        task.id,
        task.name,
        task.phaseId,
        task.designStage,
        task.majorItem,
        task.taskType,
        task.startDate,
        task.durationDays,
        task.status,
        task.remarks,
        task.assignee,
        index,
      ],
    );
  }
  await bumpRevision();
}

async function bumpRevision() {
  const rows = await sql<{ value: string }>(
    `insert into app_meta (key, value) values ('revision', '1')
     on conflict (key) do update set value = ((app_meta.value)::int + 1)::text
     returning value`,
  );
  const revision = Number(rows[0]?.value ?? 1);
  broadcast({ type: "change", revision });
  return revision;
}

async function currentRevision() {
  const rows = await sql<{ value: string }>("select value from app_meta where key = 'revision'");
  return Number(rows[0]?.value ?? 0);
}

export async function getState(): Promise<AppState> {
  await ensureReady();
  const projects = await sql<ProjectRow>("select id, name from projects order by sort_order, created_at, id");
  const tasks = await sql<TaskRow>(
    `select id, name, phase_id, design_stage, major_item, task_type, start_date,
            duration_days, status, remarks, assignee
     from tasks order by sort_order, updated_at, id`,
  );
  return {
    projects,
    tasks: tasks.map(mapTask),
    revision: await currentRevision(),
    savedAt: new Date().toISOString(),
  };
}

export async function createProject(nameInput: unknown): Promise<Project> {
  await ensureReady();
  const name = requireText(nameInput, LIMITS.projectName, "專案名稱");
  const count = await sql<{ count: string }>("select count(*)::text as count from projects");
  if (Number(count[0]?.count ?? 0) >= LIMITS.maxProjects) {
    throw Object.assign(new Error("專案數量已達上限"), { status: 400 });
  }
  const existing = await sql("select id from projects where name = $1", [name]);
  if (existing.length > 0) {
    throw Object.assign(new Error("已存在相同名稱的專案"), { status: 409 });
  }
  const id = `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const orderRows = await sql<{ next: number }>("select coalesce(max(sort_order), -1) + 1 as next from projects");
  await sql("insert into projects (id, name, sort_order) values ($1, $2, $3)", [id, name, orderRows[0]?.next ?? 0]);
  await bumpRevision();
  return { id, name };
}

export async function renameProject(id: string, nameInput: unknown): Promise<Project> {
  await ensureReady();
  const name = requireText(nameInput, LIMITS.projectName, "專案名稱");
  const current = await sql<ProjectRow>("select id, name from projects where id = $1", [id]);
  if (current.length === 0) throw Object.assign(new Error("找不到專案"), { status: 404 });
  const clash = await sql("select id from projects where name = $1 and id <> $2", [name, id]);
  if (clash.length > 0) throw Object.assign(new Error("已存在相同名稱的專案"), { status: 409 });
  await sql("update projects set name = $1 where id = $2", [name, id]);
  await bumpRevision();
  return { id, name };
}

export async function deleteProject(id: string) {
  await ensureReady();
  const count = await sql<{ count: string }>("select count(*)::text as count from projects");
  if (Number(count[0]?.count ?? 0) <= 1) {
    throw Object.assign(new Error("系統至少需保留一個專案"), { status: 400 });
  }
  const current = await sql<ProjectRow>("select id, name from projects where id = $1", [id]);
  if (current.length === 0) throw Object.assign(new Error("找不到專案"), { status: 404 });
  await sql("delete from tasks where phase_id = $1", [id]);
  await sql("delete from projects where id = $1", [id]);
  await bumpRevision();
  return current[0];
}

function normalizeTaskInput(input: Record<string, unknown>, fallback?: Task): Task {
  const name = requireText(input.name ?? fallback?.name, LIMITS.taskName, "任務內容");
  const phaseId = clip(input.phaseId ?? fallback?.phaseId, 80);
  if (!phaseId) throw Object.assign(new Error("請選擇專案"), { status: 400 });
  const durationRaw = Number(input.durationDays ?? fallback?.durationDays ?? 14);
  const durationDays = Number.isFinite(durationRaw) ? Math.min(3650, Math.max(1, Math.round(durationRaw))) : 14;
  return {
    id: fallback?.id ?? "",
    name,
    phaseId,
    designStage: clip(input.designStage ?? fallback?.designStage ?? "規劃設計", 40) || "規劃設計",
    majorItem: clip(input.majorItem ?? fallback?.majorItem ?? "產品定位", 40) || "產品定位",
    taskType: clip(input.taskType ?? fallback?.taskType ?? "發包", 20) || "發包",
    startDate: clip(input.startDate ?? fallback?.startDate ?? "2026-12-22", 20) || "2026-12-22",
    durationDays,
    status: clip(input.status ?? fallback?.status ?? "未開始", 20) || "未開始",
    remarks: clip(input.remarks ?? fallback?.remarks ?? "", LIMITS.remarks),
    assignee: clip(input.assignee ?? fallback?.assignee ?? "", LIMITS.assignee),
  };
}

export async function createTask(input: Record<string, unknown>): Promise<Task> {
  await ensureReady();
  const count = await sql<{ count: string }>("select count(*)::text as count from tasks");
  if (Number(count[0]?.count ?? 0) >= LIMITS.maxTasks) {
    throw Object.assign(new Error("任務數量已達上限"), { status: 400 });
  }
  const task = normalizeTaskInput(input);
  const project = await sql("select id from projects where id = $1", [task.phaseId]);
  if (project.length === 0) throw Object.assign(new Error("找不到專案"), { status: 400 });
  const id = clip(input.id, 80) || `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const orderRows = await sql<{ next: number }>("select coalesce(max(sort_order), -1) + 1 as next from tasks");
  await sql(
    `insert into tasks (
      id, name, phase_id, design_stage, major_item, task_type, start_date,
      duration_days, status, remarks, assignee, sort_order
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id,
      task.name,
      task.phaseId,
      task.designStage,
      task.majorItem,
      task.taskType,
      task.startDate,
      task.durationDays,
      task.status,
      task.remarks,
      task.assignee,
      orderRows[0]?.next ?? 0,
    ],
  );
  await bumpRevision();
  return { ...task, id };
}

export async function patchTask(id: string, patch: TaskPatch): Promise<Task> {
  await ensureReady();
  const rows = await sql<TaskRow>(
    `select id, name, phase_id, design_stage, major_item, task_type, start_date,
            duration_days, status, remarks, assignee
     from tasks where id = $1`,
    [id],
  );
  if (rows.length === 0) throw Object.assign(new Error("找不到任務"), { status: 404 });
  const next = normalizeTaskInput(patch as Record<string, unknown>, mapTask(rows[0]));
  if (patch.phaseId) {
    const project = await sql("select id from projects where id = $1", [next.phaseId]);
    if (project.length === 0) throw Object.assign(new Error("找不到專案"), { status: 400 });
  }
  await sql(
    `update tasks set
      name = $1, phase_id = $2, design_stage = $3, major_item = $4, task_type = $5,
      start_date = $6, duration_days = $7, status = $8, remarks = $9, assignee = $10,
      updated_at = now()
     where id = $11`,
    [
      next.name,
      next.phaseId,
      next.designStage,
      next.majorItem,
      next.taskType,
      next.startDate,
      next.durationDays,
      next.status,
      next.remarks,
      next.assignee,
      id,
    ],
  );
  await bumpRevision();
  return { ...next, id };
}

export async function deleteTask(id: string) {
  await ensureReady();
  const rows = await sql("delete from tasks where id = $1 returning id", [id]);
  if (rows.length === 0) throw Object.assign(new Error("找不到任務"), { status: 404 });
  await bumpRevision();
}

export function errorStatus(error: unknown) {
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number") {
    return error.status;
  }
  return 500;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "伺服器錯誤";
}
