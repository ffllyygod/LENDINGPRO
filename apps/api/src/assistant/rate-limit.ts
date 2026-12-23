const MINUTE = 60_000;
const MAX_KEYS = 10_000;

/**
 * Counts events per key over the last minute, in memory. That is enough for one
 * API instance. Several instances would need a shared store such as Redis.
 */
export class RateLimit {
  private readonly events = new Map<string, number[]>();

  constructor(private readonly perMinute: number) {}

  /** How many milliseconds until another event is allowed, without recording one. */
  wait(key: string): number {
    const now = Date.now();
    const recent = this.recent(key, now);
    return recent.length >= this.perMinute ? recent[0]! + MINUTE - now : 0;
  }

  /** Records an event and returns 0, or returns how many milliseconds to wait. */
  take(key: string): number {
    const wait = this.wait(key);
    if (wait > 0) return wait;
    const now = Date.now();
    const recent = this.recent(key, now);
    recent.push(now);
    this.events.delete(key); // moves the key to the end, so the oldest are first
    this.events.set(key, recent);
    if (this.events.size > MAX_KEYS) this.events.delete(this.events.keys().next().value!);
    return 0;
  }

  private recent(key: string, now: number): number[] {
    return (this.events.get(key) ?? []).filter((time) => now - time < MINUTE);
  }
}
