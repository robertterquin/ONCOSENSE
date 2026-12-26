import type { CancerType } from '@/types/cancerType';
import type { PreventionTip } from '@/types/preventionTip';
import type { Question } from '@/types/question';
import type { Resource } from '@/types/resource';
import type { SelfCheckGuide } from '@/types/selfCheckGuide';

export type SearchableData = {
  cancers: CancerType[];
  guides: SelfCheckGuide[];
  tips: PreventionTip[];
  resources: Resource[];
  questions: Question[];
};

export type UniversalSearchResults = {
  cancers: CancerType[];
  guides: SelfCheckGuide[];
  tips: PreventionTip[];
  resources: Resource[];
  questions: Question[];
  totalCount: number;
};

const lower = (text: string) => text.trim().toLowerCase();

const matches = (words: string[], ...fields: (string | null | undefined | string[])[]) => {
  const haystack = fields
    .flatMap((field) => (Array.isArray(field) ? field : field ? [field] : []))
    .map(lower);
  return words.every((word) => haystack.some((item) => item.includes(word)));
};

/**
 * Universal search across all OncoSense domains:
 * - Cancer types and symptoms
 * - Self-check guides
 * - Daily prevention tips and habits
 * - Health resources, hotlines & screening centers
 * - Community discussions & survivor questions
 */
export function searchUniversal(data: SearchableData, rawQuery: string): UniversalSearchResults {
  const words = lower(rawQuery).split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return {
      cancers: [],
      guides: [],
      tips: [],
      resources: [],
      questions: [],
      totalCount: 0,
    };
  }

  const cancers = data.cancers.filter((c) =>
    matches(
      words,
      c.name,
      c.description,
      c.symptoms,
      c.riskFactors,
      c.preventionTips,
      c.screeningMethods,
      c.earlyDetectionInfo,
    ),
  );

  const guides = data.guides.filter((g) =>
    matches(words, g.title, g.cancerType, g.description, g.warningSigns),
  );

  const tips = data.tips.filter((t) =>
    matches(words, t.title, t.description, t.category, t.sourceName, t.detailedInfo),
  );

  const resources = data.resources.filter((r) =>
    matches(words, r.name, r.description, r.address, r.location, r.type, r.phone),
  );

  const questions = data.questions.filter((q) =>
    matches(words, q.title, q.content, q.category, q.tags),
  );

  const totalCount =
    cancers.length + guides.length + tips.length + resources.length + questions.length;

  return {
    cancers,
    guides,
    tips,
    resources,
    questions,
    totalCount,
  };
}

export const SUGGESTED_SEARCHES = [
  'Breast',
  'Colorectal',
  'Mammogram',
  'Smoke-free',
  'HPV vaccine',
  'Screening center',
  'Support group',
  'Financial support',
] as const;
