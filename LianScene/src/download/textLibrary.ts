import { onlineAsset, sameAsset } from "../assetUrl";
import { mayDownload } from "../sync/hostTrust";
import { t } from "../locale";
import { MAX_ENV_SHADER } from "../types";
import type { ImageAssetItem, ImageAssetState } from "../scene/imageAssets";

interface TextJob {
    url: string;
    label: string;
    kind: "shader" | "script";
    limit: number;
    truncated: boolean;
    state: ImageAssetState | "idle";
    text: string | null;
    token: number;
    needed: boolean;
}

export interface TextWatchItem {
    url: string;
    label: string;
    kind?: "shader" | "script";
    limit?: number;
}

/** 着色器和脚本源码走和图片同一条白名单。着色器下完后按正文上限截断，脚本保留全文。 */
export class TextLibrary {
    private readonly jobs: TextJob[] = [];
    revision = 0;

    watch(items: TextWatchItem[]): void {
        const live = new Set<TextJob>();
        for (const item of items) {
            const kind = item.kind ?? "shader";
            const job = this.ensure(item.url, item.label, kind, kind === "script" ? 0 : (item.limit ?? MAX_ENV_SHADER));
            job.label = item.label;
            job.url = item.url;
            if (kind === "script") {
                job.kind = "script";
                job.limit = 0;
            } else if (job.kind !== "script") {
                job.limit = Math.max(job.limit, item.limit ?? MAX_ENV_SHADER);
            }
            job.needed = true;
            live.add(job);
            if (job.state === "idle" || job.state === "blocked") this.start(job);
            else if (job.state === "ready" && job.kind === "script" && job.truncated) this.start(job);
        }
        for (const job of this.jobs) job.needed = live.has(job);
    }

    current(url: string): string | null {
        const job = this.find(url);
        return job?.state === "ready" && job.text != null ? job.text : null;
    }

    retry(url: string): void {
        const job = this.find(url);
        if (!job || job.state === "ready") return;
        this.start(job);
    }

    releaseTrusted(): void {
        for (const job of this.jobs) {
            if (job.needed && job.state === "blocked") this.start(job);
        }
    }

    report(): ImageAssetItem[] {
        return this.jobs.filter((job) => job.needed && job.state !== "idle").map((job) => ({
            url: job.url,
            label: t(job.kind === "script" ? "label.scriptSource" : "label.shaderSource", { name: job.label }),
            state: job.state as ImageAssetState,
        }));
    }

    pending(): boolean {
        return this.jobs.some((job) => job.needed && job.state !== "ready");
    }

    private ensure(url: string, label: string, kind: "shader" | "script", limit: number): TextJob {
        const found = this.find(url);
        if (found) return found;
        const job: TextJob = {
            url,
            label,
            kind,
            limit,
            truncated: false,
            state: "idle",
            text: null,
            token: 0,
            needed: false,
        };
        this.jobs.push(job);
        return job;
    }

    private find(url: string): TextJob | undefined {
        return this.jobs.find((job) => sameAsset(job.url, url));
    }

    private start(job: TextJob): void {
        if (!mayDownload(job.url)) {
            if (job.state !== "blocked") {
                job.state = "blocked";
                this.revision += 1;
            }
            return;
        }
        const token = ++job.token;
        job.state = "loading";
        this.revision += 1;
        fetch(onlineAsset(job.url), { credentials: "omit" }).then(async (response) => {
            if (token !== job.token) return;
            if (!response.ok) throw new Error("bad status");
            const raw = await response.text();
            const text = job.limit > 0 ? raw.slice(0, job.limit) : raw;
            job.truncated = job.limit > 0 && raw.length > job.limit;
            if (token !== job.token) return;
            if (!text.trim()) throw new Error("empty shader");
            job.text = text;
            job.state = "ready";
            this.revision += 1;
        }).catch(() => {
            if (token !== job.token) return;
            job.state = "failed";
            this.revision += 1;
        });
    }
}
