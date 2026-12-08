/**
 * Minimal observer base class.
 * Game extends it so React can subscribe (via useSyncExternalStore) and re-render
 * whenever the game changes, without the engine knowing anything about React.
 */
export abstract class Observable {
  private listeners = new Set<() => void>();
  private version = 0;

  /** Arrow functions keep `this` bound, so these can be passed straight to React. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Changes on every notify(); React uses it to detect updates. */
  readonly getVersion = (): number => this.version;

  protected notify(): void {
    this.version += 1;
    this.listeners.forEach((listener) => listener());
  }
}
