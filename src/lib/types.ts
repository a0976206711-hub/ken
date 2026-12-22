export type Project = {
  id: string;
  name: string;
};

export type Task = {
  id: string;
  name: string;
  phaseId: string;
  designStage: string;
  majorItem: string;
  taskType: string;
  startDate: string;
  durationDays: number;
  status: string;
  remarks: string;
  assignee: string;
};

export type AppState = {
  projects: Project[];
  tasks: Task[];
  revision: number;
  savedAt: string;
};

export type TaskPatch = Partial<Omit<Task, "id">>;
