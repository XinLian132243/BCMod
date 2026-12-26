import { t } from "../locale";
import { askConfirm } from "./confirmDialog";

/** 点信任前先警告。确认后才把这个一级域名写进白名单。 */
export function askTrust(domain: string, onConfirm: () => void): void {
    void askConfirm({
        title: t("dock.trustTitle"),
        body: t("dock.trustBody", { domain }),
        okText: t("dock.trust"),
    }).then((ok) => {
        if (ok) onConfirm();
    });
}
