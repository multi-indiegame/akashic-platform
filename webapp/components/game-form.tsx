"use client";

import { ChangeEvent, useRef, useTransition, useState } from "react";
import { redirect } from "next/navigation";
import JSZip from "jszip";
import {
    Alert,
    Avatar,
    Box,
    Button,
    Card,
    CardContent,
    Checkbox,
    Container,
    FormControlLabel,
    Link,
    List,
    ListItem,
    Stack,
    Switch,
    TextField,
    Typography,
    useTheme,
} from "@mui/material";
import {
    AddCircle,
    EditNote,
    FileUpload,
    Image as ImageIcon,
    OpenInNew,
    Publish,
} from "@mui/icons-material";
import { styled } from "@mui/material/styles";
import {
    ContentErrorResponse,
    ContentExternalInfo,
    ContentResponse,
    GAME_FILE_MAX_BYTES,
    GAME_FILE_MAX_MB,
    ICON_FILE_MAX_BYTES,
    ICON_FILE_MAX_MB,
    messageKey,
    messages,
    persistentAkashicMode,
    PersistentStartSetting,
    supportedExternalPlugins,
} from "@/lib/types";
import {
    checkGameJsonEnvironment,
    describeGameJsonEnvironmentError,
    describeGameJsonEnvironmentWarning,
    isPersistentGameJson,
} from "@/lib/share/game-json";
import {
    ALWAYS_OPTIONAL_EXTERNALS,
    exceedsContentExternalLimits,
    listContentExternals,
    MAX_CONTENT_EXTERNALS,
    MAX_EXTERNAL_NAME_LENGTH,
} from "@/lib/share/content-external";
import { externalPluginInfos } from "@/lib/share/external-plugin-info";
import { registerContent } from "@/lib/server/content-register";
import { editContent } from "@/lib/server/content-edit";
import { useAuth } from "@/lib/client/useAuth";
import { SignInAlert } from "./sign-in-alert";
import { GameTermsAndConditions } from "./game-tac";
import { GameDeleteDialog } from "./game-delete-dialog";
import { PersistentRoomSettingFields } from "./persistent-play-panel";

const VisuallyHiddenInput = styled("input")();

type GameFormProps = Partial<{
    gameId: number;
    contentId: number;
    title: string;
    iconUrl: string;
    description: string;
    credit: string;
    streaming: boolean;
    externalLaunch: boolean;
    externals: ContentExternalInfo[];
    /** 投稿済みのゲームが常時起動型か */
    persistent: boolean;
}>;

function ExternalName({ name }: { name: string }) {
    return (
        <Typography component="span" sx={{ fontFamily: "monospace" }}>
            {name}
        </Typography>
    );
}

function ExternalGuide({ name }: { name: string }) {
    const theme = useTheme();
    const info = externalPluginInfos[name];
    if (!info?.description) {
        return null;
    }
    return (
        <Typography variant="caption" color="textSecondary" component="p">
            {info.description}
            {info.url && (
                <>
                    <Button
                        component={Link}
                        endIcon={<OpenInNew fontSize="small" />}
                        href={info.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        size="small"
                        sx={{
                            color: theme.palette.primary.light,
                        }}
                    >
                        詳細
                    </Button>
                </>
            )}
        </Typography>
    );
}

function ExternalPluginFields({
    externals,
    requiredExternals,
    onToggle,
}: {
    externals: string[];
    requiredExternals: string[];
    onToggle: (name: string, required: boolean) => void;
}) {
    const askedExternals = externals.filter(
        (name) => !ALWAYS_OPTIONAL_EXTERNALS.includes(name),
    );
    const fixedExternals = externals.filter((name) =>
        ALWAYS_OPTIONAL_EXTERNALS.includes(name),
    );
    return (
        <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle1" gutterBottom>
                使用プラグイン
            </Typography>
            <Typography variant="body2" color="textSecondary">
                外部のプラットフォームが、このゲームを起動できるかを判断するために使います。本サービスでは、ここでの入力に関わらず、対応しているプラグインはすべて動作します。
            </Typography>
            {askedExternals.length > 0 && (
                <>
                    <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                    >
                        プラグインが無い環境ではゲームが動作しない場合はチェックを入れてください。分からない場合はチェックを入れずにそのままにしてください。
                    </Typography>
                    <Stack>
                        {askedExternals.map((name) => (
                            <Box key={name}>
                                <FormControlLabel
                                    control={
                                        <Checkbox
                                            checked={requiredExternals.includes(
                                                name,
                                            )}
                                            onChange={(event) =>
                                                onToggle(
                                                    name,
                                                    event.target.checked,
                                                )
                                            }
                                        />
                                    }
                                    label={
                                        <>
                                            <ExternalName name={name} /> : 必須
                                            (ゲームの動作に必要)
                                        </>
                                    }
                                />
                                <Box sx={{ ml: 4 }}>
                                    <ExternalGuide name={name} />
                                </Box>
                            </Box>
                        ))}
                    </Stack>
                </>
            )}
            {fixedExternals.length > 0 && (
                <>
                    <Typography
                        variant="body2"
                        color="textSecondary"
                        sx={{ mt: 1 }}
                    >
                        次のプラグインは入力不要です。無くても動くものとして登録されます。
                    </Typography>
                    <List dense sx={{ listStyleType: "disc", pl: 2 }}>
                        {fixedExternals.map((name) => (
                            <ListItem key={name} sx={{ display: "list-item" }}>
                                <Typography
                                    variant="body2"
                                    color="textSecondary"
                                >
                                    <ExternalName name={name} />
                                </Typography>
                                <ExternalGuide name={name} />
                            </ListItem>
                        ))}
                    </List>
                </>
            )}
        </Box>
    );
}

const unknownExternalsMessage =
    "使用プラグインを確認できませんでした。外部プラットフォームでの起動を許可するには、ページを再読み込みしてください。";

const externalLimitExceededMessage = `不正なゲームデータファイルです。game.json で使用するプラグインは ${MAX_CONTENT_EXTERNALS} 個まで、名前は ${MAX_EXTERNAL_NAME_LENGTH} 文字までにしてください。`;

export function GameForm({
    gameId,
    contentId,
    title: initialTitle,
    iconUrl,
    description: initialDescription,
    credit: initialCredit,
    streaming: initialStreaming,
    externalLaunch: initialExternalLaunch,
    externals: initialExternals,
    persistent = false,
}: GameFormProps) {
    const [user] = useAuth();
    const theme = useTheme();
    const [title, setTitle] = useState(initialTitle ?? "");
    const [gameFile, setGameFile] = useState<File>();
    const [iconFile, setIconFile] = useState<File>();
    const [iconPreview, setIconPreview] = useState<string | undefined>(iconUrl);
    const [description, setDescription] = useState(initialDescription ?? "");
    const [credit, setCredit] = useState(initialCredit ?? "");
    const [streaming, setStreaming] = useState(initialStreaming ?? true);
    const [externalLaunch, setExternalLaunch] = useState(
        initialExternalLaunch ?? false,
    );
    // 編集時に game.json を読めなかった場合は undefined (分からない) のまま持ち、
    // 必須の入力を経ずに外部起動を許可させない
    const [externals, setExternals] = useState<string[] | undefined>(
        gameId == null ? [] : initialExternals?.map(({ name }) => name),
    );
    const [isReadingGameFile, setIsReadingGameFile] = useState(false);
    const [isPersistentGameFile, setIsPersistentGameFile] = useState(false);
    const [autoStart, setAutoStart] = useState(true);
    const [roomSetting, setRoomSetting] = useState<PersistentStartSetting>({
        playName: "",
        requireSignIn: false,
        chatEnabled: false,
    });
    const [switchPersistentPlay, setSwitchPersistentPlay] = useState(true);
    // ゲームデータを差し替えても、同じ名前のプラグインは申告を引き継ぐため名前で持つ
    const [requiredExternals, setRequiredExternals] = useState<string[]>(
        initialExternals
            ?.filter(({ required }) => required)
            .map(({ name }) => name) ?? [],
    );
    const [license, setLicense] = useState<string>();
    const [isPending, startTransition] = useTransition();
    const [titleError, setTitleError] = useState<string>();
    const [gameFileError, setGameFileError] = useState<string>();
    const [iconFileError, setIconFileError] = useState<string>();
    const [descriptionError, setDescriptionError] = useState<string>();
    const [serverError, setServerError] = useState<string>();
    const [unsupportedExternals, setUnsupportedExternals] =
        useState<string[]>();
    const [gameJsonWarnings, setGameJsonWarnings] = useState<string[]>();
    const gameFileSelectionRef = useRef(0);

    function handleInputTitle(event: ChangeEvent<HTMLInputElement>) {
        if (event.target.value) {
            setTitleError(undefined);
        }
        setTitle(event.target.value);
    }

    async function handleUploadGameFile(event: ChangeEvent<HTMLInputElement>) {
        if (event.target.files && event.target.files[0]) {
            setGameFileError(undefined);
            setUnsupportedExternals(undefined);
            setGameJsonWarnings(undefined);
            const file = event.target.files[0];
            // 上限超過のまま送信すると Next.js 側でボディが切り詰められ、
            // 原因の分からない失敗になるため選択時点で弾く
            if (file.size > GAME_FILE_MAX_BYTES) {
                gameFileSelectionRef.current++;
                setIsReadingGameFile(false);
                setGameFile(undefined);
                setIsPersistentGameFile(false);
                setLicense(undefined);
                setGameFileError(
                    `ゲームデータファイルは ${GAME_FILE_MAX_MB}MB 以下にしてください。`,
                );
                event.target.value = "";
                return;
            }
            setGameFile(file);
            setIsPersistentGameFile(false);
            setIsReadingGameFile(true);
            const selection = ++gameFileSelectionRef.current;
            let error: string | undefined;
            let warnings: string[] | undefined;
            let externals: string[] | undefined;
            let contentExternals: string[] | undefined;
            let licenseText: string | undefined;
            let persistentGameJson = false;
            try {
                const zip = await JSZip.loadAsync(await file.arrayBuffer());
                const gameJsonFile = zip.file("game.json");
                if (!gameJsonFile) {
                    error =
                        "不正なゲームデータファイルです。zip の直下に game.json が含まれていません。";
                } else {
                    try {
                        const gameJson = JSON.parse(
                            await gameJsonFile.async("text"),
                        );
                        // 投稿してからサーバーに弾かれる前に、選択時点で直すべき箇所を示す
                        const result = checkGameJsonEnvironment(gameJson);
                        if (result.error) {
                            error = describeGameJsonEnvironmentError(
                                result.error,
                            );
                        }
                        if (result.warnings.length > 0) {
                            warnings = result.warnings.map(
                                describeGameJsonEnvironmentWarning,
                            );
                        }
                        const externalKeys = Object.keys(
                            gameJson?.environment?.external ?? {},
                        ).sort();
                        const unsupportedExternalKeys = externalKeys.filter(
                            (key) => !supportedExternalPlugins.includes(key),
                        );
                        if (unsupportedExternalKeys.length > 0) {
                            externals = unsupportedExternalKeys;
                        }
                        contentExternals = listContentExternals(gameJson);
                        persistentGameJson = isPersistentGameJson(gameJson);
                        if (
                            !error &&
                            exceedsContentExternalLimits(contentExternals)
                        ) {
                            error = externalLimitExceededMessage;
                        }
                    } catch (err) {
                        console.warn("failed to parse game.json", err);
                        error =
                            "不正なゲームデータファイルです。game.json がJSON形式ではありません。";
                    }
                }
                const licenseFile = zip.file("library_license.txt");
                if (licenseFile) {
                    licenseText = await licenseFile.async("text");
                }
            } catch (err) {
                console.warn("failed to read library_license.txt", err);
            }
            // 読み込み中に別のファイルが選ばれた場合、古い結果で新しいファイルの送信を塞がない
            if (selection !== gameFileSelectionRef.current) {
                return;
            }
            setGameFileError(error);
            setIsPersistentGameFile(!error && persistentGameJson);
            setGameJsonWarnings(warnings);
            setUnsupportedExternals(externals);
            if (contentExternals) {
                setExternals(contentExternals);
            }
            setLicense(licenseText);
            setIsReadingGameFile(false);
        }
    }

    function handleUploadIconFile(event: ChangeEvent<HTMLInputElement>) {
        if (event.target.files && event.target.files[0]) {
            setIconFileError(undefined);
            const file = event.target.files[0];
            if (file.size > ICON_FILE_MAX_BYTES) {
                setIconFile(undefined);
                setIconPreview(iconUrl);
                setIconFileError(
                    `ゲームアイコンは ${ICON_FILE_MAX_MB}MB 以下にしてください。`,
                );
                event.target.value = "";
                return;
            }
            setIconFile(file);
            setIconPreview(URL.createObjectURL(file));
        }
    }

    function handleInputDescription(event: ChangeEvent<HTMLInputElement>) {
        if (event.target.value) {
            setDescriptionError(undefined);
        }
        setDescription(event.target.value);
    }

    function handleInputCredit(event: ChangeEvent<HTMLInputElement>) {
        setCredit(event.target.value);
    }

    function handleToggleRequiredExternal(name: string, required: boolean) {
        setRequiredExternals((prev) =>
            required
                ? [...prev.filter((n) => n !== name), name]
                : prev.filter((n) => n !== name),
        );
    }

    function handleServerErr(res: ContentErrorResponse) {
        switch (res.reason) {
            case "InvalidParams":
                setServerError(
                    "内部エラーが発生しました。入力内容を確認してもう一度投稿してください。",
                );
                break;
            case "NoGameJson":
                setServerError(
                    "不正なゲームデータファイルです。zip の直下に game.json が含まれていません。",
                );
                break;
            case "InvalidGameJson":
                setServerError(
                    "不正なゲームデータファイルです。game.json がJSON形式ではありません。",
                );
                break;
            case "MissingVersion":
            case "UnsupportedVersion":
            case "MissingMode":
            case "UnsupportedMode":
            case "MixedPersistentMode":
                setServerError(describeGameJsonEnvironmentError(res));
                break;
            case "PersistentModeChanged":
                setServerError(
                    res.persistent
                        ? `このゲームは常時起動型のため、ほかのモードのバージョンには更新できません。game.json の supportedModes を ["${persistentAkashicMode}"] にしてください。`
                        : `このゲームは常時起動型ではないため、常時起動型のバージョンには更新できません。常時起動型にする場合は、新しいゲームとして投稿してください。`,
                );
                break;
            case "ExternalLimitExceeded":
                setServerError(externalLimitExceededMessage);
                break;
            case "GameFileTooLarge":
                setServerError(
                    `ゲームデータファイルは ${GAME_FILE_MAX_MB}MB 以下にしてください。`,
                );
                break;
            case "IconFileTooLarge":
                setServerError(
                    `ゲームアイコンは ${ICON_FILE_MAX_MB}MB 以下にしてください。`,
                );
                break;
            case "Unauthorized":
                setServerError(
                    "サインインの有効期限が切れました。ページを更新してサインインし直してください。",
                );
                break;
            case "Drain":
                setServerError(
                    "現在臨時メンテナンス中のため、コンテンツの投稿・更新ができません。1時間ほど時間をおいてください。",
                );
                break;
            case "InternalError":
            default:
                setServerError(
                    "予期しないエラーが発生しました。時間をおいてリトライしてください。",
                );
                break;
        }
    }

    // Server Action 到達前に Next.js のボディ上限等で失敗すると、ContentResponse ではなく
    // 例外になる。redirect() も例外で遷移するため、try で囲むのは Action 呼び出しだけにする
    function handleActionThrown(err: unknown) {
        console.warn("failed to call content action", err);
        handleServerErr({ ok: false, reason: "InternalError" });
    }

    function handleSubmit() {
        if (gameId == null || contentId == null) {
            if (!title) {
                setTitleError("ゲームタイトルを入力してください。");
            }
            if (!gameFile) {
                setGameFileError("ゲームファイルをアップロードしてください。");
            }
            if (!iconFile) {
                setIconFileError("ゲームアイコンをアップロードしてください。");
            }
            if (!description) {
                setDescriptionError("ゲーム説明を入力してください。");
            }
        }
        // 更新時はファイル未選択がメタデータのみの更新として成功してしまうため、
        // 選択を弾いたままの状態で送信させない
        if (gameFileError || iconFileError) {
            return;
        }
        // 読み込み中に送ると、使用プラグインが分からないまま必須の申告が送られる
        if (isReadingGameFile) {
            return;
        }
        if (externalLaunch && externals === undefined) {
            setServerError(unknownExternalsMessage);
            return;
        }
        if (!user) {
            setServerError("サインインしてください。");
        }
        if (user) {
            startTransition(async () => {
                if (gameId == null || contentId == null) {
                    if (title && gameFile && iconFile && description) {
                        let res: ContentResponse;
                        try {
                            res = await registerContent({
                                title,
                                gameFile,
                                iconFile,
                                description,
                                credit,
                                streaming,
                                externalLaunch,
                                requiredExternals: requiredExternals.filter(
                                    (name) =>
                                        externals?.includes(name) &&
                                        !ALWAYS_OPTIONAL_EXTERNALS.includes(
                                            name,
                                        ),
                                ),
                                persistentStart:
                                    isPersistentGameFile && autoStart
                                        ? roomSetting
                                        : undefined,
                            });
                        } catch (err) {
                            handleActionThrown(err);
                            return;
                        }
                        if (res.ok) {
                            const message =
                                res.persistentPlay === "started"
                                    ? messages.content.registerStarted
                                    : res.persistentPlay === "failed"
                                      ? messages.content.registerStartFailed
                                      : messages.content.registerSuccessful;
                            redirect(`/?${messageKey}=${message}`);
                        } else {
                            handleServerErr(res);
                        }
                    }
                } else {
                    let res: ContentResponse;
                    try {
                        res = await editContent({
                            gameId,
                            contentId,
                            title,
                            gameFile,
                            iconFile,
                            description,
                            credit,
                            streaming,
                            externalLaunch,
                            requiredExternals: requiredExternals.filter(
                                (name) =>
                                    externals?.includes(name) &&
                                    !ALWAYS_OPTIONAL_EXTERNALS.includes(name),
                            ),
                            switchPersistentPlay:
                                persistent &&
                                !!gameFile &&
                                switchPersistentPlay,
                        });
                    } catch (err) {
                        handleActionThrown(err);
                        return;
                    }
                    if (res.ok) {
                        const message =
                            res.persistentPlay === "started"
                                ? messages.content.editRestarted
                                : res.persistentPlay === "failed"
                                  ? messages.content.editRestartFailed
                                  : messages.content.editSuccessful;
                        redirect(`/?${messageKey}=${message}`);
                    } else {
                        handleServerErr(res);
                    }
                }
            });
        }
    }

    if (!user || user.authType === "guest") {
        const message = `ゲームを${gameId == null ? "投稿" : "更新"}するにはサインインが必要です。`;
        return <SignInAlert message={message} />;
    }

    return (
        <Container
            maxWidth="lg"
            sx={{
                mt: 4,
                display: "flex",
                flexFlow: "column",
                alignItems: "center",
                gap: 4,
            }}
        >
            <Stack
                direction="row"
                spacing={2}
                sx={{
                    width: "100%",
                    alignItems: "center",
                }}
            >
                <Box sx={{ flex: 1 }} />
                {gameId == null ? (
                    <AddCircle fontSize="large" />
                ) : (
                    <EditNote fontSize="large" />
                )}
                <Typography variant="h4" component="h1">
                    ゲームを{gameId == null ? "投稿" : "更新"}する
                </Typography>
                <Box sx={{ flex: 1 }} />
            </Stack>
            <Card sx={{ width: "100%" }}>
                <CardContent sx={{ p: 2 }}>
                    <Box component="form" action={handleSubmit}>
                        <Stack spacing={3}>
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    ゲームタイトル{" "}
                                    <Typography component="span" color="error">
                                        *
                                    </Typography>
                                </Typography>
                                {titleError && (
                                    <Alert
                                        variant="outlined"
                                        severity="error"
                                        sx={{ mb: 1 }}
                                    >
                                        {titleError}
                                    </Alert>
                                )}
                                <TextField
                                    fullWidth
                                    placeholder="例: みんなと遊ぶゲーム"
                                    value={title}
                                    onChange={handleInputTitle}
                                />
                            </Box>
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    ゲームデータファイル (zip形式・
                                    {GAME_FILE_MAX_MB}MBまで){" "}
                                    <Typography component="span" color="error">
                                        *
                                    </Typography>
                                </Typography>
                                {gameFileError && (
                                    <Alert
                                        variant="outlined"
                                        severity="error"
                                        sx={{ mb: 1 }}
                                    >
                                        {gameFileError}
                                    </Alert>
                                )}
                                {gameJsonWarnings?.map((warning) => (
                                    <Alert
                                        key={warning}
                                        variant="outlined"
                                        severity="warning"
                                        sx={{ mb: 1 }}
                                    >
                                        {warning}
                                    </Alert>
                                ))}
                                {unsupportedExternals && (
                                    <Alert
                                        variant="outlined"
                                        severity="warning"
                                        sx={{ mb: 1 }}
                                    >
                                        <Typography variant="body2">
                                            以下のプラグインは動作しないのでご注意ください
                                        </Typography>
                                        <List
                                            dense
                                            sx={{
                                                listStyleType: "disc",
                                                pl: 2,
                                            }}
                                        >
                                            {unsupportedExternals.map(
                                                (external) => (
                                                    <ListItem
                                                        sx={{
                                                            fontSize:
                                                                theme.typography
                                                                    .body2
                                                                    .fontSize,
                                                            display:
                                                                "list-item",
                                                            fontFamily:
                                                                "monospace",
                                                        }}
                                                    >
                                                        "{external}"
                                                    </ListItem>
                                                ),
                                            )}
                                        </List>
                                    </Alert>
                                )}
                                <Box
                                    component="label"
                                    sx={{
                                        width: "100%",
                                        display: "flex",
                                        flexDirection: "column",
                                        alignItems: "center",
                                        color: theme.palette.text.secondary,
                                        border: "2px dashed",
                                        borderColor: gameFile
                                            ? theme.palette.divider
                                            : theme.palette.primary.main,
                                        borderRadius: 2,
                                        p: 3,
                                        transition: "all 0.2s",
                                        cursor: "point",
                                        "&:hover": {
                                            bgcolor: theme.palette.primary.main,
                                        },
                                    }}
                                >
                                    <VisuallyHiddenInput
                                        type="file"
                                        accept=".zip"
                                        sx={{ display: "none" }}
                                        onChange={handleUploadGameFile}
                                    />
                                    <FileUpload fontSize="large" />
                                    <Typography
                                        variant="body1"
                                        sx={{ textTransform: "none" }}
                                    >
                                        {gameFile
                                            ? gameFile.name
                                            : "クリックしてZIPファイルを選択 または ファイルをドロップ"}
                                    </Typography>
                                </Box>
                            </Box>
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    ゲームアイコン ({ICON_FILE_MAX_MB}MBまで){" "}
                                    <Typography component="span" color="error">
                                        *
                                    </Typography>
                                </Typography>
                                {iconFileError && (
                                    <Alert
                                        variant="outlined"
                                        severity="error"
                                        sx={{ mb: 1 }}
                                    >
                                        {iconFileError}
                                    </Alert>
                                )}
                                <Stack
                                    direction="row"
                                    spacing={2}
                                    sx={{
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                    }}
                                >
                                    <Avatar
                                        variant="square"
                                        src={iconPreview}
                                        sx={{
                                            width: 120,
                                            height: 120,
                                            border: iconPreview
                                                ? ""
                                                : "2px solid",
                                            bgcolor: "transparent",
                                            borderColor: theme.palette.divider,
                                        }}
                                    >
                                        <ImageIcon
                                            fontSize="large"
                                            color="disabled"
                                        />
                                    </Avatar>
                                    <Box sx={{ width: "100%" }}>
                                        <Box
                                            component="label"
                                            sx={{
                                                display: "flex",
                                                flexDirection: "column",
                                                alignItems: "center",
                                                color: theme.palette.text
                                                    .secondary,
                                                border: "2px dashed",
                                                borderColor: iconFile
                                                    ? theme.palette.divider
                                                    : theme.palette.primary
                                                          .main,
                                                borderRadius: 2,
                                                p: 3,
                                                textAlign: "center",
                                                transition: "all 0.2s",
                                                cursor: "point",
                                                "&:hover": {
                                                    bgcolor:
                                                        theme.palette.primary
                                                            .main,
                                                },
                                            }}
                                        >
                                            <VisuallyHiddenInput
                                                type="file"
                                                accept="image/*"
                                                sx={{ display: "none" }}
                                                onChange={handleUploadIconFile}
                                            />
                                            <FileUpload fontSize="large" />
                                            <Typography
                                                variant="body1"
                                                sx={{ textTransform: "none" }}
                                            >
                                                {iconFile
                                                    ? iconFile.name
                                                    : "クリックして画像を選択 または ファイルをドロップ"}
                                            </Typography>
                                        </Box>
                                    </Box>
                                </Stack>
                            </Box>
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    ゲーム説明{" "}
                                    <Typography component="span" color="error">
                                        *
                                    </Typography>
                                </Typography>
                                {descriptionError && (
                                    <Alert
                                        variant="outlined"
                                        severity="error"
                                        sx={{ mb: 1 }}
                                    >
                                        {descriptionError}
                                    </Alert>
                                )}
                                <TextField
                                    fullWidth
                                    multiline
                                    rows={6}
                                    placeholder="ゲームの内容、遊び方などの説明を記入してください"
                                    value={description}
                                    onChange={handleInputDescription}
                                />
                            </Box>
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    クレジット
                                </Typography>
                                <TextField
                                    fullWidth
                                    multiline
                                    rows={5}
                                    placeholder="使用素材・ライブラリ・協力者などのクレジットを記入してください"
                                    value={credit}
                                    onChange={handleInputCredit}
                                />
                            </Box>
                            {license && (
                                <Box>
                                    <Typography variant="h6" gutterBottom>
                                        ライブラリライセンス
                                        (library_license.txt)
                                    </Typography>
                                    <TextField
                                        fullWidth
                                        multiline
                                        rows={6}
                                        value={license}
                                        slotProps={{
                                            input: {
                                                readOnly: true,
                                            },
                                        }}
                                        sx={{
                                            "& .MuiInputBase-input": {
                                                color: theme.palette.text
                                                    .secondary,
                                                fontSize:
                                                    theme.typography.body2
                                                        .fontSize,
                                                fontFamily: "monospace",
                                            },
                                        }}
                                    />
                                </Box>
                            )}
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    実況可否
                                </Typography>
                                <Stack
                                    spacing={1}
                                    direction="row"
                                    sx={{
                                        alignItems: "center",
                                    }}
                                >
                                    <FormControlLabel
                                        control={
                                            <Switch
                                                checked={streaming}
                                                onChange={(event) =>
                                                    setStreaming(
                                                        event.target.checked,
                                                    )
                                                }
                                            />
                                        }
                                        label="このゲームの実況動画・配信を許可する"
                                    />
                                    {!streaming && (
                                        <Typography
                                            variant="body2"
                                            color="error"
                                        >
                                            プレイされるとき、実況不可として表示します。
                                        </Typography>
                                    )}
                                </Stack>
                            </Box>
                            {gameId == null &&
                                gameFile &&
                                isPersistentGameFile && (
                                    <Box>
                                        <Typography variant="h6" gutterBottom>
                                            ゲームの起動
                                        </Typography>
                                        <FormControlLabel
                                            sx={{ ml: 0 }}
                                            control={
                                                <Switch
                                                    checked={autoStart}
                                                    onChange={(event) =>
                                                        setAutoStart(
                                                            event.target
                                                                .checked,
                                                        )
                                                    }
                                                />
                                            }
                                            label="投稿後、自動で起動する"
                                        />
                                        <Typography
                                            variant="body2"
                                            color="textSecondary"
                                        >
                                            {autoStart
                                                ? "投稿が終わると、ゲームを動かし始めます。プレイヤーはゲームのページから参加できます。動かし始めたあとに部屋名と部屋の設定を変えるには、最初からやり直す必要があり、それまでのゲームの状態は引き継がれません。"
                                                : "投稿したあと、ゲームのページの「部屋の管理」から始めてください。"}
                                        </Typography>
                                        {autoStart && (
                                            <Stack spacing={2} sx={{ mt: 2 }}>
                                                <PersistentRoomSettingFields
                                                    gameTitle={title}
                                                    value={roomSetting}
                                                    onChange={setRoomSetting}
                                                />
                                            </Stack>
                                        )}
                                    </Box>
                                )}
                            {gameId != null && persistent && gameFile && (
                                <Box>
                                    <Typography variant="h6" gutterBottom>
                                        ゲームの起動
                                    </Typography>
                                    <FormControlLabel
                                        sx={{ ml: 0 }}
                                        control={
                                            <Switch
                                                checked={switchPersistentPlay}
                                                onChange={(event) =>
                                                    setSwitchPersistentPlay(
                                                        event.target.checked,
                                                    )
                                                }
                                            />
                                        }
                                        label="更新後、新しいバージョンで最初から動かす"
                                    />
                                    <Typography
                                        variant="body2"
                                        color="textSecondary"
                                    >
                                        {switchPersistentPlay
                                            ? "今の部屋を終了し、新しいバージョンで最初から動かします。それまでのゲームの状態は引き継がれず、参加している人は切断されます。部屋名と部屋の設定は今の部屋から引き継ぎます。部屋がないときは、新しいバージョンで始めます。"
                                            : "今の部屋は、今のバージョンのまま動き続けます。新しいバージョンにするには、ゲームのページの「部屋の管理」から最初からやり直してください。"}
                                    </Typography>
                                </Box>
                            )}
                            <Box>
                                <Typography variant="h6" gutterBottom>
                                    外部プラットフォームでの起動
                                </Typography>
                                <FormControlLabel
                                    sx={{ ml: 0 }}
                                    control={
                                        <Switch
                                            checked={externalLaunch}
                                            onChange={(event) =>
                                                setExternalLaunch(
                                                    event.target.checked,
                                                )
                                            }
                                        />
                                    }
                                    label="外部のプラットフォームでの起動を許可する"
                                />
                                <Typography
                                    variant="body2"
                                    color="textSecondary"
                                >
                                    許可すると、外部のプラットフォーム向けの API
                                    でこのゲームを公開し、外部のプラットフォームでこのゲームを検索・起動できるようになります。API
                                    は誰でも利用でき、ゲームタイトル・ゲーム説明・クレジット・アイコン・投稿者名・投稿者アイコン・使用プラグイン・実況可否とゲームデータが公開されます。実況・配信を許可していない場合、外部のプラットフォームでも実況・配信はできません。許可を取り消してから外部に反映されるまで、1
                                    分ほどかかります。
                                </Typography>
                                {externalLaunch && externals === undefined && (
                                    <Alert
                                        variant="outlined"
                                        severity="warning"
                                        sx={{ mt: 2 }}
                                    >
                                        {unknownExternalsMessage}
                                    </Alert>
                                )}
                                {externalLaunch &&
                                    externals &&
                                    externals.length > 0 && (
                                        <ExternalPluginFields
                                            externals={externals}
                                            requiredExternals={
                                                requiredExternals
                                            }
                                            onToggle={
                                                handleToggleRequiredExternal
                                            }
                                        />
                                    )}
                            </Box>
                            <GameTermsAndConditions />
                            {serverError && (
                                <Alert variant="outlined" severity="error">
                                    {serverError}
                                </Alert>
                            )}
                            <Box>
                                <Button
                                    startIcon={<Publish />}
                                    type="submit"
                                    variant="contained"
                                    size="large"
                                    fullWidth
                                    color={
                                        gameId == null &&
                                        (!title ||
                                            !gameFile ||
                                            !iconFile ||
                                            !description)
                                            ? "inherit"
                                            : "primary"
                                    }
                                    loading={isPending || isReadingGameFile}
                                    disabled={isPending || isReadingGameFile}
                                >
                                    ゲームを{gameId == null ? "投稿" : "更新"}
                                </Button>
                            </Box>
                            {gameId != null && (
                                <Box
                                    sx={{
                                        display: "flex",
                                        justifyContent: "center",
                                    }}
                                >
                                    <GameDeleteDialog gameId={gameId} />
                                </Box>
                            )}
                        </Stack>
                    </Box>
                </CardContent>
            </Card>
        </Container>
    );
}
