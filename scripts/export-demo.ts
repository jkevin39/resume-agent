import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { demoWorkspace } from "../src/domain/demo";
import { renderLatex } from "../src/lib/latex";
import { analyzeJobDescription } from "../src/lib/matching";

const outputDirectory = resolve("examples");
mkdirSync(outputDirectory, { recursive: true });

const report = analyzeJobDescription(
  "数据分析实习生，熟练使用 Python、SQL、Excel，负责数据清洗、指标体系和数据可视化。",
  demoWorkspace.facts,
  demoWorkspace.profile.skills,
);

writeFileSync(resolve(outputDirectory, "demo-zh-a4.tex"), renderLatex(demoWorkspace, report, "zh"));
writeFileSync(resolve(outputDirectory, "demo-en-a4.tex"), renderLatex(demoWorkspace, report, "en"));
