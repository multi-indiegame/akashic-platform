"use client";

import Link from "next/link";
import {
    Delete,
    FileUpload,
    OpenInNew,
    Person,
    ReadMore,
    SportsEsports,
} from "@mui/icons-material";
import {
    Box,
    Button,
    Container,
    List,
    ListItem,
    ListItemIcon,
    ListItemText,
    Stack,
    Typography,
    useTheme,
} from "@mui/material";

export default function HelpPage() {
    const theme = useTheme();
    return (
        <Container maxWidth="md" sx={{ py: 4 }}>
            <Stack
                spacing={3}
                sx={{
                    px: { xs: 2, sm: 4 },
                    py: 2,
                    bgcolor: theme.palette.background.paper,
                }}
            >
                <Typography
                    variant="h4"
                    component="h1"
                    sx={{
                        textAlign: "center",
                    }}
                >
                    ヘルプ
                </Typography>
                <Box>
                    <Typography variant="h6" component="h2">
                        みんなでゲーム! とは？
                    </Typography>
                    <Typography
                        variant="body1"
                        gutterBottom
                        color="textSecondary"
                        sx={{
                            pl: { xs: 1, sm: 4 },
                        }}
                    >
                        複数人同時プレイ型のゲームを投稿でき、公開されたゲームをみんなで遊べるサイトです。
                    </Typography>
                </Box>
                <Box>
                    <Typography variant="h6" component="h2">
                        使い方
                    </Typography>
                    <List disablePadding>
                        <ListItem
                            disablePadding
                            sx={{ pl: { xs: 0.5, sm: 2 } }}
                        >
                            <ListItemIcon>
                                <SportsEsports />
                            </ListItemIcon>
                            <ListItemText
                                primary={
                                    <Typography variant="body1">
                                        遊ぶ
                                    </Typography>
                                }
                                secondary={
                                    <Typography
                                        variant="body1"
                                        color="textSecondary"
                                    >
                                        部屋を立て、表示されたURLを招待したい人に送ります。部屋を立てたり、参加するのにサインインは不要です。
                                        部屋は公開/限定を選べます。
                                        公開部屋は一覧から誰でも参加でき、限定部屋は一覧に表示されますが入室の言葉が必要です。
                                        招待リンクを知っている人は入室の言葉なしに参加できます。
                                    </Typography>
                                }
                            />
                        </ListItem>
                        <ListItem
                            disablePadding
                            sx={{ pl: { xs: 0.5, sm: 2 } }}
                        >
                            <ListItemIcon>
                                <FileUpload />
                            </ListItemIcon>
                            <ListItemText
                                primary={
                                    <Typography variant="body1">
                                        投稿
                                    </Typography>
                                }
                                secondary={
                                    <Typography
                                        variant="body1"
                                        color="textSecondary"
                                    >
                                        メニューから投稿できます。
                                        投稿にはサインインが必要です。
                                    </Typography>
                                }
                            />
                        </ListItem>
                    </List>
                </Box>
                <Box>
                    <Typography variant="h6" component="h2">
                        便利な使い方
                    </Typography>
                    <List disablePadding>
                        <ListItem
                            disableGutters
                            sx={{ pl: { xs: 0.5, sm: 2 } }}
                        >
                            <ListItemIcon>
                                <Person />
                            </ListItemIcon>
                            <ListItemText
                                primary={
                                    <Typography variant="body1">
                                        名前
                                    </Typography>
                                }
                                secondary={
                                    <Typography
                                        variant="body1"
                                        color="textSecondary"
                                    >
                                        一部ゲームは名前を使って参加できます。
                                        サインインしていると名前の入力を省略できます。
                                    </Typography>
                                }
                            />
                        </ListItem>
                        <ListItem
                            disableGutters
                            sx={{ pl: { xs: 0.5, sm: 2 } }}
                        >
                            <ListItemIcon>
                                <ReadMore />
                            </ListItemIcon>
                            <ListItemText
                                primary={
                                    <Typography variant="body1">
                                        延長
                                    </Typography>
                                }
                                secondary={
                                    <Typography
                                        variant="body1"
                                        color="textSecondary"
                                    >
                                        部屋は30分で自動終了しますが、
                                        残り時間が少なくなったときに参加者の誰かが
                                        延長ボタンを押すと残り時間を伸ばせます。
                                        延長回数に制限はありません。
                                    </Typography>
                                }
                            />
                        </ListItem>
                        <ListItem
                            disableGutters
                            sx={{ pl: { xs: 0.5, sm: 2 } }}
                        >
                            <ListItemIcon>
                                <Delete />
                            </ListItemIcon>
                            <ListItemText
                                primary={
                                    <Typography variant="body1">
                                        終了
                                    </Typography>
                                }
                                secondary={
                                    <Typography
                                        variant="body1"
                                        color="textSecondary"
                                    >
                                        部屋を立てた人はいつでも部屋を閉じることができます。
                                    </Typography>
                                }
                            />
                        </ListItem>
                    </List>
                </Box>
                <Box>
                    <Typography variant="h6" component="h2">
                        投稿できるゲーム
                    </Typography>
                    <Typography
                        variant="body1"
                        sx={{
                            pl: { xs: 1, sm: 4 },
                        }}
                        color="textSecondary"
                    >
                        <Button
                            component={Link}
                            endIcon={<OpenInNew />}
                            href="https://akashic-games.github.io/"
                            target="_blank"
                            rel="noreferrer"
                            sx={{
                                textTransform: "none",
                                color: theme.palette.primary.light,
                            }}
                        >
                            Akashic Engine
                        </Button>{" "}
                        を使って作られたゲームが投稿できます。Akashic Engine は
                        DWANGO が提供する 2D ゲームエンジンで、
                        複数人プレイ向けの仕組みを備えています。
                    </Typography>
                    <Typography
                        variant="body1"
                        sx={{
                            pl: { xs: 1, sm: 4 },
                        }}
                    >
                        投稿できるゲームは下記の通りです。{" "}
                        <code>game.json</code> を確認してください。
                    </Typography>
                    <List
                        dense
                        disablePadding
                        sx={{
                            listStyleType: "disc",
                            pl: { xs: 2, sm: 6 },
                            color: theme.palette.text.secondary,
                            fontSize: theme.typography.body2.fontSize,
                            overflowWrap: "anywhere",
                            wordBreak: "break-word",
                        }}
                    >
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            <code>environment.sandbox-runtime</code>: "3"
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            <code>environment.nicolive.supportedModes</code>:
                            <code>"multi_admission"</code> または{" "}
                            <code>"multi"</code>
                            <br />
                            旧仕様の <code>environment.niconico</code>{" "}
                            でも投稿できますが、今後サポートを終了する可能性があるため{" "}
                            <code>environment.nicolive</code>{" "}
                            への書き換えをおすすめします。
                            <br />
                            常時起動型のゲームは、
                            <code>"multi_persistent"</code>{" "}
                            だけを指定します。ほかのモードと一緒には指定できません。
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            常時起動型のゲームは、ゲームごとに 1
                            つの部屋を投稿者の名義で動かし続けます。プレイヤーは部屋を作らず、ゲームページの「参加する」から入ります。時間の制限はなく、参加者がいなくなっても終わりません。
                            <br />
                            投稿するときに「投稿後、自動で起動する」をオンにすると、投稿に続けてゲームを動かし始めます。部屋名と部屋の設定も、投稿するときに決められます。
                            <br />
                            投稿者はゲームページや投稿したゲームの一覧の「部屋の管理」から、ゲームを始める・止める・再開する・最初からやり直すことができます。止めると参加者は切断され、再開すると止めたところから続きを動かします。
                            <br />
                            続きから動かすため、ゲームは{" "}
                            <code>g.game.requestSaveSnapshot()</code>{" "}
                            で定期的にスナップショットを保存し、起動時に渡されるスナップショットから状態を戻せるように作ってください。スナップショットが
                            30
                            分保存されないと、ゲームを止めて投稿者に通知します。メンテナンスや障害で止まったときも、続きから動かします。
                            <br />
                            ゲームデータを更新するときに「更新後、新しいバージョンで最初から動かす」をオンにすると、今の部屋を終了し、新しいバージョンで最初から動かします。部屋の記録は確定して統計に載ります。
                            <br />
                            オフにすると、動いている部屋は始めたときのバージョンのまま動きます。最初からやり直したときと、サイクルが終わったときに、最新のバージョンに切り替わります。
                            <br />
                            実行ログは一定の期間ごとに区切って保存し、動いている間もログ一覧から読めます。
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            ゲームが <code>g.game.terminateGame()</code>{" "}
                            で止まったときは、ゲームのエラーで止まったものとして扱い、部屋を終えます。その部屋の記録は統計に載りません。アセットを読み込めなかったときも、Akashic
                            Engine はこの方法でゲームを止めます。
                            <br />
                            常時起動型のゲームの扱いは、下記の "persistent"
                            を参照してください。
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            <code>environment.external</code>: "coe"、
                            "coeLimited"、"instanceStorageLimited"、"persistent"、"playerBan"、"scoreboard"
                            および "team" に対応。
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            "playerBan"
                            は、部屋主が進行中のゲームから参加者を即時退室(BAN)させるための拡張です。
                            コンテンツに{" "}
                            <code>@multi-indiegame/akashic-player-ban</code>{" "}
                            を組み込むと利用できます。BANの成立は全インスタンスへ同一
                            tick
                            で届くため、ターン順から外すといったゲーム状態の変更に使えます。
                            <br />
                            本サイトでは、ゲームからBANを要求できるのは部屋主だけです。部屋主以外からの要求は
                            "Unauthorized" で、自分自身（部屋主）へのBANは
                            "SelfBan" で拒否されます。
                            <br />
                            BANの要求ごとに部屋主へ確認ダイアログを表示し、部屋主がキャンセルした場合は
                            "UserCancel" を返します。
                            <br />
                            ゲームから行えるのはBANの要求までで、解除はモデレーション設定から行います。チャットからのBANや設定画面での解除もゲームへ通知されるため、
                            <code>onPlayerBanned</code> と{" "}
                            <code>onPlayerUnbanned</code>{" "}
                            の両方を用意してください。
                            <br />
                            <Button
                                component={Link}
                                endIcon={<OpenInNew />}
                                href="https://github.com/multi-indiegame/akashic-player-ban"
                                target="_blank"
                                rel="noreferrer"
                                sx={{
                                    textTransform: "none",
                                    color: theme.palette.primary.light,
                                }}
                            >
                                @multi-indiegame/akashic-player-ban
                            </Button>
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            "scoreboard"
                            は、ゲームからプレイヤーやプレイの記録を送り、サイト上でランキングや称号として表示するための拡張です。
                            コンテンツに{" "}
                            <code>@multi-indiegame/akashic-scoreboard</code>{" "}
                            を組み込むと利用できます。
                            <code>environment.external</code> に "scoreboard"
                            を含むゲームには、ゲームページに統計が表示されます。
                            <br />
                            記録の見せ方（上位の決め方、集計の仕方、見出しや単位など）は投稿者がゲームページの「見せ方を設定」から変更できます。
                            <br />
                            サインインしてゲーム内で名前を使って参加すると、自分の記録と称号を確認できます。
                            統計への掲載は「自分の記録と称号」ページからいつでもやめられます。
                            <br />
                            <Button
                                component={Link}
                                endIcon={<OpenInNew />}
                                href="https://github.com/multi-indiegame/akashic-scoreboard"
                                target="_blank"
                                rel="noreferrer"
                                sx={{
                                    textTransform: "none",
                                    color: theme.palette.primary.light,
                                }}
                            >
                                @multi-indiegame/akashic-scoreboard
                            </Button>
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            "persistent"
                            は、常時起動型のゲームから、ゲームの終了とスナップショット成績を本サイトへ申告するための拡張です。
                            コンテンツに{" "}
                            <code>@multi-indiegame/akashic-persistent</code>{" "}
                            を組み込むと利用できます。
                            <br />
                            ゲームから <code>endGame()</code>{" "}
                            でゲームの終了を申告すると、そこで 1
                            サイクルが終わります。その時点の部屋を終えて記録を確定し、最新のバージョンで新しい部屋を最初から動かします。参加者には新しい部屋へ参加し直すよう案内します。
                            <code>endGame()</code>{" "}
                            を使わないゲームにはサイクルがなく、1
                            つの部屋が動き続けます。
                            <br />
                            "scoreboard" と組み合わせると、1 サイクルの記録が 1
                            回のプレイの記録として統計に載ります。統計ページの「サイクル別」では、サイクルごとのランキングを見られます。
                            <br />
                            <code>endGame()</code> を使わずに{" "}
                            <code>g.game.terminateGame()</code>{" "}
                            でゲームが止まったときは、ゲームのエラーで止まったものとして扱い、部屋を止めます。
                            <br />
                            スナップショット成績は、ゲームが申告した最新の値を、ゲームページの「いまの記録」に表示します。値は申告のたびに上書きし、推移は残しません。プレイヤーごとの値は、名前で参加したプレイヤーの分だけ表示します。
                            <br />
                            どちらも、サーバーで動いているゲーム（アクティブインスタンス）からの申告だけを受け付けます。
                            <br />
                            <Button
                                component={Link}
                                endIcon={<OpenInNew />}
                                href="https://github.com/multi-indiegame/akashic-persistent"
                                target="_blank"
                                rel="noreferrer"
                                sx={{
                                    textTransform: "none",
                                    color: theme.palette.primary.light,
                                }}
                            >
                                @multi-indiegame/akashic-persistent
                            </Button>
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            "team"
                            は、プレイヤーがゲーム内のチームに参加・脱退するための拡張です。
                            コンテンツに{" "}
                            <code>@multi-indiegame/akashic-team</code>{" "}
                            を組み込むと利用できます。
                            <br />
                            本サイトでは、参加しているチームの名前とメンバーをゲーム画面の上に表示します。部屋チャットでは、参加しているチームのメンバーだけに発言できます。
                            <br />
                            チャットを無効にした部屋では、チーム宛ての発言も使えません。チャットがなくても遊べるように作ってください。
                            <br />
                            <Button
                                component={Link}
                                endIcon={<OpenInNew />}
                                href="https://github.com/multi-indiegame/akashic-team"
                                target="_blank"
                                rel="noreferrer"
                                sx={{
                                    textTransform: "none",
                                    color: theme.palette.primary.light,
                                }}
                            >
                                @multi-indiegame/akashic-team
                            </Button>
                            <br />
                            <Button
                                component={Link}
                                endIcon={<OpenInNew />}
                                href="https://github.com/multi-indiegame/akashic-platform/blob/main/docs/team-chat.md"
                                target="_blank"
                                rel="noreferrer"
                                sx={{
                                    textTransform: "none",
                                    color: theme.palette.primary.light,
                                }}
                            >
                                チームの表示とチームチャット
                            </Button>
                        </ListItem>
                        <ListItem disableGutters sx={{ display: "list-item" }}>
                            "instanceStorageLimited" は、BGM
                            の有無などのゲームの設定をプレイヤーごとに保存するための拡張です。
                            コンテンツに{" "}
                            <code>@akashic-extension/instance-storage</code>{" "}
                            を組み込むと利用できます。
                            <br />
                            値はゲームごと・プレイヤーごとに本サイトのサーバーへ保存されます。サインインしているプレイヤーは、別の端末からも同じ値を読み込めます。ゲストとして参加した場合は、同じブラウザでのみ読み込めます。
                            <br />
                            保存できるのは 1 ゲームあたり 1KB まで、呼び出しは 1
                            回のプレイにつき 512
                            回までです。ゲームを削除すると、保存された値も削除されます。値が消えることもあるため、値が無いときにも動くようにしてください。
                            <br />
                            <Button
                                component={Link}
                                endIcon={<OpenInNew />}
                                href="https://akashic-games.github.io/shin-ichiba/multi/instance-storage.html"
                                target="_blank"
                                rel="noreferrer"
                                sx={{
                                    textTransform: "none",
                                    color: theme.palette.primary.light,
                                }}
                            >
                                @akashic-extension/instance-storage
                            </Button>
                        </ListItem>
                    </List>
                </Box>
            </Stack>
        </Container>
    );
}
