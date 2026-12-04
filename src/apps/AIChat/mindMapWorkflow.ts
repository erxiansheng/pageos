import { appTool } from '@/lib/assistantAppTools';
import type { useOpenApp } from '@/hooks/useOpenApp';
import type { StepReporter } from './sheetWorkflow';

export type MindMapAction = {
  type: 'mindmap';
  name: string;
  branches: { title: string; children: string[] }[];
};

export function wantsMindMap(text: string) {
  return /(?:思维导图|脑图|mind\s*map)/i.test(text) &&
    /(?:写|做|建|生成|画|绘制|制作|整理|create|draw|generate)/i.test(text);
}

export function inlineMindMap(text: string): MindMapAction | undefined {
  const name = text.match(/(?:中心)?主题\s*(?:是|为|[:：])\s*([^，。；,;\n]+)/u)?.[1]?.trim();
  const outline = text.match(/(?:分支|一级节点)\s*(?:包含|包括|有|[:：])\s*([^。；;\n]+)/u)?.[1];
  if (!name || !outline) return;
  const branches = outline.replace(/[。！.!]+$/u, '').split(/\s*(?:、|[，,]|以及|和|与)\s*/u)
    .filter(Boolean).map(title => ({ title, children: [] }));
  if (name.length > 120 || branches.length < 2 || branches.length > 8 ||
    branches.some(branch => branch.title.length > 24 || /(?:并|然后|接着|子节点|详情|补充|展开)/u.test(branch.title))) return;
  return { type: 'mindmap', name, branches };
}

export const mindMapPrompt = '根据用户要求规划思维导图。输出 JSON，格式为 {"name":"中心主题","branches":[{"title":"一级分支","children":["二级节点"]}]}。name 必须是用户的主题。branches 必须有 2 到 5 个不同的分支，每支给出 1 到 3 个与该分支相关的简短子节点。';

export const mindMapSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 100 },
    branches: { type: 'array', minItems: 2, maxItems: 5, items: {
      type: 'object',
      properties: { title: { type: 'string', minLength: 1 }, children: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', minLength: 1 } } },
      required: ['title', 'children'], additionalProperties: false,
    } },
  },
  required: ['name', 'branches'], additionalProperties: false,
};

export function parseMindMap(answer: string): MindMapAction {
  const { name, branches } = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  const valid = (value: unknown): value is string =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= 120;
  if (!valid(name) || !Array.isArray(branches) || branches.length < 2 || branches.length > 8 ||
    branches.some(branch => !valid(branch?.title) || !Array.isArray(branch.children) || branch.children.length > 6 || !branch.children.every(valid))) {
    throw new Error('生成的思维导图缺少主题或有效分支。请提供主题与要点后重试。');
  }
  return { type: 'mindmap', name: name.trim(), branches: branches.map(({ title, children }) => ({
    title: title.trim(), children: children.map((child: string) => child.trim()),
  })) };
}

export async function runMindMap(action: MindMapAction, openApp: ReturnType<typeof useOpenApp>, signal: AbortSignal, report: StepReporter) {
  const opening = '打开新的思维导图';
  const saving = '填入主题和分支，保存后读回';
  report(opening, 'running');
  const id = openApp('dasb-mindmap', { assistantFreshMindMap: true });
  if (!id) {
    report(opening, 'error');
    throw new Error('无法打开思维导图。');
  }
  report(opening, 'done');
  report(saving, 'running');
  try {
    const result = await appTool(id, 'mindmap.create', action, signal) as { name: string; branches: MindMapAction['branches'] };
    const matches = result.name === action.name && result.branches.length === action.branches.length &&
      result.branches.every((branch, index) => branch.title === action.branches[index].title &&
        JSON.stringify(branch.children) === JSON.stringify(action.branches[index].children));
    if (!matches) throw new Error('保存后的导图与计划不一致。');
    report(saving, 'done', action.branches.length + ' 个一级分支');
    return action.name;
  } catch (error) {
    report(saving, 'error', error instanceof Error ? error.message : '导图保存失败');
    throw error;
  }
}
