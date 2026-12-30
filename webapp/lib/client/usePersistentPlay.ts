import useSWR from "swr";
import { PersistentPlayStatusResponse } from "../types";

const fetcher = async (url: string) => {
    const res = (await (
        await fetch(url)
    ).json()) as PersistentPlayStatusResponse;
    if (!res.ok) {
        switch (res.reason) {
            case "Forbidden":
                throw new Error("このゲームを管理する権限がありません。");
            case "NotFound":
                throw new Error("ゲームが見つかりませんでした。");
            case "InvalidParams":
            default:
                throw new Error(
                    "予期しないエラーが発生しました。時間をおいてリトライしてください。",
                );
        }
    }
    return res.data;
};

export function persistentPlayKey(gameId: number) {
    return `/api/game/${gameId}/persistent`;
}

export function usePersistentPlay(gameId: number, enabled: boolean) {
    const { isLoading, data, error, mutate } = useSWR(
        enabled ? persistentPlayKey(gameId) : null,
        fetcher,
        // 投稿者が操作しなくても、エラーやメンテナンスで止まることがある
        { refreshInterval: 30000 },
    );
    return {
        isLoading,
        play: data?.play,
        error: error ? (error as Error).message : undefined,
        mutate,
    };
}
