// One coalescing background publisher. SQLite is the pending work record: startup
// republishes its latest state, so no second journal or durable queue is needed.
export class PublicSync {
  constructor({ generation, publish, retryMs = 5000 }) {
    this.generation = generation; this.publish = publish; this.retryMs = retryMs;
    this.synced = -1; this.pendingSince = null; this.error = false; this.closed = false;
  }
  status() { return { pending: this.synced !== this.generation(), pendingSince: this.pendingSince, error: this.error }; }
  schedule() {
    if (this.closed || this.synced === this.generation()) return;
    this.pendingSince ??= Date.now();
    if (!this.timer && !this.running) { this.timer = setTimeout(() => { this.timer = null; void this.flush().catch(() => {}); }, 0); this.timer.unref?.(); }
  }
  async flush() {
    if (this.running) { await this.running; if (this.synced !== this.generation()) return this.flush(); return; }
    clearTimeout(this.timer); this.timer = null;
    if (this.synced === this.generation()) return;
    this.pendingSince ??= Date.now();
    this.running = (async () => {
      while (!this.closed && this.synced !== this.generation()) {
        const generation = this.generation();
        await this.publish();
        this.synced = generation; this.error = false;
      }
      this.pendingSince = null;
    })();
    try { await this.running; }
    catch (error) {
      this.error = true;
      if (!this.closed) { this.timer = setTimeout(() => { this.timer = null; void this.flush().catch(() => {}); }, this.retryMs); this.timer.unref?.(); }
      throw error;
    } finally { this.running = null; }
  }
  close() { this.closed = true; clearTimeout(this.timer); }
}
