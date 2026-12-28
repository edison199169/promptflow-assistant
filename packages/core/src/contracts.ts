import type { PromptContract } from './types';

/** 极简 {{var}} 模板渲染（缺失变量保留原样并记录） */
export function renderTemplate(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.$]+)\s*\}\}/g, (_, key: string) => {
    const v = key.split('.').reduce<unknown>((acc, k) => {
      if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[k];
      return undefined;
    }, vars);
    if (v === undefined || v === null) return `{{${key}}}`;
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) {
      // 知识片段等对象数组：渲染为可读列表，避免 [object Object]
      return v
        .map((item, i) => {
          if (item && typeof item === 'object') {
            const rec = item as Record<string, unknown>;
            return `${i + 1}. ${rec.title ?? ''}${rec.snippet ? ` — ${rec.snippet}` : ''}`.trim();
          }
          return String(item);
        })
        .join('\n');
    }
    if (typeof v === 'object') {
      try {
        return JSON.stringify(v);
      } catch {
        return String(v);
      }
    }
    return String(v);
  });
}

/** 按 JSON Schema 做轻量结构校验（type + required + 递归 properties/items） */
export function validateJsonSchema(
  data: unknown,
  schema?: PromptContract['outputSchema'],
): { ok: true } | { ok: false; errors: string[] } {
  if (!schema) return { ok: true };
  const errors: string[] = [];
  walk(data, schema, '$', errors);
  return errors.length ? { ok: false, errors } : { ok: true };
}

function walk(data: unknown, schema: NonNullable<PromptContract['outputSchema']>, path: string, errors: string[]) {
  if (schema.type === 'object') {
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      errors.push(`${path} 应为 object`);
      return;
    }
    const obj = data as Record<string, unknown>;
    for (const req of schema.required ?? []) {
      if (!(req in obj)) errors.push(`${path}.${req} 缺少必填字段`);
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (key in obj) walk(obj[key], sub, `${path}.${key}`, errors);
    }
  } else if (schema.type === 'array') {
    if (!Array.isArray(data)) {
      errors.push(`${path} 应为 array`);
      return;
    }
    if (schema.items) data.forEach((item, i) => walk(item, schema.items!, `${path}[${i}]`, errors));
  } else if (schema.type === 'string' && typeof data !== 'string') {
    errors.push(`${path} 应为 string`);
  } else if (schema.type === 'number' && typeof data !== 'number') {
    errors.push(`${path} 应为 number`);
  } else if (schema.type === 'boolean' && typeof data !== 'boolean') {
    errors.push(`${path} 应为 boolean`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((v) => JSON.stringify(v) === JSON.stringify(data))) {
    errors.push(`${path} 不在允许的枚举范围内`);
  }
}

/** 契约版本工具：semver-ish 自增 patch */
export function bumpVersion(version: string, level: 'major' | 'minor' | 'patch' = 'patch'): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) return `${version}-next`;
  let [, major, minor, patch] = m;
  if (level === 'major') {
    major = String(Number(major) + 1);
    minor = '0';
    patch = '0';
  } else if (level === 'minor') {
    minor = String(Number(minor) + 1);
    patch = '0';
  } else {
    patch = String(Number(patch) + 1);
  }
  return `${major}.${minor}.${patch}`;
}

export const CONTRACT_KEY = (id: string, version: string) => `${id}@${version}`;
