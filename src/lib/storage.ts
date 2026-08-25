import { useEffect, useState } from "react";
import { demoWorkspace } from "../domain/demo";
import type { ResumeWorkspace } from "../domain/types";

const STORAGE_KEY = "resume-agent.workspace.v1";

function cloneDemo(): ResumeWorkspace {
  return JSON.parse(JSON.stringify(demoWorkspace)) as ResumeWorkspace;
}

export function loadWorkspace(): ResumeWorkspace {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return cloneDemo();

  try {
    const parsed = JSON.parse(raw) as ResumeWorkspace;
    if (parsed.version !== 1 || !Array.isArray(parsed.facts) || !parsed.profile) {
      return cloneDemo();
    }
    return parsed;
  } catch {
    return cloneDemo();
  }
}

export function usePersistentWorkspace() {
  const [workspace, setWorkspace] = useState<ResumeWorkspace>(() => loadWorkspace());

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
  }, [workspace]);

  return [workspace, setWorkspace] as const;
}

export function resetWorkspace(): ResumeWorkspace {
  window.localStorage.removeItem(STORAGE_KEY);
  return cloneDemo();
}

export function createEmptyWorkspace(): ResumeWorkspace {
  return {
    version: 1,
    profile: {
      nameZh: "",
      nameEn: "",
      email: "",
      phone: "",
      location: "",
      locationEn: "",
      links: [],
      headlineZh: "",
      headlineEn: "",
      skills: [],
    },
    facts: [],
    sources: [],
    applications: [],
    settings: {
      accent: "#3157D5",
      languageMode: "auto",
      modelProvider: "openai-compatible",
      modelName: "",
    },
  };
}
