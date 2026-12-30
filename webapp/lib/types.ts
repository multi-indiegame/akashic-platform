import type { NicoliveSupportedModes } from "@akashic/game-configuration";
import type { GameJsonEnvironmentError } from "./share/game-json";
import type {
    NotificationType,
    ReportReason,
    ReportTargetType,
    ScoreTitleRank,
} from "@multi-indiegame/persist-schema";

const authTypes = ["guest", "oauth"] as const;
type AuthType = (typeof authTypes)[number];

export interface User {
    id: string;
    name: string;
    image?: string;
    authType: AuthType;
}

export interface Guest extends User {
    authType: "guest";
}

export interface OAuthUser extends User {
    authType: "oauth";
}

export const GUEST_IDKEY = "guest_id";
export const GUEST_NAME = "ゲスト";
// 端末永続の識別子にする。セッション Cookie だと閉じるたびに guest_id が変わり、
// 端末内ミュートの匿名キーが全て変わってしまう
export const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const GAMELIST_LIMITS = 10;

export interface GameInfo {
    id: number;
    title: string;
    iconURL: string;
    description: string;
    credit: string;
    streaming: boolean;
    playCount: number;
    license?: string;
    publisher: {
        id: string;
        name: string;
        image?: string;
    };
    contentId: number;
    isFavorited: boolean;
    /** 称号の画像に添えるクレジット。ゲームのクレジットと一緒に出す */
    titleCredits?: { name: string; credit: string }[];
    /** コンテンツが scoreboard を宣言しているか。統計の入口を出すかを決める。 */
    hasScoreboard: boolean;
    /** 常時起動型のゲームか。部屋は作れず、ゲームごとに 1 つの部屋に参加する */
    persistent: boolean;
    /** 常時起動型のゲームの、動いているか止めてある部屋 */
    persistentPlay?: PersistentPlayInfo;
    /** 外部プラットフォームでの起動を許可しているか。ゲーム詳細でのみ設定される */
    externalLaunch?: boolean;
    /**
     * 最新バージョンが使う拡張プラグイン。ゲーム詳細でのみ設定される。
     * game.json を読めず分からない場合は未設定 (使っていない場合の空配列と区別する)
     */
    externals?: ContentExternalInfo[];
    createdAt: Date;
    updatedAt: Date;
}

/** スナップショット成績の値。ゲームが申告した値をそのまま持つ */
export type SnapshotScoreValue = number | string | boolean;

export interface SnapshotScoreEntry {
    key: string;
    value: SnapshotScoreValue;
}

export interface SnapshotScorePlayer {
    /** ミュート・通報で相手を指すトークン。統計の ScoreEntry.subject と同じ形 */
    subject: string;
    name: string;
    userId?: string;
    iconURL?: string;
    values: SnapshotScoreEntry[];
}

/**
 * 常時起動型のゲームが申告した最新の成績。掲載に同意したプレイヤーの分だけ持つ
 */
export interface SnapshotScore {
    playId: number;
    status: "ACTIVE" | "PAUSED";
    updatedAt: Date;
    play: SnapshotScoreEntry[];
    players: SnapshotScorePlayer[];
}

const snapshotScoreErrReasons = ["InvalidParams", "NotFound"] as const;
export type SnapshotScoreErrorType = (typeof snapshotScoreErrReasons)[number];
export type SnapshotScoreResponse =
    | { ok: true; data: { score?: SnapshotScore } }
    | { ok: false; reason: SnapshotScoreErrorType };

export interface PersistentPlayInfo {
    id: number;
    status: "ACTIVE" | "PAUSED";
}

export interface ContentExternalInfo {
    name: string;
    /** 未対応の実行基盤ではゲームが動かないか */
    required: boolean;
}

export const PLAYLIST_LIMITS = 12;

export interface PlayInfo {
    id: number;
    playName: string;
    isLimited: boolean;
    requireSignIn: boolean;
    chatEnabled: boolean;
    game: { title: string; iconURL: string };
    gameMaster: {
        userId?: string;
        name: string;
        iconURL?: string;
        /** 未サインイン利用者が端末内ミュートで部屋を隠すのに使う */
        anonKey?: string;
    };
    participants: number;
    /** 常時起動型のゲームの部屋か */
    persistent: boolean;
    createdAt: Date;
}

export type AnonymousPlayInfo = Omit<PlayInfo, "playName" | "gameMaster"> & {
    /** 未サインイン利用者が端末内ミュートで部屋を隠すのに使う（身元は含まない） */
    ownerAnonKey?: string;
};

export const FEEDBACK_LIMITS = 10;

interface FeedbackAuthor {
    id?: string;
    name: string;
    iconURL?: string;
}

interface FeedbackReply {
    id: number;
    author: FeedbackAuthor;
    body: string;
    createdAt: Date;
}

export interface FeedbackPost {
    id: number;
    author: FeedbackAuthor;
    body: string;
    createdAt: Date;
    reply?: FeedbackReply;
}

export interface FeedbackGameSummary {
    id: number;
    title: string;
    iconURL: string;
}

export interface UserFeedbackItem {
    id: number;
    author: FeedbackAuthor;
    body: string;
    createdAt: Date;
    reply?: FeedbackReply;
    game: FeedbackGameSummary;
}

export const CONTENT_LOGLIST_LIMITS = 20;

export interface ContentLogInfo {
    playId: number;
    contentId: number;
    name: string;
    gameMaster: {
        userId?: string;
        name: string;
        iconURL?: string;
    };
    createdAt: Date;
    endedAt: Date | null;
    logUploadedAt: Date | null;
    logDeletedAt: Date | null;
    crashed: boolean;
    errorLogged: boolean;
    clientLogCount: number;
    status: "ACTIVE" | "PAUSED" | "CLOSED";
    /** 常時起動型の部屋のログの区切り。新しい順 */
    segments?: ContentLogSegmentInfo[];
}

export interface ContentLogSegmentInfo {
    id: number;
    startedAt: Date;
    /** 書いている途中の区切りでは null */
    endedAt: Date | null;
    uploadedAt: Date | null;
    deletedAt: Date | null;
    crashed: boolean;
    errorLogged: boolean;
}

export interface ContentLogEntry {
    timestamp: string;
    level: "info" | "warn" | "error";
    playId: number;
    contentId: number;
    message: string;
}

export interface ClientCapturedLog {
    timestamp: number;
    level: "log" | "warn" | "error";
    message: string;
}

export type ClientLogEntry =
    | {
          type?: "log";
          timestamp: string;
          level: "log" | "warn" | "error";
          message: string;
      }
    | {
          type: "truncation_marker";
          timestamp: string;
      };

export interface ClientLogSubmission {
    id: number;
    clientId: string;
    userId: string | null;
    reporter: { name: string | null; image: string | null } | null;
    submittedAt: Date;
    entries: ClientLogEntry[];
    comments: string[];
}

const clientLogSubmitErrReasons = [
    "InvalidParams",
    "NotFound",
    "Unauthorized",
    "RateLimited",
    "InternalError",
] as const;
export type ClientLogSubmitErrorType =
    (typeof clientLogSubmitErrReasons)[number];
export type ClientLogSubmitResponse =
    | { ok: true }
    | {
          ok: false;
          reason: "RateLimited";
          retryAfterSeconds: number;
      }
    | {
          ok: false;
          reason: Exclude<ClientLogSubmitErrorType, "RateLimited">;
      };

const clientLogsGetErrReasons = [
    "InvalidParams",
    "Forbidden",
    "NotFound",
    "Deleted",
    "InternalError",
] as const;
export type ClientLogsGetErrorType = (typeof clientLogsGetErrReasons)[number];
export type ClientLogsGetResponse =
    | { ok: true; data: ClientLogSubmission[] }
    | { ok: false; reason: ClientLogsGetErrorType };

export const BOARD_MESSAGE_BODY_MAX = 200;
export const BOARD_MESSAGE_NAME_MAX = 20;

export const MUTE_LIMIT_DEFAULT = 200;
export const MUTE_LABEL_BODY_MAX = 40;
export const BAN_LIMIT_DEFAULT = 200;
/** ゲーム内BANの連打上限。コンテンツから自動で叩けるため部屋単位で押さえる */
export const BAN_IN_GAME_RATE_WINDOW_SECONDS_DEFAULT = 10;
export const BAN_IN_GAME_RATE_MAX_DEFAULT = 3;
/**
 * 部屋主の確認を待たせておけるゲーム内BAN要求の件数。
 * サーバーの連打窓は確認後にしか効かないため、確認待ちはクライアントで押さえる
 */
export const BAN_IN_GAME_CONFIRM_PENDING_MAX = 3;
/**
 * インスタンスストレージへの保存の連打上限。コンテンツから自動で叩けるため
 * 視聴者単位で押さえる
 */
export const INSTANCE_STORAGE_SAVE_RATE_WINDOW_SECONDS_DEFAULT = 60;
export const INSTANCE_STORAGE_SAVE_RATE_MAX_DEFAULT = 60;

export const REPORT_DETAIL_MAX = 1000;
export const CONTACT_BODY_MAX = 2000;
export const CONTACT_NAME_MAX = 40;

// 通報理由の表示ラベル。選択肢の順序もこの定義順に従う
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
    HARASSMENT: "嫌がらせ・誹謗中傷",
    INAPPROPRIATE: "不適切な内容・不快にさせる表現",
    PRIVACY: "個人情報・プライバシー侵害",
    SPAM: "スパム・宣伝",
    OTHER: "その他",
};

export const REPORT_REASONS = Object.keys(
    REPORT_REASON_LABELS,
) as ReportReason[];

export type ReportSource = "board" | "chat";

// 投稿以外の通報対象の指定に使う
export type ReportTargetInput =
    | { kind: "message"; source: ReportSource; messageId: number }
    | { kind: "play"; playId: number }
    | { kind: "user"; userId: string }
    | {
          kind: "scoreSubject";
          gameId: number;
          subject: string;
          source?: ScoreSubjectSource;
      };

export type ReportFormState = {
    ok: boolean;
    message?: string;
    submitted: boolean;
    submittedAt?: number;
};

export type ContactFormState = {
    ok: boolean;
    message?: string;
    submitted: boolean;
    submittedAt?: number;
};

export type { ReportReason, ReportTargetType };

export interface LocalMuteEntry {
    anonKey: string;
    label: string;
    createdAt: number;
}

export interface MuteInfo {
    id: number;
    label: string;
    createdAt: Date;
}

const mutesGetErrReasons = ["Unauthorized", "InternalError"] as const;
export type MutesGetErrorType = (typeof mutesGetErrReasons)[number];
export type MutesGetResponse =
    | { ok: true; data: MuteInfo[]; limit: number }
    | { ok: false; reason: MutesGetErrorType };

export interface BanInfo {
    id: number;
    label: string;
    /** サインイン部屋主の全部屋 BAN なら true、ゲスト部屋主の部屋単位 BAN なら false */
    allRooms: boolean;
    createdAt: Date;
}

const bansGetErrReasons = ["Unauthorized", "InternalError"] as const;
export type BansGetErrorType = (typeof bansGetErrReasons)[number];
export type BansGetResponse =
    | { ok: true; data: BanInfo[]; limit: number }
    | { ok: false; reason: BansGetErrorType };

export interface MessageAuthorInfo {
    id?: string;
    name: string;
    iconURL?: string;
    /**
     * 投稿者を指すための匿名キー。閲覧者ごとに異なる値になるため、
     * 利用者同士で突き合わせても同一人物を特定できない。
     * 未サインイン利用者が端末内ミュートの対象を記録するのに使う。
     */
    anonKey?: string;
    /** 閲覧者自身の投稿。自分をミュート・BANできないよう UI で判定に使う */
    isSelf?: boolean;
}

export interface BoardMessageInfo {
    id: number;
    author: MessageAuthorInfo;
    body: string;
    createdAt: Date;
    /** サーバー側 (サインイン利用者) のミュート判定結果 */
    muted?: boolean;
}

const boardMessagesGetErrReasons = ["InternalError"] as const;
export type BoardMessagesGetErrorType =
    (typeof boardMessagesGetErrReasons)[number];
export type BoardMessagesGetResponse =
    | { ok: true; data: BoardMessageInfo[] }
    | { ok: false; reason: BoardMessagesGetErrorType };

export const PLAY_CHAT_BODY_MAX = 100;
export const PLAY_CHAT_NAME_MAX = 16;

export interface PlayChatMessageInfo {
    id: number;
    author: MessageAuthorInfo;
    /** このゲームで投稿者が獲得した称号。最大 4 件 */
    titles?: TitleBadge[];
    body: string;
    /** チーム宛ての場合のみ設定される。投稿時のチーム名 */
    teamName?: string;
    createdAt: Date;
    /** サーバー側 (サインイン利用者) のミュート判定結果 */
    muted?: boolean;
}

const playChatGetErrReasons = [
    "InvalidParams",
    "NotFound",
    "Forbidden",
    "Disabled",
    "InternalError",
] as const;
export type PlayChatGetErrorType = (typeof playChatGetErrReasons)[number];
export type PlayChatGetResponse =
    | { ok: true; data: PlayChatMessageInfo[] }
    | { ok: false; reason: PlayChatGetErrorType };

export interface PlayTeamMemberInfo {
    /** ユーザー名で参加しているサインイン利用者の場合のみ設定される */
    userId?: string;
    name: string;
    iconURL?: string;
    isSelf: boolean;
}

export interface PlayTeamInfo {
    teamId: string;
    name: string;
    /** 参加した順 */
    members: PlayTeamMemberInfo[];
}

const playTeamsErrReasons = [
    "InvalidParams",
    "NotFound",
    "Forbidden",
    "InternalError",
] as const;
export type PlayTeamsErrorType = (typeof playTeamsErrReasons)[number];
/** data は閲覧者が参加しているチームだけを含む */
export type PlayTeamsResponse =
    | { ok: true; data: PlayTeamInfo[] }
    | { ok: false; reason: PlayTeamsErrorType };

export const NOTIFICATION_LIMITS = 10;

export interface NotificationInfo {
    id: number;
    unread: boolean;
    type: NotificationType;
    iconURL?: string;
    body: string;
    link?: string;
    createdAt: Date;
}

export interface UserProfile {
    id: string;
    name: string;
    /** 代表の称号。集めた中から数件だけ */
    titles?: TitleBadge[];
    handle?: string;
    image?: string;
    /**
     * 自分自身の場合のみ値が格納。サインイン中のプロパイダ
     */
    provider?: string;
    /** 統計の共有ページを公開しているか */
    scoreboardPublic?: boolean;
    /** 自分自身の場合のみ値が格納。統計へ掲載しないと決めているか */
    scoreboardOptOut?: boolean;
    /** 自分自身の場合のみ値が格納。チャットなどで称号を表示しないか (自分の称号も含む) */
    hideTitles?: boolean;
}

export type UserNameFormState = {
    ok: boolean;
    submitted: boolean;
    name?: string;
    message?: string;
    submittedAt?: number;
};

export type UserHandleFormState = {
    ok: boolean;
    submitted: boolean;
    handle?: string;
    message?: string;
    submittedAt?: number;
};

// next.config.ts の serverActions.bodySizeLimit / proxyClientMaxBodySize は
// ゲームとアイコンを同一リクエストで送るため、両者の合計より多めにすること
export const GAME_FILE_MAX_MB = 30;
export const GAME_FILE_MAX_BYTES = GAME_FILE_MAX_MB * 1024 * 1024;
export const ICON_FILE_MAX_MB = 1;
export const ICON_FILE_MAX_BYTES = ICON_FILE_MAX_MB * 1024 * 1024;

export const supportedExternalPlugins = [
    "send",
    "coe",
    "coeLimited",
    "instanceStorageLimited",
    "persistent",
    "playerBan",
    "scoreboard",
    "team",
];
export const supportedAkashicVersions = ["3"];
export const supportedAkashicModes: NicoliveSupportedModes[] = [
    "multi",
    "multi_admission",
];
/**
 * 常時起動型のゲームを宣言するモード。
 *
 * WHY: 本サイトの固定部屋でしか意図どおりに動かないため、ほかのモードとは
 * 併記させない。ほかの実行基盤は未対応のモードとして起動を断る
 */
export const persistentAkashicMode = "multi_persistent";

const contentErrReasons = [
    "InvalidParams",
    "NoGameJson",
    "InvalidGameJson",
    "MissingVersion",
    "UnsupportedVersion",
    "MissingMode",
    "UnsupportedMode",
    "ExternalLimitExceeded",
    "PersistentModeChanged",
    "GameFileTooLarge",
    "IconFileTooLarge",
    "Unauthorized",
    "Drain",
    "InternalError",
] as const;
export type ContentErrorType = (typeof contentErrReasons)[number];
export type ContentErrorResponse =
    | {
          ok: false;
          reason: Exclude<
              ContentErrorType,
              GameJsonEnvironmentError["reason"] | "PersistentModeChanged"
          >;
      }
    | {
          ok: false;
          reason: "PersistentModeChanged";
          /** 投稿済みのゲームが常時起動型か */
          persistent: boolean;
      }
    | ({ ok: false } & GameJsonEnvironmentError);
export type ContentResponse =
    | {
          ok: true;
          contentId: number;
          /** 常時起動型のゲームを、投稿・更新に続けて動かしたか */
          persistentPlay?: "started" | "failed";
      }
    | ContentErrorResponse;

/** 常時起動型のゲームを投稿したあと、続けて動かすときの部屋の設定 */
export interface PersistentStartSetting {
    playName: string;
    requireSignIn: boolean;
    chatEnabled: boolean;
}

const deleteGameErrReasons = [
    "InvalidParams",
    "Unauthorized",
    "NotFound",
    "Drain",
    "InternalError",
] as const;
export type DeleteGameErrorType = (typeof deleteGameErrReasons)[number];
export type DeleteGameResponse =
    { ok: true } | { ok: false; reason: DeleteGameErrorType };

const gameErrReasons = ["InvalidParams", "NotFound", "InternalError"] as const;
export type GameErrorType = (typeof gameErrReasons)[number];
export const titleRanks = [
    "NONE",
    "BRONZE",
    "SILVER",
    "GOLD",
] satisfies ScoreTitleRank[];

export interface TitleBadge {
    defId: number;
    gameId: number;
    gameTitle: string;
    categoryKey: string;
    name: string;
    rank: ScoreTitleRank;
    imageURL?: string;
    awardedAt: Date;
}

export interface MyScoreRecord {
    key: string;
    heading: string;
    unit?: string;
    value: number;
    /** その並びの中で自分が何位か。分からないときは省く */
    rank?: number;
    /** 母数。順位だけでは伝わらないので添える。人数で数えられない並びでは省く */
    total?: number;
    at?: Date;
}

export interface MyGameStats {
    gameId: number;
    title: string;
    iconURL?: string;
    publisher: { id: string; name: string; image?: string };
    playCount: number;
    roomCount: number;
    lastPlayedAt: Date;
    records: MyScoreRecord[];
}

export interface MyScoreboard {
    games: MyGameStats[];
    titles: TitleBadge[];
}

/** 統計の期間。歴代か、直近 30 日か */
export type StatsPeriod = "all" | "recent" | "month" | "cycle";

/** @multi-indiegame/akashic-scoreboard の RECORD_KEY_PATTERN */
const RECORD_KEY_PATTERN = /^[a-zA-Z0-9_:-]{1,32}$/;

/** @multi-indiegame/akashic-scoreboard の RESERVED_RECORD_KEYS */
const RESERVED_RECORD_KEYS = ["__proto__"];

/** @multi-indiegame/akashic-scoreboard の isValidRecordKey */
export function isValidRecordKey(key: string): boolean {
    return !RESERVED_RECORD_KEYS.includes(key) && RECORD_KEY_PATTERN.test(key);
}

export interface ScoreEntry {
    rank: number;
    name: string;
    /**
     * 主体を指す不透明なトークン。同じ主体なら常に同じ値になる。
     * ミュート・通報の対象指定に使う
     */
    subject?: string;
    userId?: string;
    iconURL?: string;
    value: number;
    at?: Date;
}

/**
 * ミュート・通報の相手をどの一覧から指したか。stats は統計のランキング、
 * snapshot は常時起動型ゲームのいまの記録
 */
export type ScoreSubjectSource = "stats" | "snapshot";

/** 統計の主体のモデレーション状態を 1 回に問い合わせられる数 */
export const STATS_MODERATION_TOKEN_MAX = 200;

/** 統計の主体に対する、閲覧者から見たモデレーション状態 */
export interface StatsSubjectModeration {
    /** 未サインイン利用者の端末内ミュートで相手を指す匿名キー。特定できない相手は持たない */
    anonKey?: string;
    /** サーバー側 (サインイン利用者) のミュート判定結果 */
    muted: boolean;
    /** 閲覧者自身。自分をミュート・通報できないよう UI で判定に使う */
    isSelf: boolean;
}

export interface ScoreSection {
    key: string;
    /** このランキングだけ棒グラフを出さないか */
    chartHidden?: boolean;
    /** 投稿者が付けた見出し。未設定ならキー名 */
    heading: string;
    unit?: string;
    kind: "ranking" | "rate";
    entries: ScoreEntry[];
    summary?: {
        /** 記録した主体の数。「何人の中での順位か」を伝える */
        subjects: number;
        /** 数値の記録だけの平均。回数や真偽値では出さない */
        average?: number;
    };
    rate?: {
        achieved: number;
        total: number;
    };
}

/** プレイ自体の記録。順位が付くものではないので 1 キー 1 行で見せる */
export interface ScoreTotal {
    key: string;
    heading: string;
    unit?: string;
    /** 割合で出すときは持たない */
    value?: number;
    at?: Date;
    rate?: {
        achieved: number;
        total: number;
    };
}

/** 常時起動型のゲームで終えたサイクル */
export interface StatsCycle {
    /** ゲームの中での通し番号。1 から */
    number: number;
    startedAt: Date;
    endedAt: Date;
}

export interface GameStats {
    gameId: number;
    period: StatsPeriod;
    /** period が "month" のときの対象月（`YYYY-MM`） */
    month?: string;
    /** 凍結したときのフォーマットの版 */
    formatVersion?: number;
    /** 選べる月の一覧（新しい順）。凍結済みの月だけが並ぶ */
    months: string[];
    /** period が "cycle" のときの対象のサイクルの通し番号 */
    cycle?: number;
    /** 選べるサイクルの一覧（新しい順）。常時起動型のゲームで、終えたサイクルがあるときだけ並ぶ */
    cycles: StatsCycle[];
    /** 「遊んだ回数」で棒グラフを止めているか */
    playRankingChartHidden: boolean;
    playRanking: ScoreEntry[];
    sections: ScoreSection[];
    /** 投稿者が載せると決めた、プレイ自体の記録 */
    playRecords: ScoreTotal[];
}

const gameStatsErrReasons = [
    "InvalidParams",
    "NotFound",
    "InternalError",
] as const;
export type GameStatsErrorType = (typeof gameStatsErrReasons)[number];
export type GameStatsResponse =
    { ok: true; data: GameStats } | { ok: false; reason: GameStatsErrorType };

export type GameResponse =
    { ok: true; data: GameInfo } | { ok: false; reason: GameErrorType };

export const persistentPauseReasons = [
    "OWNER",
    "MAINTENANCE",
    "GAME_ERROR",
    "STALLED",
    "STORAGE_DOWN",
    "RUNNER_DOWN",
    "RESUME_FAILED",
] as const;
export type PersistentPauseReason = (typeof persistentPauseReasons)[number];

/**
 * 常時起動型のゲームの、動いているか止めてある部屋。投稿者が管理に使う
 */
export interface PersistentPlayDetail {
    id: number;
    status: "ACTIVE" | "PAUSED";
    pauseReason?: PersistentPauseReason;
    pausedAt?: Date;
    createdAt: Date;
    playName: string;
    requireSignIn: boolean;
    chatEnabled: boolean;
    /** 最新ではないバージョンで動いているか */
    outdated: boolean;
}

const persistentPlayStatusErrReasons = [
    "InvalidParams",
    "NotFound",
    "Forbidden",
] as const;
export type PersistentPlayStatusErrorType =
    (typeof persistentPlayStatusErrReasons)[number];
export type PersistentPlayStatusResponse =
    | { ok: true; data: { play?: PersistentPlayDetail } }
    | { ok: false; reason: PersistentPlayStatusErrorType };

const favoriteErrReasons = ["Unauthorized", "InternalError"] as const;
export type FavoriteErrorType = (typeof favoriteErrReasons)[number];
export type FavoriteListResponse =
    { ok: true; data: GameInfo[] } | { ok: false; reason: FavoriteErrorType };

const playErrReasons = [
    "InvalidParams",
    "NotFound",
    "JoinWordRequired",
    "InvalidJoinWord",
    "SignInRequired",
    "Banned",
    "InternalError",
] as const;
export type PlayErrorType = (typeof playErrReasons)[number];

type PlayViewInfo =
    | ({ isActive: true } & ActivePlayViewInfo)
    | ({ isActive: false } & ClosedPlayViewInfo);

interface BasePlayViewInfo {
    playName: string;
    isLimited: boolean;
    requireSignIn: boolean;
    chatEnabled: boolean;
    /** 閲覧者がこの部屋の部屋主か。サーバーが認証種別込みで判定して返す */
    isGameMaster: boolean;
    game: GameInfo;
    gameMaster: {
        // ゲスト部屋主の gameMasterId は httpOnly な guest_id そのもので、
        // 応答に載せると参加者に詐称されるため id は返さない（部屋主判定は
        // 上の isGameMaster を使う）。userId は OAuth 利用者の公開 id のみ
        userId?: string;
        name: string;
        iconURL?: string;
        handle?: string;
        /** この部屋のゲームで獲得した称号。最大 4 件 */
        titles?: TitleBadge[];
    };
    createdAt: Date;
}

export interface ActivePlayViewInfo extends BasePlayViewInfo {
    playToken: string;
    /** ゲームに申告する playerId。guest_id を秘匿するため非可逆な派生値 */
    playerId: string;
    joinWord?: string;
    inviteHash?: string;
    width: number;
    height: number;
    external: string[];
    /** 常時起動型の部屋には時間の制限がないので設定されない */
    remainingMs?: number;
    expiresAt?: number;
}

export interface ClosedPlayViewInfo extends BasePlayViewInfo {
    endedAt?: Date;
    /** 常時起動型の部屋で、止めてあるか終わったか */
    persistentStatus?: "PAUSED" | "CLOSED";
    /** 常時起動型のゲームで、いま参加できる部屋。この部屋とは別のときだけ設定される */
    currentPlayId?: number;
}

export type PlayResponse =
    { ok: true; data: PlayViewInfo } | { ok: false; reason: PlayErrorType };

const playParticipantsErrReasons = ["InvalidParams", "InternalError"] as const;
export type PlayParticipantsErrorType =
    (typeof playParticipantsErrReasons)[number];
export type PlayParticipantsResponse =
    | { ok: true; participants: number }
    | { ok: false; reason: PlayParticipantsErrorType };

export type LiveInfo = {
    owner: {
        userId: string;
        name: string;
        iconURL?: string;
    };
} & (
    | {
          requiresJoinWord: true;
          reason:
              | "JoinWordRequired"
              | "InvalidJoinWord"
              | "SignInRequired"
              | "Banned";
      }
    | {
          requiresJoinWord: false;
          info?: ActivePlayViewInfo & { id: number };
      }
);

const liveErrReasons = ["NotFound", "InternalError"] as const;
export type LiveErrorType = (typeof liveErrReasons)[number];
export type LiveResponse =
    { ok: true; data: LiveInfo } | { ok: false; reason: LiveErrorType };

const feedbackErrReasons = [
    "InvalidParams",
    "NotFound",
    "InternalError",
] as const;
export type FeedbackErrorType = (typeof feedbackErrReasons)[number];
export type FeedbackResponse =
    | { ok: true; data: FeedbackPost[] }
    | { ok: false; reason: FeedbackErrorType };

const userProfileErrReasons = ["InvalidParams", "NotFound"] as const;
export type UserProfileErrorType = (typeof userProfileErrReasons)[number];
export type UserProfileResponse =
    | { ok: true; data: UserProfile }
    | { ok: false; reason: UserProfileErrorType };

const userFeedbackErrReasons = [
    "InvalidParams",
    "NotFound",
    "InternalError",
] as const;
export type UserFeedbackErrorType = (typeof userFeedbackErrReasons)[number];
export type UserFeedbackResponse =
    | { ok: true; data: UserFeedbackItem[] }
    | { ok: false; reason: UserFeedbackErrorType };

const userHandleErrReasons = [
    "Unauthorized",
    "EmptyHandle",
    "InvalidFormatHandle",
    "ForbiddenHandle",
    "HandleAlreadyExists",
    "InternalError",
] as const;
export type UserHandleErrorType = (typeof userHandleErrReasons)[number];
export type UserHandleResponse =
    { ok: true; handle: string } | { ok: false; reason: UserHandleErrorType };

const contentLogListErrReasons = [
    "InvalidParams",
    "Forbidden",
    "NotFound",
    "InternalError",
] as const;
export type ContentLogListErrorType = (typeof contentLogListErrReasons)[number];
export type ContentLogListResponse =
    | { ok: true; data: ContentLogInfo[] }
    | { ok: false; reason: ContentLogListErrorType };

const contentLogErrReasons = [
    "InvalidParams",
    "Forbidden",
    "NotFound",
    "Deleted",
    "InternalError",
] as const;
export type ContentLogErrorType = (typeof contentLogErrReasons)[number];
export type ContentLogResponse =
    string | { ok: false; reason: ContentLogErrorType };

const notificationErrReasons = ["NotAuthorized", "InternalError"] as const;
export type NotificationErrorType = (typeof notificationErrReasons)[number];
export type NotificationResponse =
    | { ok: true; data: NotificationInfo[] }
    | { ok: false; reason: NotificationErrorType };

export const messageKey = "message";
export const messages = {
    content: {
        registerSuccessful: "registerContentSuccessful",
        registerStarted: "registerContentStarted",
        registerStartFailed: "registerContentStartFailed",
        editSuccessful: "editContentSuccessful",
        editRestarted: "editContentRestarted",
        editRestartFailed: "editContentRestartFailed",
        deleteSuccessful: "deleteContentSuccessful",
    },
    play: {
        registerSuccessful: "registerPlaySuccessful",
        endSuccessful: "endPlaySuccessful",
    },
} as const;
