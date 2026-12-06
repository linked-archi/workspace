import { mountWorkspace, type WorkspaceHandle } from '../app/mount';
import { resolveConfig, type ElementAttributes, type WorkspaceConfig } from '../config';
import { toWorkspaceError } from '../errors';
import { emitter, type Emit } from './events';
import { adoptStyles } from './styles';

// Defining the class must not fail where there is no DOM (a host's server-side rendering imports it).
const Base: typeof HTMLElement = typeof HTMLElement === 'undefined'
  ? (class {} as unknown as typeof HTMLElement)
  : HTMLElement;

const OBSERVED = ['model', 'version', 'base', 'routing', 'locale'] as const;

/**
 * `<la-workspace>`: a hand-written custom element that mounts one Vue application into its shadow
 * root (WD-1). A change of configuration or attributes mounts it again; removing the element
 * unmounts it and frees what it held (Req 1.5).
 */
export class LaWorkspaceElement extends Base {
  static get observedAttributes(): readonly string[] {
    return OBSERVED;
  }

  #config: WorkspaceConfig | undefined;
  #handle: WorkspaceHandle | undefined;
  #pending = false;
  #restoringAttribute = false;
  readonly #emit: Emit;
  readonly #container: HTMLDivElement;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    adoptStyles(root);
    this.#container = document.createElement('div');
    this.#container.className = 'law-host';
    root.append(this.#container);
    this.#emit = emitter(this);
  }

  get config(): WorkspaceConfig | undefined {
    return this.#config;
  }

  set config(value: WorkspaceConfig | undefined) {
    if (this.#rejectDirtyChange()) return;
    this.#config = value;
    this.#schedule();
  }

  connectedCallback(): void {
    this.#upgradeConfig();
    // Connected again after a move: the app is still mounted, and stays.
    if (this.#handle === undefined) this.#schedule();
  }

  disconnectedCallback(): void {
    // A move within the page disconnects and connects in one task: keep the app through it.
    queueMicrotask(() => {
      if (!this.isConnected) this.#unmount();
    });
  }

  attributeChangedCallback(_name: string, before: string | null, after: string | null): void {
    if (this.#restoringAttribute || before === after) return;
    if (this.#rejectDirtyChange()) {
      this.#restoringAttribute = true;
      if (before === null) this.removeAttribute(_name); else this.setAttribute(_name,before);
      this.#restoringAttribute = false;
      return;
    }
    this.#schedule();
  }

  /** A host may set `config` before the element is defined; take that value over. */
  #upgradeConfig(): void {
    if (!Object.prototype.hasOwnProperty.call(this, 'config')) return;
    const self = this as unknown as Record<string, unknown>;
    const value = self.config as WorkspaceConfig | undefined;
    delete self.config;
    this.config = value;
  }

  /** Attribute and property changes in one task mount once. */
  #schedule(): void {
    if (this.#pending) return;
    this.#pending = true;
    queueMicrotask(() => {
      this.#pending = false;
      if (this.isConnected) this.#mount();
    });
  }

  #attributes(): ElementAttributes {
    return {
      model: this.getAttribute('model'),
      version: this.getAttribute('version'),
      base: this.getAttribute('base'),
      routing: this.getAttribute('routing'),
      locale: this.getAttribute('locale'),
    };
  }

  #rejectDirtyChange(): boolean {
    if (!this.#handle?.isDirty()) return false;
    this.#emit('la-error', {code:'source-failed',message:'Save or discard the current draft before changing workspace configuration.'});
    return true;
  }

  #mount(): void {
    if (this.#rejectDirtyChange()) return;
    this.#unmount();
    try {
      const config = resolveConfig(this.#config, this.#attributes(), document.documentElement.lang);
      this.#handle = mountWorkspace(this.#container, config, this.#emit, this);
    } catch (error) {
      const failure = toWorkspaceError(error);
      const message = document.createElement('p');
      message.className = 'law-fatal';
      message.setAttribute('role', 'alert');
      message.textContent = failure.message;
      this.#container.replaceChildren(message);
      this.#emit('la-error', { code: failure.code, message: failure.message });
    }
  }

  #unmount(): void {
    this.#handle?.unmount();
    this.#handle = undefined;
    this.#container.replaceChildren();
  }
}
