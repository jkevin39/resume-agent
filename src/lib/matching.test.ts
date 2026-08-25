import { describe, expect, it } from "vitest";
import { demoWorkspace } from "../domain/demo";
import { analyzeJobDescription, detectLanguage, rankFacts, selectOnePageFacts } from "./matching";

describe("job matching", () => {
  it("detects the dominant language", () => {
    expect(detectLanguage("熟练使用 Python 与 SQL 完成数据分析")).toBe("zh");
    expect(detectLanguage("Build dashboards with Python and SQL for business teams")).toBe("en");
  });

  it("links requirements to confirmed evidence", () => {
    const report = analyzeJobDescription(
      "使用 Python、SQL 和 Excel 进行数据清洗",
      demoWorkspace.facts,
      demoWorkspace.profile.skills,
    );
    expect(report.requirements.find((item) => item.label === "Python")?.status).toBe("matched");
    expect(report.requirements.find((item) => item.label === "Excel")?.status).toBe("matched");
  });

  it("uses token boundaries for short technical terms", () => {
    const report = analyzeJobDescription("JavaScript and React", [], []);
    expect(report.requirements.some((item) => item.label === "JavaScript")).toBe(true);
    expect(report.requirements.some((item) => item.label === "Java")).toBe(false);
  });

  it("selects a bounded subset for a one-page resume", () => {
    const expandedFacts = [
      ...demoWorkspace.facts,
      ...Array.from({ length: 12 }, (_, index) => ({
        ...demoWorkspace.facts[2],
        id: `extra-project-${index}`,
        bulletsZh: ["使用 Python 完成长篇项目分析并保留可追溯证据。".repeat(6)],
      })),
    ];
    const report = analyzeJobDescription("Python SQL 数据分析", expandedFacts, demoWorkspace.profile.skills);
    const selected = selectOnePageFacts(rankFacts(expandedFacts, report), "zh");
    expect(selected.some((fact) => fact.category === "education")).toBe(true);
    expect(selected.filter((fact) => fact.category === "project").length).toBeLessThanOrEqual(3);
    expect(selected.length).toBeLessThan(expandedFacts.length);
  });
});
