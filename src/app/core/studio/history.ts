/**
 * Snapshot history for the editors.
 *
 * Snapshots are immutable value objects, which keeps undo/redo cheap and predictable:
 * there is no imperative replay, so no edit path can drift out of sync with the stack.
 * The stack is bounded so a long session cannot grow without limit.
 */
export class History<T> {
  private states: T[];
  private index = 0;

  constructor(
    initial: T,
    private readonly limit = 40,
  ) {
    this.states = [initial];
  }

  get canUndo(): boolean {
    return this.index > 0;
  }

  get canRedo(): boolean {
    return this.index < this.states.length - 1;
  }

  get current(): T {
    return this.states[this.index];
  }

  get depth(): number {
    return this.states.length;
  }

  /** Records a new state. Identical consecutive states are ignored. */
  push(state: T): T {
    if (Object.is(state, this.states[this.index])) return this.current;
    this.states = this.states.slice(0, this.index + 1);
    this.states.push(state);
    if (this.states.length > this.limit) this.states.shift();
    this.index = this.states.length - 1;
    return this.current;
  }

  undo(): T {
    if (this.canUndo) this.index -= 1;
    return this.current;
  }

  redo(): T {
    if (this.canRedo) this.index += 1;
    return this.current;
  }

  /** Replaces the whole history — used when a new document is opened. */
  reset(state: T): T {
    this.states = [state];
    this.index = 0;
    return state;
  }
}
