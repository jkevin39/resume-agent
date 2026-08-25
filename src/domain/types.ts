export type VerificationState = "confirmed" | "needs_confirmation" | "derived" | "private";

export type FactCategory =
  | "education"
  | "experience"
  | "project"
  | "publication"
  | "leadership"
  | "award";

export type ApplicationStatus =
  | "researching"
  | "preparing"
  | "submitted"
  | "assessment"
  | "interview"
  | "offer"
  | "rejected"
  | "withdrawn";

export type LanguageMode = "auto" | "zh" | "bilingual";

export interface Profile {
  nameZh: string;
  nameEn: string;
  email: string;
  phone: string;
  location: string;
  locationEn?: string;
  links: string[];
  headlineZh: string;
  headlineEn: string;
  skills: string[];
}

export interface ResumeFact {
  id: string;
  category: FactCategory;
  titleZh: string;
  titleEn?: string;
  organizationZh: string;
  organizationEn?: string;
  location?: string;
  locationEn?: string;
  period: string;
  bulletsZh: string[];
  bulletsEn?: string[];
  skills: string[];
  tags: string[];
  verification: VerificationState;
  sourceId?: string;
}

export interface SourceDocument {
  id: string;
  name: string;
  format: "txt" | "md" | "json" | "pdf";
  content: string;
  importedAt: string;
  status: "pending" | "reviewed";
}

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  location: string;
  status: ApplicationStatus;
  appliedAt: string;
  resumeVersion: string;
  jd: string;
  notes: string;
}

export interface WorkspaceSettings {
  accent: string;
  languageMode: LanguageMode;
  modelProvider: "openai-compatible";
  modelName: string;
}

export interface ResumeWorkspace {
  version: 1;
  profile: Profile;
  facts: ResumeFact[];
  sources: SourceDocument[];
  applications: ApplicationRecord[];
  settings: WorkspaceSettings;
}

export interface RequirementMatch {
  id: string;
  label: string;
  aliases: string[];
  priority: "must" | "important" | "bonus";
  status: "matched" | "transferable" | "gap";
  evidenceIds: string[];
}

export interface MatchReport {
  requirements: RequirementMatch[];
  coverage: number;
  detectedLanguage: "zh" | "en";
}

export interface AgentDraft {
  summary: string;
  selected_fact_ids: string[];
  rewrites: Array<{
    source_fact_ids: string[];
    zh: string;
    en: string;
  }>;
  skills: string[];
  gaps: Array<{
    requirement: string;
    reason: string;
    advice: string;
  }>;
  questions: string[];
}
