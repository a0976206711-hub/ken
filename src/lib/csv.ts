import type { Project, Task } from "./types";

function csvCell(value: unknown) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function exportTasksCsv(tasks: Task[], projects: Project[]) {
  const projectName = (phaseId: string) => projects.find((p) => p.id === phaseId)?.name || "未分類";
  const header = ["任務內容", "專案", "階段", "大項", "類型", "立案日期", "工期天數", "狀態", "辦況", "經手人"];
  const rows = tasks.map((task) => [
    task.name,
    projectName(task.phaseId),
    task.designStage,
    task.majorItem,
    task.taskType,
    task.startDate,
    task.durationDays,
    task.status,
    task.remarks,
    task.assignee,
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `專案工作時程_${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
