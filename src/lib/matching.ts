import type { MatchReport, RequirementMatch, ResumeFact } from "../domain/types";

type LexiconEntry = {
  label: string;
  aliases: string[];
  priority: RequirementMatch["priority"];
};

const LEXICON: LexiconEntry[] = [
  { label: "Python", aliases: ["python"], priority: "must" },
  { label: "SQL", aliases: ["sql", "数据库查询"], priority: "must" },
  { label: "Excel", aliases: ["excel", "数据透视表", "vlookup", "xlookup"], priority: "important" },
  { label: "数据清洗", aliases: ["数据清洗", "data cleaning", "data wrangling"], priority: "important" },
  { label: "指标体系", aliases: ["指标体系", "指标口径", "metrics framework", "kpi"], priority: "important" },
  { label: "数据可视化", aliases: ["数据可视化", "dashboard", "看板", "tableau", "power bi"], priority: "important" },
  { label: "统计建模", aliases: ["统计建模", "statistical modeling", "回归", "regression"], priority: "important" },
  { label: "机器学习", aliases: ["机器学习", "machine learning", "xgboost", "聚类", "clustering"], priority: "bonus" },
  { label: "A/B 测试", aliases: ["a/b", "ab test", "实验设计"], priority: "bonus" },
  { label: "业务沟通", aliases: ["业务沟通", "业务团队", "stakeholder", "communication", "呈现"], priority: "important" },
  { label: "项目管理", aliases: ["项目管理", "project management", "跨团队", "cross-functional"], priority: "bonus" },
  { label: "Java", aliases: ["java"], priority: "important" },
  { label: "JavaScript", aliases: ["javascript"], priority: "important" },
  { label: "TypeScript", aliases: ["typescript"], priority: "important" },
  { label: "C / C++", aliases: ["c++", "c language"], priority: "important" },
  { label: "R", aliases: ["r language", "r programming"], priority: "important" },
  { label: "MATLAB", aliases: ["matlab"], priority: "important" },
  { label: "Go", aliases: ["golang", "go language"], priority: "important" },
  { label: "Git", aliases: ["git", "github", "gitlab"], priority: "important" },
  { label: "Linux", aliases: ["linux", "unix"], priority: "important" },
  { label: "Docker", aliases: ["docker", "containerization"], priority: "important" },
  { label: "Kubernetes", aliases: ["kubernetes", "k8s"], priority: "bonus" },
  { label: "云平台", aliases: ["aws", "azure", "gcp", "cloud platform", "云平台", "云计算"], priority: "bonus" },
  { label: "React", aliases: ["react", "react.js"], priority: "important" },
  { label: "Vue", aliases: ["vue", "vue.js"], priority: "important" },
  { label: "Node.js", aliases: ["node.js", "nodejs"], priority: "important" },
  { label: "PyTorch", aliases: ["pytorch"], priority: "important" },
  { label: "TensorFlow", aliases: ["tensorflow"], priority: "important" },
  { label: "Spark", aliases: ["spark", "pyspark"], priority: "important" },
  { label: "自然语言处理", aliases: ["自然语言处理", "nlp", "natural language processing"], priority: "bonus" },
  { label: "大语言模型", aliases: ["大语言模型", "llm", "large language model", "generative ai"], priority: "bonus" },
  { label: "计算机视觉", aliases: ["计算机视觉", "computer vision", "opencv"], priority: "bonus" },
  { label: "产品分析", aliases: ["产品分析", "product analytics", "product analysis"], priority: "important" },
  { label: "需求分析", aliases: ["需求分析", "requirements analysis", "user research"], priority: "important" },
  { label: "市场研究", aliases: ["市场研究", "market research", "competitive analysis"], priority: "important" },
  { label: "英文能力", aliases: ["英语", "cet-6", "cet6", "english proficiency", "fluent english"], priority: "important" },
  { label: "学术研究", aliases: ["学术研究", "research", "publication", "论文"], priority: "bonus" },
];

export function detectLanguage(text: string): "zh" | "en" {
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const chinese = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  return latin > chinese ? "en" : "zh";
}

function factSearchText(fact: ResumeFact) {
  return [
    fact.titleZh,
    fact.titleEn,
    fact.organizationZh,
    fact.organizationEn,
    ...fact.bulletsZh,
    ...(fact.bulletsEn ?? []),
    ...fact.skills,
    ...fact.tags,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function includesTerm(text: string, term: string) {
  const normalizedText = text.toLowerCase();
  const normalizedTerm = term.toLowerCase();
  if (/[\u3400-\u9fff]/.test(normalizedTerm)) return normalizedText.includes(normalizedTerm);
  const escaped = normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "i").test(normalizedText);
}

export function analyzeJobDescription(jd: string, facts: ResumeFact[], profileSkills: string[] = []): MatchReport {
  const normalizedJd = jd.toLowerCase();
  const existingLabels = new Set(LEXICON.map((entry) => entry.label.toLowerCase()));
  const dynamicEntries: LexiconEntry[] = [...profileSkills, ...facts.flatMap((fact) => fact.skills)]
    .filter((skill, index, all) => all.findIndex((item) => item.toLowerCase() === skill.toLowerCase()) === index)
    .filter((skill) => !existingLabels.has(skill.toLowerCase()))
    .map((skill) => ({ label: skill, aliases: [skill], priority: "important" }));
  const profileSearchText = profileSkills.join(" ").toLowerCase();
  const requirements = [...LEXICON, ...dynamicEntries].filter((entry) =>
    entry.aliases.some((alias) => includesTerm(normalizedJd, alias)),
  ).map<RequirementMatch>((entry, index) => {
    const evidenceIds = facts
      .filter((fact) => fact.verification === "confirmed")
      .filter((fact) => {
        const haystack = factSearchText(fact);
        return entry.aliases.some((alias) => includesTerm(haystack, alias));
      })
      .map((fact) => fact.id);
    if (entry.aliases.some((alias) => includesTerm(profileSearchText, alias))) {
      evidenceIds.push("profile-skills");
    }

    return {
      id: `requirement-${index}`,
      label: entry.label,
      aliases: entry.aliases,
      priority: entry.priority,
      status: evidenceIds.length ? "matched" : "gap",
      evidenceIds,
    };
  });

  const matched = requirements.filter((item) => item.status !== "gap").length;
  const coverage = requirements.length ? Math.round((matched / requirements.length) * 100) : 0;

  return { requirements, coverage, detectedLanguage: detectLanguage(jd) };
}

export function rankFacts(facts: ResumeFact[], report: MatchReport): ResumeFact[] {
  const matchedTerms = report.requirements
    .filter((item) => item.status !== "gap")
    .flatMap((item) => [item.label, ...item.aliases])
    .map((term) => term.toLowerCase());

  return facts
    .filter((fact) => fact.verification === "confirmed")
    .map((fact) => {
      const text = factSearchText(fact);
      const keywordHits = matchedTerms.filter((term) => includesTerm(text, term)).length;
      const quantifiedBullets = fact.bulletsZh.filter((bullet) => /\d/.test(bullet)).length;
      const categoryBoost = fact.category === "experience" ? 5 : fact.category === "project" ? 3 : 1;
      return { fact, score: keywordHits * 4 + quantifiedBullets * 2 + categoryBoost };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ fact }) => fact);
}

const onePageCategoryCaps: Record<ResumeFact["category"], number> = {
  education: 2,
  experience: 3,
  project: 3,
  publication: 2,
  leadership: 1,
  award: 2,
};

function estimatedFactLines(fact: ResumeFact, language: "zh" | "en") {
  const bullets = language === "zh" ? fact.bulletsZh : fact.bulletsEn || [];
  const charactersPerLine = language === "zh" ? 46 : 88;
  return 1 + bullets.reduce(
    (lines, bullet) => lines + Math.max(1, Math.ceil(bullet.length / charactersPerLine)),
    0,
  );
}

export function selectOnePageFacts(
  rankedFacts: ResumeFact[],
  language: "zh" | "en",
  preferredIds: string[] = [],
) {
  const preferred = new Set(preferredIds);
  const filtered = preferred.size
    ? rankedFacts.filter((fact) => preferred.has(fact.id) || fact.category === "education")
    : rankedFacts;
  const education = filtered.filter((fact) => fact.category === "education").slice(0, 2);
  const candidates = [...education, ...filtered.filter((fact) => fact.category !== "education")]
    .filter((fact, index, all) => all.findIndex((item) => item.id === fact.id) === index);
  const selected: ResumeFact[] = [];
  const categoryCounts = new Map<ResumeFact["category"], number>();
  const activeSections = new Set<ResumeFact["category"]>();
  const lineBudget = language === "zh" ? 45 : 43;
  let usedLines = 0;

  for (const fact of candidates) {
    const categoryCount = categoryCounts.get(fact.category) || 0;
    if (categoryCount >= onePageCategoryCaps[fact.category]) continue;
    const sectionCost = activeSections.has(fact.category) ? 0 : 2;
    const factCost = estimatedFactLines(fact, language);
    if (usedLines + sectionCost + factCost > lineBudget) continue;
    selected.push(fact);
    categoryCounts.set(fact.category, categoryCount + 1);
    activeSections.add(fact.category);
    usedLines += sectionCost + factCost;
  }

  return selected;
}

export function selectOnePageSkills(skills: string[], language: "zh" | "en") {
  const characterBudget = language === "zh" ? 165 : 235;
  const selected: string[] = [];
  let usedCharacters = 0;

  for (const skill of skills) {
    const separatorLength = selected.length ? 3 : 0;
    if (usedCharacters + separatorLength + skill.length > characterBudget) continue;
    selected.push(skill);
    usedCharacters += separatorLength + skill.length;
  }

  return selected;
}
