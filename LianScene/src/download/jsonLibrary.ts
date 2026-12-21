import { onlineAsset, sameAsset } from "../assetUrl";
import { sceneFromText } from "../document/text";
import { sceneKey } from "../document/nodes";
import { mayDownload } from "../sync/hostTrust";
import { t } from "../locale";
import { MAX_SCENE_JSON, type SceneData } from "../types";
import type { ImageAssetItem, ImageAssetState } from "../scene/imageAssets";

interface JsonJob {
    url: string;
    label: string;
    state: ImageAssetState | "idle";
    text: string | null;
    scene: SceneData | null;
    token: number;
    needed: boolean;
}

/** 场景 JSON 走和图片同一条白名单。下完后解析成单独一份场景。 */
export class JsonLibrary {
    private readonly jobs: JsonJob[] = [];
    revision = 0;

    watch(items: { url: string; label: string }[]): void {
        const live = new Set<JsonJob>();
        for (const item of items) {
            const job = this.ensure(item.url, item.label);
            job.label = item.label;
            job.url = item.url;
            job.needed = true;
            live.add(job);
            if (job.state === "idle" || job.state === "blocked") this.start(job);
        }
        for (const job of this.jobs) job.needed = live.has(job);
    }

    current(url: string): SceneData | null {
        const job = this.find(url);
        return job?.state === "ready" && job.scene ? job.scene : null;
    }

    textOf(url: string): string | null {
        const job = this.find(url);
        return job?.state === "ready" ? job.text : null;
    }

    sameAs(url: string, scene: SceneData): boolean {
        const remote = this.current(url);
        return remote !== null && sceneKey(remote) === sceneKey(scene);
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
            label: t("label.sceneJson", { name: job.label }),
            state: job.state as ImageAssetState,
        }));
    }

    pending(): boolean {
        return this.jobs.some((job) => job.needed && job.state !== "ready");
    }

    private ensure(url: string, label: string): JsonJob {
        const found = this.find(url);
        if (found) return found;
        const job: JsonJob = {
            url,
            label,
            state: "idle",
            text: null,
            scene: null,
            token: 0,
            needed: false,
        };
        this.jobs.push(job);
        return job;
    }

    private find(url: string): JsonJob | undefined {
        return this.jobs.find((job) => sameAsset(job.url, url));
    }

    private start(job: JsonJob): void {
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
            const text = await response.text();
            if (token !== job.token) return;
            if (text.length > MAX_SCENE_JSON) throw new Error("too large");
            const scene = sceneFromText(text);
            if (!scene) throw new Error("bad scene");
            job.text = text;
            job.scene = scene;
            job.state = "ready";
            this.revision += 1;
        }).catch(() => {
            if (token !== job.token) return;
            job.state = "failed";
            this.revision += 1;
        });
    }
}
