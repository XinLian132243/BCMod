/** 游玩时脚本提示。样式集中在这一处，避免散落在播放循环里。 */
export class ScriptToast {
    private readonly el = document.createElement("div");
    private until = 0;

    constructor() {
        this.el.style.cssText = "position:fixed;z-index:40;display:none;max-width:360px;padding:8px 12px;border-radius:8px;background:rgba(18,16,14,.88);color:#f6f3ec;font:14px/1.4 Segoe UI,sans-serif;pointer-events:none";
        document.body.append(this.el);
    }

    hide(): void {
        this.el.style.display = "none";
        this.until = 0;
    }

    show(text: string, rect: DOMRect | null): void {
        const clean = text.trim().slice(0, 200);
        if (!clean) return;
        this.el.textContent = clean;
        this.el.style.display = "block";
        this.until = nowMs() + 3200;
        this.paint(rect);
    }

    paint(rect: DOMRect | null): void {
        if (this.el.style.display === "none") return;
        if (nowMs() >= this.until) {
            this.hide();
            return;
        }
        if (!rect) return;
        this.el.style.left = `${rect.left + 16}px`;
        this.el.style.top = `${rect.top + rect.height - 56}px`;
    }
}

export function nowMs(): number {
    return typeof CurrentTime === "number" ? CurrentTime : Date.now();
}
