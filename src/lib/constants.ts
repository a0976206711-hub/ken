export const DESIGN_STAGES: Record<string, string[]> = {
  評估: ["基地分析", "評估與購地", "土地處理"],
  規劃設計: ["產品定位", "草案設計", "立面造型", "專業整合／設計定案", "建設檢核"],
  請照: ["建照前審查", "拆除執照", "建造執照", "變更設計"],
  施工: ["施工圖與開工", "竣工使照"],
};

export const ALL_MAJOR_ITEMS = Object.entries(DESIGN_STAGES).flatMap(([stage, items]) =>
  items.map((item) => ({ stage, item })),
);

export const TASK_TYPES = ["發包", "室內", "行政", "景觀", "建築", "機電"];

export const STATUS_OPTIONS = [
  { label: "未開始", bg: "bg-slate-100", text: "text-slate-600", border: "border-slate-200" },
  { label: "處理中", bg: "bg-amber-100", text: "text-amber-800", border: "border-amber-200" },
  { label: "追蹤中", bg: "bg-purple-100", text: "text-purple-800", border: "border-purple-200" },
  { label: "比議價中", bg: "bg-sky-100", text: "text-sky-800", border: "border-sky-200" },
  { label: "會議議題", bg: "bg-orange-100", text: "text-orange-800", border: "border-orange-200" },
  { label: "已完成", bg: "bg-emerald-100", text: "text-emerald-800", border: "border-emerald-200" },
];

export const STAGE_BADGE_MAP: Record<string, string> = {
  評估: "bg-slate-100 text-slate-700 border-slate-200",
  規劃設計: "bg-blue-50 text-blue-700 border-blue-200",
  請照: "bg-amber-50 text-amber-700 border-amber-200",
  施工: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export const STAGE_BAR_MAP: Record<string, string> = {
  評估: "bg-slate-600",
  規劃設計: "bg-blue-600",
  請照: "bg-amber-500",
  施工: "bg-[#1E3F35]",
};

export const INITIAL_PROJECTS = [
  { id: "p_1", name: "一院香" },
  { id: "p_2", name: "小琉球" },
  { id: "p_3", name: "幾時有" },
];

export const INITIAL_TASKS = [
  {
    id: "t_1",
    name: "景觀工程報價-談總價承攬",
    phaseId: "p_1",
    designStage: "施工",
    majorItem: "施工圖與開工",
    taskType: "發包",
    startDate: "2026-09-23",
    durationDays: 21,
    status: "追蹤中",
    remarks: "勝家已報價，價位修正800萬，12/22提送新報價單",
    assignee: "伊婷",
  },
  {
    id: "t_2",
    name: "客變圖",
    phaseId: "p_1",
    designStage: "規劃設計",
    majorItem: "專業整合／設計定案",
    taskType: "室內",
    startDate: "2026-08-30",
    durationDays: 30,
    status: "未開始",
    remarks: "目前進度3F",
    assignee: "伊婷",
  },
  {
    id: "t_3",
    name: "小琉球家具燈具報價",
    phaseId: "p_2",
    designStage: "施工",
    majorItem: "施工圖與開工",
    taskType: "發包",
    startDate: "2026-10-02",
    durationDays: 18,
    status: "比議價中",
    remarks: "比價完成，等待發包",
    assignee: "伊婷",
  },
  {
    id: "t_4",
    name: "小琉球室內裝修報價",
    phaseId: "p_2",
    designStage: "施工",
    majorItem: "施工圖與開工",
    taskType: "發包",
    startDate: "2026-09-22",
    durationDays: 25,
    status: "比議價中",
    remarks: "10/30 兩家廠商修正報價",
    assignee: "伊婷",
  },
  {
    id: "t_5",
    name: "小琉球室內數量計算",
    phaseId: "p_2",
    designStage: "規劃設計",
    majorItem: "專業整合／設計定案",
    taskType: "室內",
    startDate: "2026-10-01",
    durationDays: 14,
    status: "處理中",
    remarks: "燈光、窗簾、地毯式算中",
    assignee: "伊婷",
  },
  {
    id: "t_6",
    name: "小琉球泳池磚發包",
    phaseId: "p_2",
    designStage: "施工",
    majorItem: "施工圖與開工",
    taskType: "發包",
    startDate: "2026-10-28",
    durationDays: 20,
    status: "處理中",
    remarks: "11/3確認使用嘉利達馬賽克磁磚，合約製作中",
    assignee: "伊婷",
  },
  {
    id: "t_7",
    name: "幾時有燈光發包",
    phaseId: "p_3",
    designStage: "施工",
    majorItem: "施工圖與開工",
    taskType: "發包",
    startDate: "2026-10-30",
    durationDays: 28,
    status: "會議議題",
    remarks: "12/29(二) 燈光設計提案",
    assignee: "伊婷",
  },
  {
    id: "t_8",
    name: "電梯發包-日立、永大",
    phaseId: "p_3",
    designStage: "施工",
    majorItem: "施工圖與開工",
    taskType: "發包",
    startDate: "2026-10-19",
    durationDays: 21,
    status: "處理中",
    remarks: "2026/10/21提供圖說",
    assignee: "ken",
  },
  {
    id: "t_9",
    name: "設計定案 (立面材質) -黃老師",
    phaseId: "p_3",
    designStage: "規劃設計",
    majorItem: "立面造型",
    taskType: "建築",
    startDate: "2026-10-21",
    durationDays: 16,
    status: "會議議題",
    remarks: "等待最終材質確認",
    assignee: "ken",
  },
];

export const DEFAULT_ASSIGNEES = ["伊婷", "ken", "王建築師"];

export const LIMITS = {
  projectName: 80,
  taskName: 200,
  remarks: 2000,
  assignee: 40,
  maxProjects: 200,
  maxTasks: 5000,
};

export function getStatusStyle(status: string) {
  return STATUS_OPTIONS.find((s) => s.label === status) || STATUS_OPTIONS[0];
}

export function getStageFromMajor(majorItem: string) {
  const found = ALL_MAJOR_ITEMS.find((x) => x.item === majorItem);
  return found ? found.stage : "規劃設計";
}
