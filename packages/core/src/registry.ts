import type {
  Executor,
  NodeTypeDefinition,
  PluginRegistry,
  PromptFlowPlugin,
  RendererDescriptor,
  ThemeTokens,
  Validator,
} from './types';

/**
 * PluginRegistry —— 贯穿三端的五个注册口：
 * nodeType / executor / validator / nodeRenderer / theme。
 * 框架无关；Vue / React / Vanilla 适配器只负责把注册内容接到各自渲染机制。
 */
export class Registry implements PluginRegistry {
  private nodeTypes = new Map<string, NodeTypeDefinition>();
  private executors = new Map<string, Executor>();
  private validators = new Map<string, Validator>();
  private renderers = new Map<string, RendererDescriptor>();
  private themes: ThemeTokens[] = [];
  private plugins: PromptFlowPlugin[] = [];
  private teardowns: Array<() => void> = [];

  use(plugin: PromptFlowPlugin): this {
    if (this.plugins.some((p) => p.name === plugin.name)) return this;
    const teardown = plugin.setup(this as PluginRegistry);
    if (typeof teardown === 'function') this.teardowns.push(teardown);
    this.plugins.push(plugin);
    return this;
  }

  registerNodeType = (definition: NodeTypeDefinition): void => {
    this.nodeTypes.set(definition.type, definition);
  };

  registerExecutor = (kind: string, executor: Executor): void => {
    this.executors.set(kind, executor);
  };

  registerValidator = (kind: string, validator: Validator): void => {
    this.validators.set(kind, validator);
  };

  registerNodeRenderer = (type: string, renderer: RendererDescriptor): void => {
    this.renderers.set(type, renderer);
  };

  registerTheme = (theme: ThemeTokens): void => {
    this.themes.push(theme);
  };

  getNodeType = (type: string) => this.nodeTypes.get(type);
  listNodeTypes = () => [...this.nodeTypes.values()];
  getExecutor = (kind: string) => this.executors.get(kind);
  getValidator = (kind: string) => this.validators.get(kind);
  getRenderer = (type: string) => this.renderers.get(type);
  getThemes = () => [...this.themes];
  listPlugins = () => [...this.plugins];

  dispose(): void {
    this.teardowns.forEach((fn) => {
      try {
        fn();
      } catch {
        /* teardown best-effort */
      }
    });
    this.teardowns = [];
  }
}
