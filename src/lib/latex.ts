import type { AgentDraft, MatchReport, ResumeFact, ResumeWorkspace } from "../domain/types";
import { rankFacts, selectOnePageFacts, selectOnePageSkills } from "./matching";

export function escapeLatex(value: string) {
  const replacements: Record<string, string> = {
    "\\": "\\textbackslash{}",
    "&": "\\&",
    "%": "\\%",
    "$": "\\$",
    "#": "\\#",
    "_": "\\_",
    "{": "\\{",
    "}": "\\}",
    "~": "\\textasciitilde{}",
    "^": "\\textasciicircum{}",
  };
  return Array.from(value, (character) => replacements[character] ?? character).join("");
}

const skillTranslations: Record<string, string> = {
  数据可视化: "Data Visualization",
  统计建模: "Statistical Modeling",
  机器学习: "Machine Learning",
  数据清洗: "Data Cleaning",
  指标体系: "Metrics Framework",
  业务分析: "Business Analysis",
  用户分析: "User Analytics",
  项目管理: "Project Management",
  业务沟通: "Stakeholder Communication",
};

function containsCjk(value: string) {
  return /[\u3400-\u9fff]/.test(value);
}

function englishSkill(value: string) {
  return skillTranslations[value] ?? (containsCjk(value) ? "" : value);
}

function accentRgb(hex: string) {
  const clean = hex.replace("#", "");
  const normalized = clean.length === 6 ? clean : "3157D5";
  return [0, 2, 4].map((index) => Number.parseInt(normalized.slice(index, index + 2), 16)).join(",");
}

function sectionTitle(category: ResumeFact["category"], language: "zh" | "en") {
  const labels = {
    education: ["教育经历", "Education"],
    experience: ["实习与工作经历", "Experience"],
    project: ["项目经历", "Projects"],
    publication: ["论文成果", "Publications"],
    leadership: ["领导力与校园经历", "Leadership"],
    award: ["奖项与荣誉", "Awards"],
  } as const;
  return labels[category][language === "zh" ? 0 : 1];
}

function factBlock(fact: ResumeFact, language: "zh" | "en", draft?: AgentDraft) {
  const title = language === "zh" ? fact.titleZh : fact.titleEn || "";
  const organization = language === "zh"
    ? fact.organizationZh
    : fact.organizationEn || "";
  const draftBullets = draft?.rewrites
    .filter((rewrite) => rewrite.source_fact_ids.includes(fact.id))
    .map((rewrite) => language === "zh" ? rewrite.zh : rewrite.en)
    .filter(Boolean);
  const bullets = draftBullets?.length
    ? draftBullets
    : language === "zh" ? fact.bulletsZh : fact.bulletsEn || [];
  const location = language === "zh" ? fact.location : fact.locationEn;
  return `\\textbf{${escapeLatex(organization)} · ${escapeLatex(title)}}${location ? ` {\\small\\textit{ · ${escapeLatex(location)}}}` : ""}\\hfill ${escapeLatex(fact.period)}\\par
\\begin{itemize}
${bullets.map((bullet) => `  \\item ${escapeLatex(bullet)}`).join("\n")}
\\end{itemize}`;
}

function hasEnglishContent(fact: ResumeFact, draft?: AgentDraft) {
  const hasDraftBullets = draft?.rewrites.some(
    (rewrite) => rewrite.source_fact_ids.includes(fact.id) && Boolean(rewrite.en.trim()),
  );
  return Boolean(
    fact.titleEn?.trim()
      && fact.organizationEn?.trim()
      && (hasDraftBullets || fact.bulletsEn?.some((bullet) => bullet.trim())),
  );
}

export function renderLatex(
  workspace: ResumeWorkspace,
  report: MatchReport,
  language: "zh" | "en",
  draft?: AgentDraft,
) {
  const profile = workspace.profile;
  const rankedFacts = rankFacts(workspace.facts, report);
  const eligibleFacts = language === "en"
    ? rankedFacts.filter((fact) => hasEnglishContent(fact, draft))
    : rankedFacts;
  const outputFacts = selectOnePageFacts(
    eligibleFacts,
    language,
    draft?.selected_fact_ids || [],
  );
  const categories: ResumeFact["category"][] = [
    "education",
    "experience",
    "project",
    "publication",
    "leadership",
    "award",
  ];
  const matchedLabels = new Set(
    report.requirements.filter((item) => item.status !== "gap").map((item) => item.label.toLowerCase()),
  );
  const confirmedSkills = [...profile.skills, ...rankedFacts.flatMap((fact) => fact.skills)]
    .filter((skill, index, all) => all.indexOf(skill) === index);
  const rankedSkills = [...(draft?.skills.length ? draft.skills : confirmedSkills)]
    .sort((a, b) => {
      const aMatched = matchedLabels.has(a.toLowerCase()) ? 1 : 0;
      const bMatched = matchedLabels.has(b.toLowerCase()) ? 1 : 0;
      return bMatched - aMatched;
    })
    .map((skill) => language === "en" ? englishSkill(skill) : skill)
    .filter(Boolean);
  const skills = selectOnePageSkills(rankedSkills, language);
  const name = language === "zh" ? profile.nameZh : profile.nameEn || profile.nameZh;
  const headline = language === "zh" ? profile.headlineZh : profile.headlineEn || "";
  const location = language === "zh" ? profile.location : profile.locationEn;
  const contact = [profile.email, profile.phone, location, ...profile.links]
    .filter((value): value is string => Boolean(value))
    .map(escapeLatex)
    .join(" \\textbar{} ");
  const documentClass = language === "zh"
    ? "\\documentclass[10pt,a4paper,fontset=fandol]{ctexart}"
    : "\\documentclass[10pt,a4paper]{article}";

  const sections = categories
    .map((category) => {
      const facts = outputFacts.filter((fact) => fact.category === category);
      if (!facts.length) return "";
      return `\\resumesection{${sectionTitle(category, language)}}\n${facts.map((fact) => factBlock(fact, language, draft)).join("\n")}`;
    })
    .filter(Boolean)
    .join("\n");

  const skillTitle = language === "zh" ? "专业技能" : "Skills";
  return `${documentClass}
\\usepackage[margin=1.35cm]{geometry}
\\usepackage{enumitem}
\\usepackage{xcolor}
\\usepackage[hidelinks]{hyperref}
\\definecolor{accent}{RGB}{${accentRgb(workspace.settings.accent)}}
\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0pt}
\\setlist[itemize]{leftmargin=1.25em,itemsep=1.2pt,topsep=2pt,parsep=0pt}
\\newcommand{\\resumesection}[1]{\\vspace{5pt}{\\large\\bfseries #1}\\par\\vspace{1pt}{\\color{accent}\\hrule height 1.1pt}\\vspace{3pt}}
\\begin{document}
\\begin{center}
  {\\LARGE\\bfseries ${escapeLatex(name)}}\\par
  \\vspace{2pt}${escapeLatex(headline)}\\par
  \\vspace{2pt}{\\small ${contact}}
\\end{center}
${sections}
\\resumesection{${skillTitle}}
${skills.map(escapeLatex).join(" · ")}
\\end{document}
`;
}
