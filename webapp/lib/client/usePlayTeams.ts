import useSWR from "swr";
import { PlayTeamsResponse } from "../types";

const POLL_INTERVAL_MS = 3000;

const fetcher = async (url: string) => {
    const res = (await (await fetch(url)).json()) as PlayTeamsResponse;
    if (!res.ok) {
        switch (res.reason) {
            case "NotFound":
                throw new Error("この部屋は終了しています。");
            case "Forbidden":
                throw new Error(
                    "チームの閲覧権限がありません。画面を更新してください。",
                );
            default:
                throw new Error("チームの取得に失敗しました。");
        }
    }
    return res.data;
};

/** 自分が参加しているチーム */
export function usePlayTeams(playId: string, enabled: boolean = true) {
    const { data, error } = useSWR(
        enabled ? `/api/play/${playId}/teams/` : null,
        fetcher,
        { refreshInterval: POLL_INTERVAL_MS },
    );
    return {
        teams: data,
        error: error && !data ? (error as Error).message : undefined,
    };
}
