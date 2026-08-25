type AssetBinding = {
  fetch(request: Request): Promise<Response>;
};

type Env = {
  ASSETS: AssetBinding;
  MODEL_BASE_URL?: string;
  MODEL_NAME?: string;
  MODEL_API_KEY?: string;
  ALLOW_SHARED_MODEL_KEY?: string;
};

type GenerationPayload = {
  jd?: string;
  language?: "zh" | "en" | "bilingual";
  model?: string;
  profile?: unknown;
  facts?: Array<Record<string, unknown>>;
};

type ExtractionPayload = {
  model?: string;
  source?: {
    id?: string;
    name?: string;
    content?: string;
  };
};

const SYSTEM_PROMPT = `你是一个受事实约束的简历编排器。根据 JD 从候选人的已确认事实中选择、排序和改写内容。

硬性规则：
1. 不得新增事实、数字、技能、职责、职级、组织名称或结果。
2. 无证据的 JD 要求必须进入 gaps，不得写入简历。
3. 缺少量化信息时提出 questions，但不得代填数字。
4. 每条改写必须附 source_fact_ids，且只能引用输入中的 fact id。
5. 优先覆盖 JD 关键词，同时保持自然、简洁、易于招聘者扫描。
6. 技能区可以尽量保留已确认技能，但按与 JD 的相关性排序。
7. 只返回合法 JSON，不要使用 Markdown 代码块。

返回结构：
{
  "summary": "简短的匹配结论",
  "selected_fact_ids": ["fact-id"],
  "rewrites": [{"source_fact_ids":["fact-id"],"zh":"中文表述","en":"英文表述或空字符串"}],
  "skills": ["按相关性排序的已确认技能"],
  "gaps": [{"requirement":"未覆盖要求","reason":"缺少什么证据","advice":"学习或补项目建议"}],
  "questions": ["需要候选人确认或补充的问题"]
}`;

const EXTRACTION_PROMPT = `你负责把候选人提供的原始履历材料拆成结构化事实，结果将由候选人逐条确认。

硬性规则：
1. 只能提取原文明确出现的信息，不得推测、补数字、补结果或提升措辞强度。
2. 保留原文中的量化口径与状态（例如“在审”“了解”），不要改写成更强的结论。
3. 一项教育、实习、工作、项目、论文、校园经历或奖项对应一条 fact。
4. verification 始终返回 needs_confirmation。
5. 原文没有英文内容时，所有英文字段留空，不得自行翻译。
6. 只返回合法 JSON，不要使用 Markdown 代码块。

返回结构：
{
  "facts": [{
    "category": "education|experience|project|publication|leadership|award",
    "titleZh": "",
    "titleEn": "",
    "organizationZh": "",
    "organizationEn": "",
    "location": "",
    "locationEn": "",
    "period": "",
    "bulletsZh": [""],
    "bulletsEn": [],
    "skills": ["原文明确出现的技能"],
    "tags": [],
    "verification": "needs_confirmation"
  }]
}`;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, modelConfigured: Boolean(env.MODEL_NAME) });
    }

    if (url.pathname === "/api/generate") {
      if (request.method !== "POST") {
        return jsonError("Method not allowed", 405);
      }
      return generateResume(request, env);
    }

    if (url.pathname === "/api/extract") {
      if (request.method !== "POST") {
        return jsonError("Method not allowed", 405);
      }
      return extractFacts(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};

async function generateResume(request: Request, env: Env) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 300_000) return jsonError("Request is too large", 413);

  let payload: GenerationPayload;
  try {
    payload = await request.json<GenerationPayload>();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  if (!payload.jd?.trim()) return jsonError("JD is required", 400);
  const confirmedFacts = (payload.facts ?? []).filter((fact) => fact.verification === "confirmed");
  if (!confirmedFacts.length) return jsonError("At least one confirmed fact is required", 400);

  const userKey = request.headers.get("x-model-api-key")?.trim();
  const sharedKeyAllowed = env.ALLOW_SHARED_MODEL_KEY === "true";
  const apiKey = userKey || (sharedKeyAllowed ? env.MODEL_API_KEY : undefined);
  if (!apiKey) {
    return jsonError("A model API key is required for this session", 401);
  }
  const model = payload.model?.trim() || env.MODEL_NAME?.trim();
  if (!model) return jsonError("Please configure a model name", 400);
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(model)) return jsonError("Invalid model name", 400);

  const baseUrl = (env.MODEL_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
            jd: payload.jd,
            language: payload.language || "zh",
            profile: payload.profile || {},
            confirmed_facts: confirmedFacts,
          }),
        },
      ],
    }),
  });

  if (!upstream.ok) {
    return jsonError(`Model request failed (${upstream.status})`, 502);
  }

  const result = await upstream.json<{ choices?: Array<{ message?: { content?: string } }> }>();
  const content = result.choices?.[0]?.message?.content;
  if (!content) return jsonError("Model returned an empty response", 502);

  try {
    const parsed: unknown = JSON.parse(stripCodeFence(content));
    const sanitized = sanitizeDraft(parsed, confirmedFacts, payload.profile);
    if (!sanitized) return jsonError("Model response did not match the expected schema", 502);
    return Response.json({ result: sanitized });
  } catch {
    return jsonError("Model response was not valid JSON", 502);
  }
}

async function extractFacts(request: Request, env: Env) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 300_000) return jsonError("Request is too large", 413);

  let payload: ExtractionPayload;
  try {
    payload = await request.json<ExtractionPayload>();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const source = payload.source;
  const sourceContent = source?.content?.trim() || "";
  if (!sourceContent) return jsonError("Source text is required", 400);
  if (sourceContent.length > 240_000) return jsonError("Source text is too large", 413);

  const userKey = request.headers.get("x-model-api-key")?.trim();
  const sharedKeyAllowed = env.ALLOW_SHARED_MODEL_KEY === "true";
  const apiKey = userKey || (sharedKeyAllowed ? env.MODEL_API_KEY : undefined);
  if (!apiKey) return jsonError("A model API key is required for this session", 401);

  const model = payload.model?.trim() || env.MODEL_NAME?.trim();
  if (!model) return jsonError("Please configure a model name", 400);
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(model)) return jsonError("Invalid model name", 400);

  const baseUrl = (env.MODEL_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: "system", content: EXTRACTION_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
            source_id: source?.id || "",
            source_name: source?.name || "",
            source_text: sourceContent,
          }),
        },
      ],
    }),
  });

  if (!upstream.ok) return jsonError(`Model request failed (${upstream.status})`, 502);
  const result = await upstream.json<{ choices?: Array<{ message?: { content?: string } }> }>();
  const content = result.choices?.[0]?.message?.content;
  if (!content) return jsonError("Model returned an empty response", 502);

  try {
    const parsed: unknown = JSON.parse(stripCodeFence(content));
    const facts = sanitizeExtractedFacts(parsed, sourceContent, source?.id || "");
    if (!facts.length) return jsonError("No reviewable facts were extracted", 502);
    return Response.json({ result: facts });
  } catch {
    return jsonError("Model response was not valid JSON", 502);
  }
}

function sanitizeDraft(
  value: unknown,
  confirmedFacts: Array<Record<string, unknown>>,
  profile: unknown,
) {
  if (!isRecord(value)) return null;

  const factById = new Map(
    confirmedFacts
      .map((fact) => [stringValue(fact.id), fact] as const)
      .filter(([id]) => Boolean(id)),
  );
  const validIds = new Set(factById.keys());
  const profileSkills = isRecord(profile) ? stringArray(profile.skills) : [];
  const factSkills = confirmedFacts.flatMap((fact) => stringArray(fact.skills));
  const allowedSkillLookup = new Map(
    [...profileSkills, ...factSkills].map((skill) => [skill.toLowerCase(), skill]),
  );

  const selectedFactIds = stringArray(value.selected_fact_ids)
    .filter((id) => validIds.has(id))
    .slice(0, 30);
  const rewrites = recordArray(value.rewrites).flatMap((rewrite) => {
    const requestedIds = stringArray(rewrite.source_fact_ids);
    if (!requestedIds.length || !requestedIds.every((id) => validIds.has(id))) return [];
    const evidence = requestedIds.map((id) => JSON.stringify(factById.get(id))).join(" ");
    const rawZh = stringValue(rewrite.zh);
    const rawEn = stringValue(rewrite.en);
    const zh = hasUnsupportedNumbers(rawZh, evidence) ? "" : rawZh;
    const en = hasUnsupportedNumbers(rawEn, evidence) ? "" : rawEn;
    if (!zh && !en) return [];
    return [{ source_fact_ids: requestedIds, zh, en }];
  }).slice(0, 60);
  const skills = stringArray(value.skills)
    .map((skill) => allowedSkillLookup.get(skill.toLowerCase()) || "")
    .filter(Boolean)
    .filter((skill, index, all) => all.indexOf(skill) === index);
  const gaps = recordArray(value.gaps).map((gap) => ({
    requirement: stringValue(gap.requirement),
    reason: stringValue(gap.reason),
    advice: stringValue(gap.advice),
  })).filter((gap) => gap.requirement).slice(0, 30);

  return {
    summary: stringValue(value.summary),
    selected_fact_ids: selectedFactIds,
    rewrites,
    skills,
    gaps,
    questions: stringArray(value.questions).slice(0, 30),
  };
}

function sanitizeExtractedFacts(value: unknown, sourceContent: string, sourceId: string) {
  if (!isRecord(value)) return [];
  const categories = new Set(["education", "experience", "project", "publication", "leadership", "award"]);
  const sourceLower = sourceContent.toLowerCase();

  return recordArray(value.facts).flatMap((fact) => {
    const category = stringValue(fact.category);
    if (!categories.has(category)) return [];
    const titleZh = stringValue(fact.titleZh);
    const organizationZh = stringValue(fact.organizationZh);
    const bulletsZh = stringArray(fact.bulletsZh)
      .filter((bullet) => !hasUnsupportedNumbers(bullet, sourceContent));
    if (!titleZh || !organizationZh || !bulletsZh.length) return [];

    const skills = stringArray(fact.skills)
      .filter((skill) => sourceLower.includes(skill.toLowerCase()));
    return [{
      id: `extracted-${crypto.randomUUID()}`,
      category,
      titleZh,
      titleEn: stringValue(fact.titleEn),
      organizationZh,
      organizationEn: stringValue(fact.organizationEn),
      location: stringValue(fact.location),
      locationEn: stringValue(fact.locationEn),
      period: stringValue(fact.period),
      bulletsZh,
      bulletsEn: stringArray(fact.bulletsEn)
        .filter((bullet) => !hasUnsupportedNumbers(bullet, sourceContent)),
      skills,
      tags: stringArray(fact.tags),
      verification: "needs_confirmation",
      sourceId,
    }];
  }).slice(0, 80);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordArray(value: unknown) {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map(stringValue).filter(Boolean)
    : [];
}

function numericTokens(value: string) {
  return (value.match(/\d+(?:[.,]\d+)*(?:%|％)?/g) || [])
    .map((token) => token.replace(/[,%％]/g, ""));
}

function hasUnsupportedNumbers(candidate: string, evidence: string) {
  if (!candidate) return false;
  const allowed = new Set(numericTokens(evidence));
  return numericTokens(candidate).some((token) => !allowed.has(token));
}

function stripCodeFence(value: string) {
  return value.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
