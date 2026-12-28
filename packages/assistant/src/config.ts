import { DEFAULT_CONFIG, type AssistantConfig } from './types';

/** 环境探测：Chrome 扩展 content / options 中存在 chrome.storage */
export function hasChromeStorage(): boolean {
  return typeof globalThis !== 'undefined'
    && !!(globalThis as { chrome?: { storage?: { local?: unknown } } }).chrome?.storage?.local;
}

type ChromeChangeMap = Record<string, { newValue?: AssistantConfig }>;
interface ChromeStorageLike {
  storage?: {
    local?: {
      get: (keys: string | string[]) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    };
    onChanged?: {
      addListener: (cb: (changes: ChromeChangeMap, area: string) => void) => void;
    };
  };
}

/**
 * AssistantConfigStore —— 同一份配置在三种运行时中持久化：
 * 1) Chrome 扩展：chrome.storage.local（popup / options / content 共享）
 * 2) 普通网页 / Demo：localStorage
 * 3) 都不可用：内存态
 */
export class AssistantConfigStore {
  private cache: AssistantConfig;
  private key: string;
  private overrides: Partial<AssistantConfig>;
  private listeners = new Set<(c: AssistantConfig) => void>();

  constructor(initial?: Partial<AssistantConfig>, storageKey = 'promptflow.assistant.config') {
    this.key = storageKey;
    this.overrides = initial ?? {};
    this.cache = { ...DEFAULT_CONFIG, ...this.overrides };
  }

  async load(): Promise<AssistantConfig> {
    if (hasChromeStorage()) {
      const chrome = (globalThis as unknown as { chrome: { storage: { local: { get: (k: string) => Promise<Record<string, unknown>> } } } }).chrome;
      const got = await chrome.storage.local.get(this.key);
      const saved = got[this.key] as Partial<AssistantConfig> | undefined;
      this.cache = { ...DEFAULT_CONFIG, ...saved, ...this.overrides };
    } else if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(this.key);
        if (raw) this.cache = { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AssistantConfig>), ...this.overrides };
      } catch {
        /* 损坏的配置忽略，回到默认 */
      }
    }
    return this.get();
  }

  get(): AssistantConfig {
    return { ...this.cache };
  }

  async save(patch: Partial<AssistantConfig>): Promise<AssistantConfig> {
    this.cache = { ...this.cache, ...patch };
    if (hasChromeStorage()) {
      const chrome = (globalThis as unknown as { chrome: { storage: { local: { set: (o: Record<string, unknown>) => Promise<void> } } } }).chrome;
      await chrome.storage.local.set({ [this.key]: this.cache });
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.key, JSON.stringify(this.cache));
    }
    this.listeners.forEach((fn) => fn(this.get()));
    return this.get();
  }

  subscribe(fn: (c: AssistantConfig) => void): () => void {
    this.listeners.add(fn);
    const chrome = (globalThis as unknown as { chrome?: ChromeStorageLike }).chrome;
    if (chrome?.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[this.key]?.newValue) {
          this.cache = { ...DEFAULT_CONFIG, ...changes[this.key]!.newValue };
          fn(this.get());
        }
      });
    }
    return () => this.listeners.delete(fn);
  }
}
