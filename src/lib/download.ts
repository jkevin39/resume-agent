import type { ApplicationRecord, ResumeWorkspace } from "../domain/types";

export function downloadText(filename: string, content: string, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadWorkspace(workspace: ResumeWorkspace) {
  downloadText(
    `resume-agent-backup-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(workspace, null, 2),
    "application/json;charset=utf-8",
  );
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

export function applicationsToCsv(records: ApplicationRecord[]) {
  const header = ["公司", "岗位", "地点", "状态", "投递日期", "简历版本", "备注"];
  const rows = records.map((record) => [
    record.company,
    record.role,
    record.location,
    record.status,
    record.appliedAt,
    record.resumeVersion,
    record.notes,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}
