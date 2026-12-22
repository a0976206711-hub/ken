"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  CircleCheck,
  Cloud,
  Download,
  Funnel,
  LayoutGrid,
  MessageSquareWarning,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  SquareChartGantt,
  Trash2,
} from "lucide-react";
import {
  ALL_MAJOR_ITEMS,
  DEFAULT_ASSIGNEES,
  DESIGN_STAGES,
  STAGE_BADGE_MAP,
  STAGE_BAR_MAP,
  STATUS_OPTIONS,
  TASK_TYPES,
  getStageFromMajor,
  getStatusStyle,
} from "@/lib/constants";
import { exportTasksCsv } from "@/lib/csv";
import type { AppState, Project, Task, TaskPatch } from "@/lib/types";

type SyncStatus = "synced" | "saving" | "offline";
type ColKey =
  | "index"
  | "name"
  | "project"
  | "stage"
  | "major"
  | "startDate"
  | "status"
  | "remarks"
  | "assignee"
  | "actions";

const TEXT_FIELDS = new Set(["name", "remarks"]);

function nowLabel() {
  return new Date().toLocaleTimeString("zh-TW", { hour12: false });
}

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "操作失敗";
  } catch {
    return "操作失敗";
  }
}

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("saving");
  const [lastSavedAt, setLastSavedAt] = useState(nowLabel);
  const [toastMsg, setToastMsg] = useState("");
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [filterPhase, setFilterPhase] = useState("all");
  const [filterStage, setFilterStage] = useState("all");
  const [filterMajor, setFilterMajor] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [newTaskName, setNewTaskName] = useState("");
  const [newPhaseId, setNewPhaseId] = useState("p_3");
  const [newDesignStage, setNewDesignStage] = useState("規劃設計");
  const [newMajorItem, setNewMajorItem] = useState("產品定位");
  const [newTaskType, setNewTaskType] = useState("發包");
  const [newStartDate, setNewStartDate] = useState("2026-12-22");
  const [newStatus, setNewStatus] = useState("未開始");
  const [newRemarks, setNewRemarks] = useState("");
  const [newAssignee, setNewAssignee] = useState("伊婷");
  const [showAddProjectModal, setShowAddProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [editProjectName, setEditProjectName] = useState("");
  const [deletingProject, setDeletingProject] = useState<{ id: string; name: string; taskCount: number } | null>(
    null,
  );
  const [zoomMode, setZoomMode] = useState<"day" | "week" | "month">("week");
  const [colWidths, setColWidths] = useState<Record<ColKey, number>>({
    index: 44,
    name: 220,
    project: 100,
    stage: 104,
    major: 160,
    startDate: 132,
    status: 112,
    remarks: 240,
    assignee: 96,
    actions: 76,
  });

  const resizingRef = useRef<{ key: ColKey; startX: number; startWidth: number } | null>(null);
  const revisionRef = useRef(0);
  const sseOpenRef = useRef(false);
  const pendingWrites = useRef(0);
  const focusedField = useRef<{ taskId: string; field: string } | null>(null);
  const debounceTimers = useRef<Record<string, number>>({});
  const toastTimer = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 2600);
  };

  const applyState = useCallback((state: AppState, preserveFocus = true) => {
    setProjects(state.projects);
    setTasks((prev) => {
      if (!preserveFocus || !focusedField.current) return state.tasks;
      const { taskId, field } = focusedField.current;
      const local = prev.find((task) => task.id === taskId);
      if (!local) return state.tasks;
      return state.tasks.map((task) =>
        task.id === taskId ? { ...task, [field]: local[field as keyof Task] } : task,
      );
    });
    revisionRef.current = state.revision;
    setLastSavedAt(nowLabel());
    setLoaded(true);
    if (pendingWrites.current === 0) {
      setSyncStatus(sseOpenRef.current || navigator.onLine ? "synced" : "offline");
    }
  }, []);

  const fetchState = useCallback(
    async (opts?: { silent?: boolean; toast?: boolean }) => {
      try {
        if (!opts?.silent) setSyncStatus("saving");
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) throw new Error(await readError(response));
        const state = (await response.json()) as AppState;
        applyState(state);
        if (opts?.toast) showToast(`已同步儲存於 ${nowLabel()}`);
        return state;
      } catch {
        setSyncStatus("offline");
        if (opts?.toast) showToast("同步失敗，請確認網路連線");
        return null;
      }
    },
    [applyState],
  );

  const withSave = async (work: () => Promise<void>, failMessage: string) => {
    pendingWrites.current += 1;
    setSyncStatus("saving");
    try {
      await work();
      pendingWrites.current = Math.max(0, pendingWrites.current - 1);
      if (pendingWrites.current === 0) {
        setSyncStatus(sseOpenRef.current ? "synced" : navigator.onLine ? "synced" : "offline");
        setLastSavedAt(nowLabel());
      }
    } catch (error) {
      pendingWrites.current = Math.max(0, pendingWrites.current - 1);
      setSyncStatus("offline");
      showToast(error instanceof Error ? error.message : failMessage);
      await fetchState({ silent: true });
    }
  };

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  useEffect(() => {
    let closed = false;
    let source: EventSource | null = null;
    let retry = 1000;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      source = new EventSource("/api/events");
      source.onopen = () => {
        sseOpenRef.current = true;
        retry = 1000;
        if (pendingWrites.current === 0) setSyncStatus("synced");
      };
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { type?: string; revision?: number };
          if (payload.revision && payload.revision !== revisionRef.current) {
            void fetchState({ silent: true });
          }
        } catch {
          // ignore malformed events
        }
      };
      source.onerror = () => {
        sseOpenRef.current = false;
        source?.close();
        if (pendingWrites.current === 0) setSyncStatus("offline");
        if (retryTimer) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(connect, retry);
        retry = Math.min(retry * 2, 15000);
      };
    };

    connect();
    const poll = window.setInterval(() => {
      void fetch("/api/state", { cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) throw new Error("poll failed");
          const state = (await response.json()) as AppState;
          if (state.revision !== revisionRef.current) applyState(state);
          else if (!sseOpenRef.current && pendingWrites.current === 0) setSyncStatus("synced");
        })
        .catch(() => {
          if (!sseOpenRef.current && pendingWrites.current === 0) setSyncStatus("offline");
        });
    }, 2500);

    const onOnline = () => {
      void fetchState({ silent: true });
      connect();
    };
    const onOffline = () => setSyncStatus("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      closed = true;
      source?.close();
      if (retryTimer) window.clearTimeout(retryTimer);
      window.clearInterval(poll);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [applyState, fetchState]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const { key, startX, startWidth } = resizingRef.current;
      const nextWidth = Math.max(44, startWidth + (e.clientX - startX));
      setColWidths((prev) => ({ ...prev, [key]: nextWidth }));
    };
    const onMouseUp = () => {
      resizingRef.current = null;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === newPhaseId)) {
      setNewPhaseId(projects[0].id);
    }
  }, [projects, newPhaseId]);

  const startResize = (key: ColKey, e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = { key, startX: e.clientX, startWidth: colWidths[key] };
  };

  const phaseGroups = useMemo(
    () => projects.map((phase) => ({ phase, tasks: tasks.filter((t) => t.phaseId === phase.id) })),
    [projects, tasks],
  );
  const meetingTasks = useMemo(() => tasks.filter((t) => t.status === "會議議題"), [tasks]);
  const assignees = useMemo(() => {
    const set = new Set(DEFAULT_ASSIGNEES);
    tasks.forEach((t) => t.assignee && set.add(t.assignee));
    return Array.from(set);
  }, [tasks]);
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (filterPhase !== "all" && t.phaseId !== filterPhase) return false;
      if (filterStage !== "all" && t.designStage !== filterStage) return false;
      if (filterMajor !== "all" && t.majorItem !== filterMajor) return false;
      if (filterType !== "all" && t.taskType !== filterType) return false;
      if (filterStatus !== "all" && t.status !== filterStatus) return false;
      if (filterAssignee !== "all" && t.assignee !== filterAssignee) return false;
      return true;
    });
  }, [tasks, filterPhase, filterStage, filterMajor, filterType, filterStatus, filterAssignee]);

  const persistTaskPatch = async (taskId: string, patch: TaskPatch) => {
    await withSave(async () => {
      const response = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) throw new Error(await readError(response));
      const saved = (await response.json()) as Task;
      setTasks((prev) => prev.map((task) => (task.id === taskId ? { ...task, ...saved } : task)));
    }, "儲存任務失敗");
  };

  const saveTask = (taskId: string, patch: TaskPatch) => {
    setTasks((prev) => prev.map((task) => (task.id === taskId ? { ...task, ...patch } : task)));
    const textOnly = Object.keys(patch).every((key) => TEXT_FIELDS.has(key));
    if (textOnly) {
      const timerKey = `${taskId}:${Object.keys(patch).join(",")}`;
      if (debounceTimers.current[timerKey]) window.clearTimeout(debounceTimers.current[timerKey]);
      debounceTimers.current[timerKey] = window.setTimeout(() => {
        void persistTaskPatch(taskId, patch);
      }, 350);
      return;
    }
    void persistTaskPatch(taskId, patch);
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed) {
      showToast("請輸入新專案名稱");
      return;
    }
    if (projects.some((p) => p.name === trimmed)) {
      showToast("已存在相同名稱的專案");
      return;
    }
    await withSave(async () => {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!response.ok) throw new Error(await readError(response));
      const project = (await response.json()) as Project;
      setProjects((prev) => [...prev, project]);
      setNewPhaseId(project.id);
      setNewProjectName("");
      setShowAddProjectModal(false);
      showToast(`已新增專案「${project.name}」並建立專屬甘特圖分頁`);
    }, "新增專案失敗");
  };

  const openRenameProjectModal = (proj: Project) => {
    setEditingProject(proj);
    setEditProjectName(proj.name);
  };

  const handleRenameProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;
    const trimmed = editProjectName.trim();
    if (!trimmed) {
      showToast("專案名稱不能為空");
      return;
    }
    if (projects.some((p) => p.id !== editingProject.id && p.name === trimmed)) {
      showToast("已存在相同名稱的專案");
      return;
    }
    const projectId = editingProject.id;
    await withSave(async () => {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, name: trimmed } : p)));
      showToast(`已將專案重新命名為「${trimmed}」`);
      setEditingProject(null);
      setEditProjectName("");
    }, "重新命名失敗");
  };

  const handleConfirmDeleteProject = async () => {
    if (!deletingProject) return;
    if (projects.length <= 1) {
      showToast("系統至少需保留一個專案");
      setDeletingProject(null);
      return;
    }
    const target = deletingProject;
    await withSave(async () => {
      const response = await fetch(`/api/projects/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await readError(response));
      const remaining = projects.filter((p) => p.id !== target.id);
      setProjects(remaining);
      setTasks((prev) => prev.filter((t) => t.phaseId !== target.id));
      if (newPhaseId === target.id && remaining.length > 0) setNewPhaseId(remaining[0].id);
      if (filterPhase === target.id) setFilterPhase("all");
      if (activeTab === target.id) setActiveTab("overview");
      showToast(`已刪除專案「${target.name}」`);
      setDeletingProject(null);
    }, "刪除專案失敗");
  };

  const deleteTask = async (taskId: string) => {
    await withSave(async () => {
      const response = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await readError(response));
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      showToast("已刪除任務");
    }, "刪除任務失敗");
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskName.trim()) {
      showToast("請輸入任務內容");
      return;
    }
    const payload = {
      name: newTaskName.trim(),
      phaseId: newPhaseId,
      designStage: newDesignStage,
      majorItem: newMajorItem,
      taskType: newTaskType,
      startDate: newStartDate,
      durationDays: 14,
      status: newStatus,
      remarks: newRemarks.trim(),
      assignee: newAssignee,
    };
    await withSave(async () => {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await readError(response));
      const task = (await response.json()) as Task;
      setTasks((prev) => [...prev, task]);
      setNewTaskName("");
      setNewRemarks("");
      showToast("已新增工作並同步至對應專案甘特圖");
    }, "新增任務失敗");
  };

  const jumpToGantt = (task: Task) => {
    setActiveTab(task.phaseId);
    setHighlightedTaskId(task.id);
    window.setTimeout(() => setHighlightedTaskId(null), 2500);
  };

  const isGanttTab = activeTab !== "overview" && activeTab !== "meeting";
  const currentProject = projects.find((p) => p.id === activeTab);
  const ganttTasks = useMemo(
    () => (isGanttTab ? tasks.filter((t) => t.phaseId === activeTab) : []),
    [isGanttTab, tasks, activeTab],
  );
  const dayWidth = zoomMode === "day" ? 32 : zoomMode === "week" ? 14 : 6;
  const timelineRange = useMemo(() => {
    if (ganttTasks.length === 0) {
      const start = new Date("2026-09-01");
      return { start, totalDays: 90 };
    }
    const dates = ganttTasks.map((t) => new Date(t.startDate || "2026-10-01").getTime());
    const minDate = new Date(Math.min(...dates) - 7 * 864e5);
    const maxDate = new Date(Math.max(...dates) + 45 * 864e5);
    const totalDays = Math.max(45, Math.ceil((maxDate.getTime() - minDate.getTime()) / 864e5));
    return { start: minDate, totalDays };
  }, [ganttTasks]);

  const getProjectName = (phaseId: string) => projects.find((p) => p.id === phaseId)?.name || "未分類";

  const manualSync = () => {
    void fetchState({ toast: true });
  };

  const handleExportCsv = () => {
    exportTasksCsv(tasks, projects);
    showToast("已匯出 CSV");
  };

  if (!loaded) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-800 flex items-center justify-center">
        <div className="text-sm text-slate-500">載入專案資料中...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#1E3F35] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-900 truncate">專案工作時程與總覽控管系統</h1>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span
                className={`w-2 h-2 rounded-full ${
                  syncStatus === "synced" ? "bg-emerald-500" : syncStatus === "saving" ? "bg-amber-400 animate-pulse" : "bg-rose-500"
                }`}
              />
              <span>
                {syncStatus === "synced" ? "即時同步中" : syncStatus === "saving" ? "儲存中..." : "離線狀態"} • 共 {tasks.length}{" "}
                項任務 • 已於 {lastSavedAt} 儲存
              </span>
            </div>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto max-w-[55vw]">
          <button
            onClick={() => setActiveTab("overview")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${
              activeTab === "overview" ? "bg-[#1E3F35] text-white shadow-sm" : "text-slate-600 hover:text-[#1E3F35]"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            工作總覽
          </button>
          <button
            onClick={() => setActiveTab("meeting")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${
              activeTab === "meeting" ? "bg-[#1E3F35] text-white shadow-sm" : "text-slate-600 hover:text-[#1E3F35]"
            }`}
          >
            <MessageSquareWarning className="w-3.5 h-3.5" />
            會議議題
            <span className="px-1.5 py-0.2 bg-orange-100 text-orange-700 rounded-full text-[10px]">{meetingTasks.length}</span>
          </button>
          <div className="w-px h-4 bg-slate-300 mx-1 shrink-0" />
          {phaseGroups.map((g) => (
            <button
              key={g.phase.id}
              onClick={() => setActiveTab(g.phase.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${
                activeTab === g.phase.id ? "bg-[#1E3F35] text-white shadow-sm" : "text-slate-600 hover:text-[#1E3F35]"
              }`}
            >
              <SquareChartGantt className="w-3.5 h-3.5" />
              {g.phase.name}
            </button>
          ))}
          <button
            onClick={() => setShowAddProjectModal(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#1E3F35] hover:bg-emerald-50 border border-dashed border-[#1E3F35]/40 transition shrink-0 ml-1"
            title="新增專案"
          >
            <Plus className="w-3.5 h-3.5" />
            新增專案
          </button>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-[#1E3F35] border border-[#1E3F35]/30 transition shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            匯出 CSV
          </button>
          <button
            onClick={manualSync}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1E3F35] hover:bg-[#163028] text-white transition shadow-sm"
          >
            {syncStatus === "saving" ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
            立即同步
          </button>
        </div>
      </header>

      <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
        <button
          onClick={() => setActiveTab("overview")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
            activeTab === "overview" ? "bg-[#1E3F35] text-white" : "bg-slate-100 text-slate-600"
          }`}
        >
          工作總覽
        </button>
        <button
          onClick={() => setActiveTab("meeting")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
            activeTab === "meeting" ? "bg-[#1E3F35] text-white" : "bg-slate-100 text-slate-600"
          }`}
        >
          會議議題 ({meetingTasks.length})
        </button>
        {phaseGroups.map((g) => (
          <button
            key={g.phase.id}
            onClick={() => setActiveTab(g.phase.id)}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
              activeTab === g.phase.id ? "bg-[#1E3F35] text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {g.phase.name}
          </button>
        ))}
        <button
          onClick={() => setShowAddProjectModal(true)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 bg-emerald-50 text-[#1E3F35] border border-dashed border-[#1E3F35]/40"
        >
          <Plus className="w-3.5 h-3.5" />
          新增專案
        </button>
      </div>

      <main className="flex-1 p-4 space-y-4 max-w-[1600px] w-full mx-auto">
        {activeTab === "overview" && (
          <>
            <form onSubmit={handleAddTask} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="text-xs font-bold text-[#1E3F35] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                快速新增工作（送出後即時同步至對應專案甘特圖）
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-10 gap-2.5 items-end">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">任務內容 *</label>
                  <input
                    type="text"
                    value={newTaskName}
                    onChange={(e) => setNewTaskName(e.target.value)}
                    placeholder="例如：景觀工程報價-談總價承攬"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3F35]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">專案 *</label>
                  <select
                    value={newPhaseId}
                    onChange={(e) => setNewPhaseId(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">階段</label>
                  <select
                    value={newDesignStage}
                    onChange={(e) => {
                      const stage = e.target.value;
                      setNewDesignStage(stage);
                      setNewMajorItem(DESIGN_STAGES[stage][0]);
                    }}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.keys(DESIGN_STAGES).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">大項</label>
                  <select
                    value={newMajorItem}
                    onChange={(e) => {
                      const item = e.target.value;
                      setNewMajorItem(item);
                      setNewDesignStage(getStageFromMajor(item));
                    }}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(DESIGN_STAGES).map(([stage, items]) => (
                      <optgroup key={stage} label={stage}>
                        {items.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">類型</label>
                  <select
                    value={newTaskType}
                    onChange={(e) => setNewTaskType(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {TASK_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">立案日期</label>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">狀態</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.label} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">經手人</label>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {assignees.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#1E3F35] hover:bg-[#163028] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1 shadow-sm h-[30px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增
                </button>
              </div>
            </form>

            <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                  <Funnel className="w-3.5 h-3.5" />
                  篩選：
                </span>
                <select
                  value={filterPhase}
                  onChange={(e) => setFilterPhase(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-slate-50"
                >
                  <option value="all">所有專案</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterStage}
                  onChange={(e) => setFilterStage(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-slate-50"
                >
                  <option value="all">所有階段</option>
                  {Object.keys(DESIGN_STAGES).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  value={filterMajor}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFilterMajor(val);
                    if (val !== "all") {
                      setNewMajorItem(val);
                      setNewDesignStage(getStageFromMajor(val));
                    }
                  }}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-slate-50"
                >
                  <option value="all">所有大項</option>
                  {ALL_MAJOR_ITEMS.map(({ item }) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-slate-50"
                >
                  <option value="all">所有類型</option>
                  {TASK_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-slate-50"
                >
                  <option value="all">所有狀態</option>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.label} value={s.label}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select
                  value={filterAssignee}
                  onChange={(e) => setFilterAssignee(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-slate-50"
                >
                  <option value="all">所有經手人</option>
                  {assignees.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs text-slate-500 font-medium">共顯示 {filteredTasks.length} 筆工作</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                    {(
                      [
                        { key: "index", label: "#" },
                        { key: "name", label: "任務內容" },
                        { key: "project", label: "專案" },
                        { key: "stage", label: "階段" },
                        { key: "major", label: "大項" },
                        { key: "startDate", label: "立案日期" },
                        { key: "status", label: "狀態" },
                        { key: "remarks", label: "辦況" },
                        { key: "assignee", label: "經手人" },
                        { key: "actions", label: "操作" },
                      ] as { key: ColKey; label: string }[]
                    ).map((col) => (
                      <th
                        key={col.key}
                        style={{ width: colWidths[col.key] }}
                        className="relative px-2.5 py-2.5 text-left border-r border-slate-200 last:border-r-0 select-none"
                      >
                        {col.label}
                        <div
                          onMouseDown={(e) => startResize(col.key, e)}
                          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[#1E3F35]/40"
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.map((task, idx) => {
                    const stStyle = getStatusStyle(task.status);
                    return (
                      <tr key={task.id} className="border-b border-slate-100 hover:bg-slate-50/80 transition">
                        <td className="px-2.5 py-1.5 text-slate-400 border-r border-slate-100 text-center">{idx + 1}</td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <input
                            type="text"
                            value={task.name}
                            onFocus={() => {
                              focusedField.current = { taskId: task.id, field: "name" };
                            }}
                            onBlur={() => {
                              focusedField.current = null;
                            }}
                            onChange={(e) => saveTask(task.id, { name: e.target.value })}
                            className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:ring-1 focus:ring-[#1E3F35] outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <select
                            value={task.phaseId}
                            onChange={(e) => saveTask(task.id, { phaseId: e.target.value })}
                            className="w-full px-1 py-1 rounded bg-transparent hover:bg-white outline-none"
                          >
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <select
                            value={task.designStage}
                            onChange={(e) => {
                              const nextStage = e.target.value;
                              saveTask(task.id, {
                                designStage: nextStage,
                                majorItem: DESIGN_STAGES[nextStage][0],
                              });
                            }}
                            className={`w-full px-2 py-0.5 rounded-full border text-[11px] font-semibold outline-none ${
                              STAGE_BADGE_MAP[task.designStage] || STAGE_BADGE_MAP["規劃設計"]
                            }`}
                          >
                            {Object.keys(DESIGN_STAGES).map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <select
                            value={task.majorItem}
                            onChange={(e) =>
                              saveTask(task.id, {
                                majorItem: e.target.value,
                                designStage: getStageFromMajor(e.target.value),
                              })
                            }
                            className="w-full px-1 py-1 rounded bg-transparent hover:bg-white outline-none text-[11px]"
                          >
                            {ALL_MAJOR_ITEMS.map(({ item }) => (
                              <option key={item} value={item}>
                                {item}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <input
                            type="date"
                            value={task.startDate}
                            onChange={(e) => saveTask(task.id, { startDate: e.target.value })}
                            className="w-full px-1 py-1 rounded bg-transparent hover:bg-white outline-none text-[11px]"
                          />
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <select
                            value={task.status}
                            onChange={(e) => saveTask(task.id, { status: e.target.value })}
                            className={`w-full px-2 py-0.5 rounded-full border text-[11px] font-semibold text-center outline-none ${stStyle.bg} ${stStyle.text} ${stStyle.border}`}
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s.label} value={s.label}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <input
                            type="text"
                            value={task.remarks}
                            onFocus={() => {
                              focusedField.current = { taskId: task.id, field: "remarks" };
                            }}
                            onBlur={() => {
                              focusedField.current = null;
                            }}
                            onChange={(e) => saveTask(task.id, { remarks: e.target.value })}
                            placeholder="輸入最新辦況..."
                            className="w-full px-1.5 py-1 rounded bg-transparent hover:bg-white focus:bg-white focus:ring-1 focus:ring-[#1E3F35] outline-none"
                          />
                        </td>
                        <td className="px-1.5 py-1 border-r border-slate-100">
                          <select
                            value={task.assignee}
                            onChange={(e) => saveTask(task.id, { assignee: e.target.value })}
                            className="w-full px-2 py-0.5 rounded-full bg-lime-100 text-lime-900 border border-lime-200 text-[11px] font-semibold outline-none"
                          >
                            {assignees.map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => jumpToGantt(task)}
                              className="p-1 text-slate-500 hover:text-[#1E3F35] hover:bg-emerald-50 rounded"
                              title="跳轉至專案甘特圖"
                            >
                              <SquareChartGantt className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => void deleteTask(task.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="刪除任務"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {activeTab === "meeting" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-orange-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-orange-900">
                <MessageSquareWarning className="w-4 h-4 text-orange-600" />
                會議議題彙整表（不分案）
              </div>
              <span className="text-xs font-semibold text-orange-700">共 {meetingTasks.length} 項待議項目</span>
            </div>
            {meetingTasks.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">目前沒有狀態為「會議議題」的項目。</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="px-3 py-2.5 text-left">專案</th>
                      <th className="px-3 py-2.5 text-left">階段 / 大項</th>
                      <th className="px-3 py-2.5 text-left">任務內容</th>
                      <th className="px-3 py-2.5 text-left">立案日期</th>
                      <th className="px-3 py-2.5 text-left">辦況 / 會議決議</th>
                      <th className="px-3 py-2.5 text-left">狀態調整</th>
                      <th className="px-3 py-2.5 text-left">經手人</th>
                    </tr>
                  </thead>
                  <tbody>
                    {meetingTasks.map((task) => (
                      <tr key={task.id} className="border-b border-slate-100 hover:bg-orange-50/20">
                        <td className="px-3 py-2 font-semibold text-slate-700">{getProjectName(task.phaseId)}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold mr-1 ${
                              STAGE_BADGE_MAP[task.designStage] || STAGE_BADGE_MAP["規劃設計"]
                            }`}
                          >
                            {task.designStage}
                          </span>
                          <span className="text-slate-500">{task.majorItem}</span>
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">{task.name}</td>
                        <td className="px-3 py-2 text-slate-500">{task.startDate}</td>
                        <td className="px-3 py-2 min-w-[240px]">
                          <input
                            type="text"
                            value={task.remarks}
                            onFocus={() => {
                              focusedField.current = { taskId: task.id, field: "remarks" };
                            }}
                            onBlur={() => {
                              focusedField.current = null;
                            }}
                            onChange={(e) => saveTask(task.id, { remarks: e.target.value })}
                            className="w-full px-2 py-1 border border-slate-200 rounded-lg focus:border-[#1E3F35] outline-none"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={task.status}
                            onChange={(e) => saveTask(task.id, { status: e.target.value })}
                            className="px-2 py-1 rounded-full bg-orange-100 text-orange-800 border border-orange-200 text-[11px] font-semibold"
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s.label} value={s.label}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 font-medium">{task.assignee}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {isGanttTab && currentProject && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div className="flex items-center gap-2">
                <SquareChartGantt className="w-4 h-4 text-[#1E3F35]" />
                <h2 className="text-sm font-bold text-slate-900">{currentProject.name} — 專案獨立甘特圖</h2>
                <span className="text-xs text-slate-500">（{ganttTasks.length} 項任務）</span>
                <button
                  onClick={() => openRenameProjectModal(currentProject)}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:text-[#1E3F35] hover:bg-emerald-50 border border-slate-200 bg-white transition ml-1"
                  title="重新命名專案"
                >
                  <Pencil className="w-3 h-3" />
                  重新命名
                </button>
                <button
                  onClick={() =>
                    setDeletingProject({
                      id: currentProject.id,
                      name: currentProject.name,
                      taskCount: ganttTasks.length,
                    })
                  }
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 bg-white transition"
                  title="刪除此專案"
                >
                  <Trash2 className="w-3 h-3" />
                  刪除專案
                </button>
              </div>
              <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
                {(
                  [
                    { key: "day", label: "日" },
                    { key: "week", label: "週" },
                    { key: "month", label: "月" },
                  ] as { key: "day" | "week" | "month"; label: string }[]
                ).map((z) => (
                  <button
                    key={z.key}
                    onClick={() => setZoomMode(z.key)}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      zoomMode === z.key ? "bg-[#1E3F35] text-white" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>
            </div>
            {ganttTasks.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-400">
                此專案目前尚無任務，請先至「工作總覽」新增工作並指定此專案。
              </div>
            ) : (
              <div className="flex overflow-x-auto">
                <div className="w-[340px] shrink-0 border-r border-slate-200 bg-white">
                  <div className="h-10 px-3 bg-slate-100 border-b border-slate-200 flex items-center text-xs font-bold text-slate-600">
                    任務名稱 / 設計階段
                  </div>
                  {ganttTasks.map((t) => (
                    <div
                      key={t.id}
                      className={`h-12 px-3 border-b border-slate-100 flex items-center justify-between gap-2 text-xs ${
                        highlightedTaskId === t.id ? "bg-amber-50" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{t.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`px-1.5 py-0.2 rounded-full border text-[10px] font-semibold ${
                              STAGE_BADGE_MAP[t.designStage] || STAGE_BADGE_MAP["規劃設計"]
                            }`}
                          >
                            {t.designStage}
                          </span>
                          <span className="text-[10px] text-slate-400 truncate">{t.majorItem}</span>
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">{t.assignee}</span>
                    </div>
                  ))}
                </div>
                <div className="flex-1 overflow-x-auto bg-slate-50/30">
                  <div style={{ width: timelineRange.totalDays * dayWidth }} className="relative min-w-full">
                    <div className="h-10 bg-slate-100 border-b border-slate-200 relative flex items-center">
                      {Array.from({ length: Math.ceil(timelineRange.totalDays / 7) }).map((_, wIdx) => {
                        const d = new Date(timelineRange.start.getTime() + wIdx * 7 * 864e5);
                        const label = `${d.getMonth() + 1}/${d.getDate()}`;
                        return (
                          <div
                            key={wIdx}
                            style={{ left: wIdx * 7 * dayWidth, width: 7 * dayWidth }}
                            className="absolute top-0 bottom-0 border-r border-slate-200/70 px-1.5 flex items-center text-[10px] text-slate-500 font-medium"
                          >
                            {label}
                          </div>
                        );
                      })}
                    </div>
                    {ganttTasks.map((t) => {
                      const taskStart = new Date(t.startDate || "2026-10-01").getTime();
                      const offsetDays = Math.max(0, (taskStart - timelineRange.start.getTime()) / 864e5);
                      const widthPx = Math.max(24, (t.durationDays || 14) * dayWidth);
                      const barColor = STAGE_BAR_MAP[t.designStage] || STAGE_BAR_MAP["規劃設計"];
                      return (
                        <div
                          key={t.id}
                          className={`h-12 border-b border-slate-100 relative flex items-center ${
                            highlightedTaskId === t.id ? "bg-amber-50/80" : ""
                          }`}
                        >
                          <div
                            style={{ left: offsetDays * dayWidth, width: widthPx }}
                            className={`absolute h-7 rounded-lg ${barColor} text-white text-[11px] font-medium px-2 flex items-center shadow-sm truncate`}
                            title={`${t.name} (${t.startDate}, ${t.durationDays || 14}天)`}
                          >
                            <span className="truncate">{t.name}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {showAddProjectModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleAddProject}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#1E3F35]" />
                新增專案
              </h3>
              <button
                type="button"
                onClick={() => setShowAddProjectModal(false)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">新專案名稱</label>
              <input
                type="text"
                autoFocus
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="例如：清風自來"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#1E3F35]/20 focus:border-[#1E3F35] outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddProjectModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#1E3F35] hover:bg-[#163028] text-white transition shadow-sm"
              >
                建立專案
              </button>
            </div>
          </form>
        </div>
      )}

      {editingProject && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleRenameProject}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[#1E3F35]" />
                重新命名專案
              </h3>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">請輸入新的專案名稱</label>
              <input
                type="text"
                autoFocus
                value={editProjectName}
                onChange={(e) => setEditProjectName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#1E3F35]/20 focus:border-[#1E3F35] outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#1E3F35] hover:bg-[#163028] text-white transition shadow-sm"
              >
                儲存名稱
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingProject && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-rose-700 flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                確認刪除專案
              </h3>
              <button
                type="button"
                onClick={() => setDeletingProject(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              確定要刪除專案 <strong className="text-slate-900">「{deletingProject.name}」</strong> 嗎？
              {deletingProject.taskCount > 0 && (
                <span className="block mt-1 text-rose-600 font-semibold">
                  提醒：此專案底下共有 {deletingProject.taskCount} 項任務，刪除後將一併移除且無法復原。
                </span>
              )}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeletingProject(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteProject()}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition shadow-sm"
              >
                確認刪除
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-4 right-4 bg-[#1E3F35] text-white px-4 py-2 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 z-50">
          <CircleCheck className="w-4 h-4 text-emerald-400" />
          {toastMsg}
        </div>
      )}
    </div>
  );
}
