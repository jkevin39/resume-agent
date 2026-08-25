import type { AgentDraft, ResumeFact, ResumeWorkspace, SourceDocument } from "../domain/types";

export async function requestAgentDraft({
  workspace,
  jd,
  apiKey,
  language,
}: {
  workspace: ResumeWorkspace;
  jd: string;
  apiKey: string;
  language: "zh" | "en" | "bilingual";
}): Promise<AgentDraft> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey.trim()) headers["x-model-api-key"] = apiKey.trim();

  const response = await fetch("/api/generate", {
    method: "POST",
    headers,
    body: JSON.stringify({
      jd,
      language,
      model: workspace.settings.modelName,
      profile: workspace.profile,
      facts: workspace.facts.filter((fact) => fact.verification === "confirmed"),
    }),
  });

  const payload = await response.json() as { result?: AgentDraft; error?: string };
  if (!response.ok || !payload.result) {
    throw new Error(payload.error || "AI 生成请求失败");
  }
  return payload.result;
}

export async function requestFactExtraction({
  source,
  workspace,
  apiKey,
}: {
  source: SourceDocument;
  workspace: ResumeWorkspace;
  apiKey: string;
}): Promise<ResumeFact[]> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (apiKey.trim()) headers["x-model-api-key"] = apiKey.trim();

  const response = await fetch("/api/extract", {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: workspace.settings.modelName,
      source: {
        id: source.id,
        name: source.name,
        content: source.content,
      },
    }),
  });

  const payload = await response.json() as { result?: ResumeFact[]; error?: string };
  if (!response.ok || !payload.result) {
    throw new Error(payload.error || "事实提取请求失败");
  }
  return payload.result.map((fact) => ({ ...fact, verification: "needs_confirmation" }));
}
