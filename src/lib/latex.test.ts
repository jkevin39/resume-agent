import { describe, expect, it } from "vitest";
import { demoWorkspace } from "../domain/demo";
import { renderLatex, escapeLatex } from "./latex";
import { analyzeJobDescription } from "./matching";

describe("latex output", () => {
  it("escapes reserved characters", () => {
    expect(escapeLatex("A&B_10%")) .toBe("A\\&B\\_10\\%");
    expect(escapeLatex("C:\\{draft}")) .toBe("C:\\textbackslash{}\\{draft\\}");
  });

  it("renders an A4 Chinese document", () => {
    const report = analyzeJobDescription("Python SQL 数据分析", demoWorkspace.facts);
    const output = renderLatex(demoWorkspace, report, "zh");
    expect(output).toContain("a4paper");
    expect(output).toContain("示例候选人");
    expect(output).toContain("\\begin{document}");
  });

  it("keeps the English output free of untranslated demo fields", () => {
    const report = analyzeJobDescription("Python SQL data visualization", demoWorkspace.facts);
    const output = renderLatex(demoWorkspace, report, "en");
    expect(output).toContain("Sample Candidate");
    expect(output).toContain("Data Visualization");
    expect(output).toContain("Shanghai");
    expect(output).not.toMatch(/[\u3400-\u9fff]/);
  });
});
