export class SaveQueue {
  revision = 0;
  persisted = 0;
  running = false;
  private next?: { version: number; save: () => Promise<void> };
  private active = -1;
  private cancelled = false;
  constructor(
    public report: (
      state: "저장 중" | "수정됨" | "저장됨" | "저장 실패",
      failure?: unknown,
    ) => void = () => {},
  ) {}
  subscribe(listener: SaveQueue["report"]) {
    this.report = listener;
    return () => {
      this.report = () => {};
    };
  }
  get dirty() {
    return this.persisted !== this.revision;
  }
  change() {
    this.revision++;
    if (!this.running) this.report("수정됨");
  }
  request(save: () => Promise<void>) {
    if (this.cancelled || this.active === this.revision) return;
    this.next = { version: this.revision, save };
    if (!this.running) void this.drain();
  }
  private async drain() {
    this.running = true;
    while (this.next && !this.cancelled) {
      const job = this.next;
      this.next = undefined;
      this.active = job.version;
      this.report("저장 중");
      try {
        await job.save();
        this.persisted = job.version;
      } catch (error) {
        this.next = undefined;
        this.running = false;
        this.active = -1;
        if (!this.cancelled) this.report("저장 실패", error);
        return;
      }
    }
    this.running = false;
    this.active = -1;
    if (!this.cancelled) this.report(this.dirty ? "수정됨" : "저장됨");
  }
  dispose() {
    this.cancelled = true;
    this.next = undefined;
  }
}
