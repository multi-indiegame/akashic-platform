import type { InstanceStorageBackend } from "@multi-indiegame/akashic-instance-storage-plugin";
import {
    loadInstanceStorageAction,
    saveInstanceStorageAction,
} from "../server/instance-storage-action";

export function createInstanceStorageBackend(
    contentId: number,
): InstanceStorageBackend {
    return {
        load: async () => {
            const res = await loadInstanceStorageAction(contentId);
            if (!res.ok) {
                throw new Error(
                    `failed to load instance storage: ${res.reason}`,
                );
            }
            return res.document;
        },
        save: async (document) => {
            const res = await saveInstanceStorageAction(contentId, document);
            if (!res.ok) {
                throw new Error(
                    `failed to save instance storage: ${res.reason}`,
                );
            }
        },
    };
}
