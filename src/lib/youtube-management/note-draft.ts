export class AppearanceNoteDraft {
  text: string;
  saved: string;
  saving = false;
  error = "";
  private timer?: ReturnType<typeof setTimeout>;
  private composing = false;

  constructor(
    text: string,
    public revision: number,
    private persist: (text: string, revision: number) => Promise<number>,
    private changed: () => void,
    private finished: (error?: string) => void,
  ) {
    this.text = this.saved = text;
  }

  edit(text: string, composing: boolean) {
    this.text = text;
    this.composing = composing;
    if (text === this.saved) this.error = "";
    clearTimeout(this.timer);
    this.changed();
    if (!composing && !this.error) this.timer = setTimeout(() => void this.flush(), 450);
  }

  async flush() {
    clearTimeout(this.timer);
    if (this.saving || this.composing || this.error || this.text === this.saved) return;
    this.saving = true;
    this.changed();
    try {
      while (!this.composing && this.text !== this.saved) {
        const text = this.text;
        this.revision = await this.persist(text, this.revision);
        this.saved = text;
      }
      this.finished();
    } catch (error) {
      this.error = error instanceof Error ? error.message : "메모를 저장하지 못했습니다.";
      this.finished(this.error);
    } finally {
      this.saving = false;
      this.changed();
    }
  }
}
