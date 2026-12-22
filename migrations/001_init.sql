create table if not exists projects (
  id text primary key,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists projects_name_unique on projects (name);

create table if not exists tasks (
  id text primary key,
  name text not null,
  phase_id text not null references projects(id) on delete cascade,
  design_stage text not null,
  major_item text not null,
  task_type text not null,
  start_date text not null,
  duration_days integer not null default 14,
  status text not null,
  remarks text not null default '',
  assignee text not null default '',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists tasks_phase_id_idx on tasks (phase_id);

create table if not exists app_meta (
  key text primary key,
  value text not null
);
