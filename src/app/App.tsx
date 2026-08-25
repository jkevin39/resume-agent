import { type ChangeEvent, type FormEvent, type ReactNode, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  CircleAlert,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Library,
  ListChecks,
  LockKeyhole,
  Plus,
  Printer,
  Search,
  Settings2,
  Sparkles,
  Upload,
} from "lucide-react";
import type {
  AgentDraft,
  ApplicationRecord,
  ApplicationStatus,
  FactCategory,
  MatchReport,
  ResumeFact,
  ResumeWorkspace,
  SourceDocument,
} from "../domain/types";
import { requestAgentDraft, requestFactExtraction } from "../lib/agent";
import { applicationsToCsv, downloadText, downloadWorkspace } from "../lib/download";
import { renderLatex } from "../lib/latex";
import { analyzeJobDescription, rankFacts, selectOnePageFacts, selectOnePageSkills } from "../lib/matching";
import { createEmptyWorkspace, usePersistentWorkspace } from "../lib/storage";

type WorkspaceView = "workspace" | "library" | "applications" | "settings";

const exampleJd = `数据分析实习生
负责业务数据清洗、指标体系搭建与可视化分析；熟练使用 Python、SQL 和 Excel；具备统计建模能力，能够将分析结果清晰地呈现给业务团队。`;

const statusLabels: Record<ApplicationStatus, string> = {
  researching: "待研究",
  preparing: "准备中",
  submitted: "已投递",
  assessment: "OA / 笔试",
  interview: "面试",
  offer: "Offer",
  rejected: "未通过",
  withdrawn: "已撤回",
};

const categoryLabels: Record<FactCategory, string> = {
  education: "教育",
  experience: "实习 / 工作",
  project: "项目",
  publication: "论文",
  leadership: "校园 / 领导力",
  award: "奖项",
};

export function App() {
  const [workspace, setWorkspace] = usePersistentWorkspace();
  const [activeView, setActiveView] = useState<WorkspaceView>("workspace");
  const [jd, setJd] = useState(exampleJd);
  const [analyzing, setAnalyzing] = useState(false);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentDraft, setAgentDraft] = useState<AgentDraft | null>(null);
  const [approvedDraft, setApprovedDraft] = useState<AgentDraft | null>(null);
  const [apiKey, setApiKeyState] = useState(() => window.sessionStorage.getItem("resume-agent.model-key") || "");
  const [notice, setNotice] = useState("");
  const sourceInputRef = useRef<HTMLInputElement>(null);
  const report = useMemo(
    () => analyzeJobDescription(jd, workspace.facts, workspace.profile.skills),
    [jd, workspace.facts, workspace.profile.skills],
  );

  const detectedLanguage = report.detectedLanguage === "en"
    ? "英文 JD · 自动生成双语"
    : workspace.settings.languageMode === "bilingual"
      ? "中文 JD · 按设置生成双语"
      : "中文 JD · 默认中文";

  function runAnalysis() {
    setAnalyzing(true);
    setNotice("");
    window.setTimeout(() => {
      setAnalyzing(false);
      setNotice("已完成本地快速匹配；AI 深度改写将在配置模型后启用。");
    }, 260);
  }

  async function runAgent() {
    setAgentLoading(true);
    setNotice("");
    try {
      const language = report.detectedLanguage === "en" || workspace.settings.languageMode === "bilingual"
        ? "bilingual"
        : "zh";
      const draft = await requestAgentDraft({ workspace, jd, apiKey, language });
      setAgentDraft(draft);
      setApprovedDraft(null);
      setNotice("AI 已生成受事实约束的草稿，请确认后再用于导出。");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "AI 生成失败");
    } finally {
      setAgentLoading(false);
    }
  }

  function setApiKey(value: string) {
    setApiKeyState(value);
    if (value) window.sessionStorage.setItem("resume-agent.model-key", value);
    else window.sessionStorage.removeItem("resume-agent.model-key");
  }

  async function importSources(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const imported: SourceDocument[] = [];
    let failedCount = 0;

    for (const file of files) {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (extension !== "txt" && extension !== "md" && extension !== "json" && extension !== "pdf") continue;
      try {
        const content = extension === "pdf"
          ? await import("../lib/pdf").then(({ extractPdfText }) => extractPdfText(file))
          : await file.text();
        if (!content.trim()) throw new Error("材料中没有可读取的文字");
        imported.push({
          id: makeId("source"),
          name: file.name,
          format: extension,
          content,
          importedAt: new Date().toISOString(),
          status: "pending",
        });
      } catch {
        failedCount += 1;
      }
    }

    if (imported.length) {
      setWorkspace((current) => ({ ...current, sources: [...current.sources, ...imported] }));
      setNotice(`已导入 ${imported.length} 份本地材料${failedCount ? `，${failedCount} 份读取失败` : ""}；未点击 AI 提取前，内容不会发送到云端。`);
    } else if (failedCount) {
      setNotice("没有读到可用文字；扫描版 PDF 需要先进行 OCR。");
    } else if (files.length) {
      setNotice("当前支持 PDF、TXT、Markdown 和 JSON；Word 本地解析将在后续接入。");
    }
    event.target.value = "";
  }

  function exportLatex() {
    const baseName = safeFilename(workspace.profile.nameZh || "resume");
    downloadText(`${baseName}-中文-A4.tex`, renderLatex(workspace, report, "zh", approvedDraft ?? undefined));
    const needsEnglish = report.detectedLanguage === "en" || workspace.settings.languageMode === "bilingual";
    if (needsEnglish) {
      window.setTimeout(() => {
        downloadText(`${baseName}-English-A4.tex`, renderLatex(workspace, report, "en", approvedDraft ?? undefined));
      }, 120);
    }
    setNotice(needsEnglish ? "已导出中英文 LaTeX 源文件。" : "已导出中文 LaTeX 源文件。");
  }

  return (
    <div className="app-shell" style={{ "--accent": workspace.settings.accent } as React.CSSProperties}>
      <input
        ref={sourceInputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept=".pdf,.txt,.md,.json"
        onChange={importSources}
      />
      <aside className="sidebar">
        <div className="brand-mark" aria-label="Resume Agent"><span>R</span></div>
        <nav aria-label="主导航">
          <NavButton icon={<LayoutDashboard size={18} />} label="工作台" active={activeView === "workspace"} onClick={() => setActiveView("workspace")} />
          <NavButton icon={<Library size={18} />} label="履历库" active={activeView === "library"} onClick={() => setActiveView("library")} />
          <NavButton icon={<BriefcaseBusiness size={18} />} label="投递" active={activeView === "applications"} onClick={() => setActiveView("applications")} />
        </nav>
        <div className="sidebar-spacer" />
        <NavButton icon={<Settings2 size={18} />} label="设置" active={activeView === "settings"} onClick={() => setActiveView("settings")} />
      </aside>

      <main className="main-stage">
        <Topbar title={viewTitle(activeView)} onImport={() => sourceInputRef.current?.click()} />
        {notice && <div className="notice-bar" role="status">{notice}</div>}

        {activeView === "workspace" && (
          <WorkspacePanel
            workspace={workspace}
            jd={jd}
            report={report}
            detectedLanguage={detectedLanguage}
            analyzing={analyzing}
            agentLoading={agentLoading}
            agentDraft={agentDraft}
            approvedDraft={approvedDraft}
            onJdChange={setJd}
            onAnalyze={runAnalysis}
            onRunAgent={runAgent}
            onApproveDraft={() => agentDraft && setApprovedDraft(agentDraft)}
            onExportLatex={exportLatex}
          />
        )}
        {activeView === "library" && (
          <LibraryView
            workspace={workspace}
            apiKey={apiKey}
            onImport={() => sourceInputRef.current?.click()}
            onNotice={setNotice}
            onWorkspaceChange={setWorkspace}
          />
        )}
        {activeView === "applications" && (
          <ApplicationsView workspace={workspace} onWorkspaceChange={setWorkspace} />
        )}
        {activeView === "settings" && (
          <SettingsView workspace={workspace} apiKey={apiKey} onApiKeyChange={setApiKey} onNotice={setNotice} onWorkspaceChange={setWorkspace} />
        )}
      </main>
    </div>
  );
}

function WorkspacePanel({
  workspace,
  jd,
  report,
  detectedLanguage,
  analyzing,
  agentLoading,
  agentDraft,
  approvedDraft,
  onJdChange,
  onAnalyze,
  onRunAgent,
  onApproveDraft,
  onExportLatex,
}: {
  workspace: ResumeWorkspace;
  jd: string;
  report: MatchReport;
  detectedLanguage: string;
  analyzing: boolean;
  agentLoading: boolean;
  agentDraft: AgentDraft | null;
  approvedDraft: AgentDraft | null;
  onJdChange: (value: string) => void;
  onAnalyze: () => void;
  onRunAgent: () => void;
  onApproveDraft: () => void;
  onExportLatex: () => void;
}) {
  const confirmedCount = workspace.facts.filter((fact) => fact.verification === "confirmed").length;
  const gapCount = report.requirements.filter((item) => item.status === "gap").length;
  const rankedFacts = rankFacts(workspace.facts, report);

  return (
    <>
      <section className="workflow-strip" aria-label="生成流程">
        <WorkflowStep number="01" label="整理事实" meta={`${confirmedCount} 条已确认`} complete={confirmedCount > 0} />
        <ArrowRight size={16} />
        <WorkflowStep number="02" label="解析 JD" meta={`${report.requirements.length} 项要求`} complete={report.requirements.length > 0} />
        <ArrowRight size={16} />
        <WorkflowStep number="03" label="组织一页" meta="A4 · 中文优先" complete={rankedFacts.length > 0} />
        <ArrowRight size={16} />
        <WorkflowStep number="04" label="确认导出" meta="LaTeX + PDF" />
      </section>

      <div className="workspace-grid">
        <section className="input-column">
          <div className="section-title-row">
            <div><span className="section-kicker">JOB DESCRIPTION</span><h2>粘贴职位描述</h2></div>
            <span className="language-pill">{detectedLanguage}</span>
          </div>
          <textarea className="jd-input" value={jd} onChange={(event) => onJdChange(event.target.value)} aria-label="职位描述" />
          <div className="input-actions">
            <button className="text-button" title="联网抓取功能预留"><Search size={15} />从招聘链接获取</button>
            <div className="analysis-buttons">
              <button className="secondary-button" onClick={onAnalyze} disabled={analyzing || !jd.trim()}>
                {analyzing ? "分析中" : "本地匹配"}
              </button>
              <button className="primary-button" onClick={onRunAgent} disabled={agentLoading || !jd.trim()}>
                <Sparkles size={16} />{agentLoading ? "生成中" : "AI 深度编排"}
              </button>
            </div>
          </div>

          <div className="source-card">
            <div className="source-card-heading">
              <div className="source-icon"><Library size={18} /></div>
              <div><strong>当前履历库</strong><span>{confirmedCount} 条已确认 · {workspace.sources.length} 份原始材料</span></div>
            </div>
            <div className="skill-cloud">
              {workspace.profile.skills.map((skill) => <span key={skill}>{skill}</span>)}
              <button><Plus size={13} />补充技能</button>
            </div>
          </div>
        </section>

        <section className="match-column">
          <div className="section-title-row">
            <div><span className="section-kicker">EVIDENCE MAP</span><h2>需求与证据</h2></div>
            <div className="coverage-ring" aria-label={`匹配覆盖率 ${report.coverage}%`}><span>{report.coverage}</span><small>%</small></div>
          </div>

          <div className={`match-list ${analyzing ? "is-loading" : "is-ready"}`}>
            {report.requirements.length ? report.requirements.map((item) => (
              <article className={`match-item ${item.status}`} key={item.id}>
                <div className="match-status">{item.status === "gap" ? <CircleAlert size={15} /> : <Check size={15} />}</div>
                <div>
                  <strong>{item.label}</strong>
                  <p>{item.status === "gap" ? "尚无直接证据，将进入追问和补强建议。" : `已关联 ${item.evidenceIds.length} 条真实履历证据。`}</p>
                </div>
                <span>{item.status === "gap" ? "缺口" : "已覆盖"}</span>
              </article>
            )) : (
              <div className="empty-state"><Search size={20} /><strong>等待可识别的职位要求</strong><span>粘贴完整 JD 后进行本地快速分析。</span></div>
            )}
          </div>

          <div className="selection-note">
            <ListChecks size={17} />
            <p><strong>内容取舍说明</strong>优先保留有事实依据、紧贴 JD 且阅读成本低的内容；技能按匹配程度排序并尽量多保留。真实性是硬门槛。</p>
          </div>
          {gapCount > 0 && <div className="gap-summary">需要确认或补强：{report.requirements.filter((item) => item.status === "gap").map((item) => item.label).join("、")}</div>}
          {agentDraft && (
            <div className={`agent-draft-card ${approvedDraft ? "approved" : ""}`}>
              <div className="agent-draft-heading"><strong>AI 编排建议</strong><span>{approvedDraft ? "已采用" : "待确认"}</span></div>
              <p>{agentDraft.summary}</p>
              {agentDraft.questions.length > 0 && <small>待补问：{agentDraft.questions.slice(0, 2).join("；")}</small>}
              {!approvedDraft && <button onClick={onApproveDraft}><Check size={14} />确认并用于预览</button>}
            </div>
          )}
        </section>

        <aside className="preview-column">
          <div className="preview-toolbar">
            <div><span className="section-kicker">A4 PREVIEW</span><strong>中文 · 一页</strong></div>
            <div className="toolbar-buttons">
              <button className="icon-button" aria-label="下载 LaTeX" onClick={onExportLatex}><FileDown size={17} /></button>
              <button className="icon-button" aria-label="打印或存为 PDF" onClick={() => window.print()}><Printer size={17} /></button>
            </div>
          </div>
          <ResumePreview workspace={workspace} facts={rankedFacts} report={report} draft={approvedDraft ?? undefined} />
          <div className="preview-actions">
            <button className="secondary-button" onClick={() => window.print()}><Printer size={16} />打印 / 存为 PDF</button>
            <button className="generate-button" onClick={onExportLatex}>导出 LaTeX <ArrowRight size={16} /></button>
          </div>
          <p className="compile-note">当前 PDF 使用浏览器 A4 打印；WebAssembly LaTeX 精确编译器将延迟加载接入。</p>
        </aside>
      </div>
    </>
  );
}

function LibraryView({
  workspace,
  apiKey,
  onImport,
  onNotice,
  onWorkspaceChange,
}: {
  workspace: ResumeWorkspace;
  apiKey: string;
  onImport: () => void;
  onNotice: (message: string) => void;
  onWorkspaceChange: React.Dispatch<React.SetStateAction<ResumeWorkspace>>;
}) {
  const [extractingSourceId, setExtractingSourceId] = useState("");
  const [showFactForm, setShowFactForm] = useState(false);

  function confirmFact(id: string) {
    onWorkspaceChange((current) => ({
      ...current,
      facts: current.facts.map((fact) => fact.id === id ? { ...fact, verification: "confirmed" } : fact),
    }));
  }

  async function extractSource(source: SourceDocument) {
    setExtractingSourceId(source.id);
    onNotice("正在调用云模型提取事实；结果会保持为待确认状态。");
    try {
      const facts = await requestFactExtraction({ source, workspace, apiKey });
      onWorkspaceChange((current) => ({
        ...current,
        facts: [...current.facts, ...facts],
        sources: current.sources.map((item) => item.id === source.id ? { ...item, status: "reviewed" } : item),
      }));
      onNotice(`已提取 ${facts.length} 条待确认事实；确认前不会参与简历生成。`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "事实提取失败");
    } finally {
      setExtractingSourceId("");
    }
  }

  function addFact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const bulletsZh = String(form.get("bullets") || "").split(/\n+/).map((item) => item.trim()).filter(Boolean);
    const fact: ResumeFact = {
      id: makeId("fact"),
      category: String(form.get("category") || "project") as FactCategory,
      titleZh: String(form.get("title") || "").trim(),
      organizationZh: String(form.get("organization") || "").trim(),
      period: String(form.get("period") || "").trim(),
      bulletsZh,
      skills: String(form.get("skills") || "").split(/[,，、\n]+/).map((item) => item.trim()).filter(Boolean),
      tags: [],
      verification: "confirmed",
    };
    if (!fact.titleZh || !fact.organizationZh || !fact.bulletsZh.length) return;
    onWorkspaceChange((current) => ({ ...current, facts: [fact, ...current.facts] }));
    event.currentTarget.reset();
    setShowFactForm(false);
    onNotice("已添加一条由你直接录入的已确认事实。");
  }

  return (
    <div className="page-grid library-page">
      <section className="page-card sources-panel">
        <div className="page-card-heading">
          <div><span className="section-kicker">LOCAL SOURCES</span><h2>原始材料</h2></div>
          <button className="primary-button" onClick={onImport}><Upload size={16} />导入材料</button>
        </div>
        <p className="page-description">资料只在当前浏览器中保存。PDF 也在浏览器内解析；只有点击“AI 提取”时，所选材料文本才会发给你的云模型。</p>
        <div className="source-file-list">
          {workspace.sources.length ? workspace.sources.map((source) => (
            <article key={source.id}>
              <FileText size={18} />
              <div><strong>{source.name}</strong><span>{source.format.toUpperCase()} · {source.status === "pending" ? "待提取与确认" : "已复核"}</span></div>
              <button className="source-extract-button" disabled={extractingSourceId === source.id} onClick={() => extractSource(source)}>
                <Sparkles size={14} />{extractingSourceId === source.id ? "提取中" : "AI 提取"}
              </button>
            </article>
          )) : <div className="empty-state"><FolderOpen size={22} /><strong>还没有导入材料</strong><span>当前支持 PDF、TXT、Markdown 和 JSON。</span></div>}
        </div>
      </section>

      <section className="page-card facts-panel">
        <div className="page-card-heading">
          <div><span className="section-kicker">SOURCE OF TRUTH</span><h2>结构化事实</h2></div>
          <div className="heading-actions"><span className="count-badge">{workspace.facts.length} 条</span><button className="secondary-button" onClick={() => setShowFactForm((value) => !value)}><Plus size={15} />手动添加</button></div>
        </div>
        {showFactForm && (
          <form className="fact-form" onSubmit={addFact}>
            <select name="category" defaultValue="project" aria-label="事实类别">
              {Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <input name="organization" placeholder="机构 / 项目归属" required />
            <input name="title" placeholder="职位 / 项目名称" required />
            <input name="period" placeholder="时间，例如 2025.03—2025.06" />
            <textarea name="bullets" placeholder="每行一条事实描述；不要补写未发生的数字或结果" required />
            <input name="skills" placeholder="相关技能，用逗号分隔" />
            <button className="primary-button" type="submit"><Check size={15} />确认添加</button>
          </form>
        )}
        <div className="fact-list">
          {workspace.facts.map((fact) => (
            <article key={fact.id}>
              <div className="fact-meta"><span>{categoryLabels[fact.category]}</span><span className={`verification ${fact.verification}`}>{verificationLabel(fact.verification)}</span></div>
              <strong>{fact.organizationZh} · {fact.titleZh}</strong>
              <p>{fact.bulletsZh[0]}</p>
              <div className="fact-footer"><span>{fact.period}</span>{fact.verification === "needs_confirmation" && <button onClick={() => confirmFact(fact.id)}>确认事实</button>}</div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function ApplicationsView({
  workspace,
  onWorkspaceChange,
}: {
  workspace: ResumeWorkspace;
  onWorkspaceChange: React.Dispatch<React.SetStateAction<ResumeWorkspace>>;
}) {
  function addApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const record: ApplicationRecord = {
      id: makeId("application"),
      company: String(form.get("company") ?? "").trim(),
      role: String(form.get("role") ?? "").trim(),
      location: String(form.get("location") ?? "").trim(),
      status: "preparing",
      appliedAt: "",
      resumeVersion: "",
      jd: "",
      notes: "",
    };
    if (!record.company || !record.role) return;
    onWorkspaceChange((current) => ({ ...current, applications: [record, ...current.applications] }));
    event.currentTarget.reset();
  }

  function updateStatus(id: string, status: ApplicationStatus) {
    onWorkspaceChange((current) => ({
      ...current,
      applications: current.applications.map((item) => item.id === id
        ? { ...item, status, appliedAt: status === "submitted" && !item.appliedAt ? new Date().toISOString().slice(0, 10) : item.appliedAt }
        : item),
    }));
  }

  function updateApplication(id: string, patch: Partial<ApplicationRecord>) {
    onWorkspaceChange((current) => ({
      ...current,
      applications: current.applications.map((item) => item.id === id ? { ...item, ...patch } : item),
    }));
  }

  function exportCsv() {
    downloadText("applications.csv", `\uFEFF${applicationsToCsv(workspace.applications)}`, "text/csv;charset=utf-8");
  }

  return (
    <div className="page-stack">
      <section className="page-card application-hero">
        <div><span className="section-kicker">APPLICATION TRACKER</span><h2>投递追踪</h2><p>轻量 JSON 本地记录，可随时导出 CSV，不需要数据库服务。</p></div>
        <button className="secondary-button" onClick={exportCsv}><Download size={16} />导出 CSV</button>
      </section>
      <form className="application-form" onSubmit={addApplication}>
        <input name="company" placeholder="公司" aria-label="公司" required />
        <input name="role" placeholder="岗位" aria-label="岗位" required />
        <input name="location" placeholder="地点" aria-label="地点" />
        <button className="primary-button" type="submit"><Plus size={16} />添加投递</button>
      </form>
      <section className="page-card application-table-wrap">
        <table className="application-table">
          <thead><tr><th>公司 / 岗位</th><th>地点</th><th>状态</th><th>日期</th><th>简历版本</th><th>备注</th></tr></thead>
          <tbody>
            {workspace.applications.map((record) => (
              <tr key={record.id}>
                <td><strong>{record.company}</strong><span>{record.role}</span></td>
                <td>{record.location || "—"}</td>
                <td>
                  <select value={record.status} onChange={(event) => updateStatus(record.id, event.target.value as ApplicationStatus)}>
                    {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                </td>
                <td><input type="date" value={record.appliedAt} aria-label={`${record.company} 投递日期`} onChange={(event) => updateApplication(record.id, { appliedAt: event.target.value })} /></td>
                <td><input value={record.resumeVersion} placeholder="版本名" aria-label={`${record.company} 简历版本`} onChange={(event) => updateApplication(record.id, { resumeVersion: event.target.value })} /></td>
                <td><input value={record.notes} placeholder="进展或下一步" aria-label={`${record.company} 备注`} onChange={(event) => updateApplication(record.id, { notes: event.target.value })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function SettingsView({
  workspace,
  apiKey,
  onApiKeyChange,
  onNotice,
  onWorkspaceChange,
}: {
  workspace: ResumeWorkspace;
  apiKey: string;
  onApiKeyChange: (value: string) => void;
  onNotice: (message: string) => void;
  onWorkspaceChange: React.Dispatch<React.SetStateAction<ResumeWorkspace>>;
}) {
  const backupInputRef = useRef<HTMLInputElement>(null);

  function updateProfile(field: keyof ResumeWorkspace["profile"], value: string) {
    onWorkspaceChange((current) => ({ ...current, profile: { ...current.profile, [field]: value } }));
  }

  function updateList(field: "skills" | "links", value: string) {
    const items = value.split(/\n+/).map((item) => item.trim()).filter(Boolean);
    onWorkspaceChange((current) => ({ ...current, profile: { ...current.profile, [field]: items } }));
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as ResumeWorkspace;
      if (parsed.version !== 1 || !parsed.profile || !Array.isArray(parsed.facts) || !Array.isArray(parsed.applications)) {
        throw new Error("备份结构不兼容");
      }
      onWorkspaceChange(parsed);
      onNotice("已恢复本地资料库备份。");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "无法读取这份备份");
    }
    event.target.value = "";
  }

  function startEmptyWorkspace() {
    if (!window.confirm("这会替换当前浏览器中的资料库。建议先导出备份，是否继续？")) return;
    onWorkspaceChange(createEmptyWorkspace());
    onApiKeyChange("");
    onNotice("已新建空白资料库。");
  }

  return (
    <div className="page-grid settings-page">
      <section className="page-card settings-card">
        <input ref={backupInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importBackup} />
        <span className="section-kicker">PROFILE</span><h2>候选人信息</h2>
        <label>中文姓名<input value={workspace.profile.nameZh} onChange={(event) => updateProfile("nameZh", event.target.value)} /></label>
        <label>英文姓名<input value={workspace.profile.nameEn} onChange={(event) => updateProfile("nameEn", event.target.value)} /></label>
        <label>邮箱<input value={workspace.profile.email} onChange={(event) => updateProfile("email", event.target.value)} /></label>
        <label>电话<input value={workspace.profile.phone} onChange={(event) => updateProfile("phone", event.target.value)} /></label>
        <label>中文地点<input value={workspace.profile.location} onChange={(event) => updateProfile("location", event.target.value)} /></label>
        <label>英文地点<input value={workspace.profile.locationEn || ""} onChange={(event) => updateProfile("locationEn", event.target.value)} /></label>
        <label>中文求职方向<input value={workspace.profile.headlineZh} onChange={(event) => updateProfile("headlineZh", event.target.value)} /></label>
        <label>英文求职方向<input value={workspace.profile.headlineEn} onChange={(event) => updateProfile("headlineEn", event.target.value)} /></label>
        <label>技能（每行一项）<textarea value={workspace.profile.skills.join("\n")} onChange={(event) => updateList("skills", event.target.value)} /></label>
        <label>链接（每行一个）<textarea value={workspace.profile.links.join("\n")} onChange={(event) => updateList("links", event.target.value)} /></label>
      </section>
      <section className="page-card settings-card">
        <span className="section-kicker">OUTPUT</span><h2>生成设置</h2>
        <label>强调色<input type="color" value={workspace.settings.accent} onChange={(event) => onWorkspaceChange((current) => ({ ...current, settings: { ...current.settings, accent: event.target.value } }))} /></label>
        <label>语言策略
          <select value={workspace.settings.languageMode} onChange={(event) => onWorkspaceChange((current) => ({ ...current, settings: { ...current.settings, languageMode: event.target.value as ResumeWorkspace["settings"]["languageMode"] } }))}>
            <option value="auto">中文默认，英文 JD 自动双语</option>
            <option value="zh">仅中文</option>
            <option value="bilingual">始终双语</option>
          </select>
        </label>
        <label>模型名称<input value={workspace.settings.modelName} placeholder="例如你账户可用的模型 ID" onChange={(event) => onWorkspaceChange((current) => ({ ...current, settings: { ...current.settings, modelName: event.target.value } }))} /></label>
        <label>个人 API Key（仅当前标签页）<input type="password" value={apiKey} placeholder="不会写入备份或 GitHub" autoComplete="off" onChange={(event) => onApiKeyChange(event.target.value)} /></label>
        <button className="secondary-button backup-button" onClick={() => downloadWorkspace(workspace)}><Download size={16} />导出完整本地备份</button>
        <button className="secondary-button" onClick={() => backupInputRef.current?.click()}><Upload size={16} />恢复 JSON 备份</button>
        <button className="text-button reset-button" onClick={startEmptyWorkspace}>清空演示并新建资料库</button>
      </section>
    </div>
  );
}

function Topbar({ title, onImport }: { title: string; onImport: () => void }) {
  return (
    <header className="topbar">
      <div><div className="eyebrow">RESUME AGENT</div><h1>{title}</h1></div>
      <div className="topbar-actions">
        <span className="local-badge"><LockKeyhole size={14} />资料保存在本地</span>
        <button className="secondary-button" onClick={onImport}><FolderOpen size={16} />导入 sources</button>
      </div>
    </header>
  );
}

function NavButton({ icon, label, active, onClick }: { icon: ReactNode; label: string; active: boolean; onClick: () => void }) {
  return <button className={`nav-button ${active ? "active" : ""}`} onClick={onClick} aria-label={label}>{icon}<span>{label}</span></button>;
}

function WorkflowStep({ number, label, meta, complete = false }: { number: string; label: string; meta: string; complete?: boolean }) {
  return <div className={`workflow-step ${complete ? "complete" : ""}`}><span>{complete ? <Check size={14} /> : number}</span><div><strong>{label}</strong><small>{meta}</small></div></div>;
}

function ResumePreview({
  workspace,
  facts,
  report,
  draft,
}: {
  workspace: ResumeWorkspace;
  facts: ResumeFact[];
  report: MatchReport;
  draft?: AgentDraft;
}) {
  const categories: FactCategory[] = ["education", "experience", "project", "publication", "leadership", "award"];
  const matched = new Set(report.requirements.filter((item) => item.status !== "gap").map((item) => item.label.toLowerCase()));
  const confirmedFactSkills = facts.flatMap((fact) => fact.skills)
    .filter((skill, index, all) => all.indexOf(skill) === index);
  const rankedSkills = [...(draft?.skills.length ? draft.skills : [...workspace.profile.skills, ...confirmedFactSkills])]
    .filter((skill, index, all) => all.indexOf(skill) === index)
    .sort((a, b) => Number(matched.has(b.toLowerCase())) - Number(matched.has(a.toLowerCase())));
  const skills = selectOnePageSkills(rankedSkills, "zh");
  const visibleFacts = selectOnePageFacts(facts, "zh", draft?.selected_fact_ids || []);

  return (
    <div className="paper-wrap">
      <div className="paper-sheet" id="resume-print-sheet">
        <header className="resume-header">
          <h3>{workspace.profile.nameZh || "候选人姓名"}</h3>
          <p>{[workspace.profile.headlineZh, workspace.profile.email, workspace.profile.phone].filter(Boolean).join(" · ")}</p>
        </header>
        {categories.map((category) => {
          const sectionFacts = visibleFacts.filter((fact) => fact.category === category);
          if (!sectionFacts.length) return null;
          return (
            <PreviewSection title={previewCategoryLabel(category)} key={category}>
              {sectionFacts.map((fact) => (
                <PreviewEntry title={`${fact.organizationZh} · ${fact.titleZh}`} date={fact.period} key={fact.id}>
                  <ul>{previewBullets(fact, draft).map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
                </PreviewEntry>
              ))}
            </PreviewSection>
          );
        })}
        <PreviewSection title="专业技能">{skills.join("、")}</PreviewSection>
        <div className="paper-footnote"><FileText size={10} />所有表述均可追溯至已确认事实</div>
      </div>
    </div>
  );
}

function PreviewSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className="resume-section"><h4>{title}</h4>{children}</section>;
}

function PreviewEntry({ title, date, children }: { title: string; date: string; children: ReactNode }) {
  return <div className="resume-entry"><div><strong>{title}</strong><span>{date}</span></div><div>{children}</div></div>;
}

function previewBullets(fact: ResumeFact, draft?: AgentDraft) {
  const rewrites = draft?.rewrites
    .filter((rewrite) => rewrite.source_fact_ids[0] === fact.id)
    .map((rewrite) => rewrite.zh)
    .filter(Boolean);
  return rewrites?.length ? rewrites : fact.bulletsZh;
}

function viewTitle(view: WorkspaceView) {
  return { workspace: "简历匹配工作台", library: "履历事实库", applications: "投递追踪", settings: "本地设置" }[view];
}

function previewCategoryLabel(category: FactCategory) {
  return { education: "教育经历", experience: "实习与工作经历", project: "项目经历", publication: "论文成果", leadership: "校园与领导力", award: "奖项与荣誉" }[category];
}

function verificationLabel(state: ResumeFact["verification"]) {
  return { confirmed: "已确认", needs_confirmation: "待确认", derived: "归纳待确认", private: "不公开" }[state];
}

function makeId(prefix: string) {
  const suffix = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${suffix}`;
}

function safeFilename(value: string) {
  return value.trim().replace(/[\\/:*?"<>|\s]+/g, "-") || "resume";
}
