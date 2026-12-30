const persistentErrorReasons = [
    "NotFound",
    "NotPersistent",
    "PersistentGame",
    "AlreadyExists",
    "NotActive",
    "NotPaused",
    "Busy",
    "NoSavedState",
] as const;
export type PersistentErrorReason = (typeof persistentErrorReasons)[number];

export class PersistentPlayError extends Error {
    reason: PersistentErrorReason;

    constructor(reason: PersistentErrorReason, message: string) {
        super(message);
        this.name = "PersistentPlayError";
        this.reason = reason;
    }
}
