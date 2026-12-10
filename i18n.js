// 찰나의 울림 — 참여 화면 언어 (한국어 기본 · English · 日本語 · 中文)
// 화면의 고정 문구: index.html 의 data-i18n="키" (한국어 원문은 처음 읽을 때 그대로 기억해 둔다)
// 코드에서 만드는 문구: t("키", 값) / 서버에서 오는 한국어 이름(색·주제·악기 등): I18N.name(종류, 한국어)
"use strict";

(() => {
  const MORE = window.SOM_I18N_MORE || {};   // i18n-more.js: 스페인어·프랑스어·독일어·러시아어·베트남어·태국어·인도네시아어 (2026-12-10)
  const LANGS = ["ko", "en", "ja", "zh", ...Object.keys(MORE)];
  const LANG_NAMES = { ko: "한국어", en: "English", ja: "日本語", zh: "中文" };
  for (const [l, m] of Object.entries(MORE)) LANG_NAMES[l] = m.label;

  // ---------------------------------------------------------------- 화면 문구 (ko 는 index.html 원문 + 아래 코드용 문구)
  const UI = {
    ko: {
      "status.armed": "버튼을 누르면 녹음이 시작돼요", "hint.armed": "버튼을 한 번 누르면 녹음이 시작되고, 다시 누르면 멈춰요.\n최대 20초까지 들려주세요.",
      "status.recording": "듣고 있어요", "hint.recording": "말을 마치면 버튼을 한 번 더 눌러 녹음을 끝내 주세요.",
      "status.processing": "파도가 당신의 조각을 다듬고 있어요", "status.done": "당신의 바다유리 구슬",
      "err.conn": "프로그램과 연결이 끊겼어요. 잠시 후 다시 해 주세요.", "err.record": "녹음하지 못했어요.",
      "hint.retry": "잠시 후 버튼을 다시 눌러 주세요", "err.color": "색을 바꾸지 못했어요.",
      "err.qr": "QR 코드를 만들지 못했어요.", "err.print": "프린트하지 못했어요.",
      "err.arm": "지금은 선택할 수 없어요. 잠시 후 다시 해 주세요.", "err.rearm": "지금은 다시 녹음할 수 없어요. 잠시 후 다시 해 주세요.",
      "conn.lost": "프로그램과 연결이 끊겼어요 — 다시 연결하는 중…", "conn.mock": " · 가짜 마이크",
      "place.waiting": "구슬을 기다리고 있어요…", "place.waitCam": "구슬을 기다리고 있어요… (카메라 연결을 확인해 주세요)",
      "place.placed": "당신의 울림이 다른 울림들과 화음이 되었어요",
      "place.countPlaced": (n) => `지금 이 바다에서 ${n}개의 울림이 함께 울리고 있어요`,
      "place.countWait": (n) => `지금 이 바다에는 ${n}개의 울림이 당신을 기다리고 있어요`,
      "play.pause": "잠시 멈추기", "play.again": "다시 듣기", "song.loadFail": "노래를 불러오지 못했어요",
      "themes": (list) => `이야기에 담긴 것 · ${list.join(" · ")}`, "rec": "추천",
      "btn.printStart": "프린트하기", "btn.printAgain": "다시 프린트하기",
      "remote.start": "녹음 시작", "remote.stop": "말을 마쳤어요", "remote.note": "이 페이지 주소를 저장해 두면 언제든 다시 들을 수 있어요.", "remote.mic": "마이크를 쓸 수 없어요. 브라우저에서 마이크를 허용해 주세요.", "remote.busy": "보내는 중…",
      "qr.note": "인터넷이 되는 곳이면 어디서든 열려요.", "qr.noteLan": "지금은 이 컴퓨터와 같은 와이파이에서만 열려요.",
      "prompt.okSentence": "이 문장으로 할게요", "prompt.okWord": "이 단어로 할게요",
      "intro.left": ["가장 깊이 남은 감정 세 가지를 눌러, 건져 올려 주세요", "두 가지 더 건져 올려 주세요", "마지막 하나를 건져 올려 주세요"],
      "label.listen": "내 노래 듣기", "label.from": "찰나의 울림이 당신에게", "label.myWord": "나의 단어",
      "label.tail": "찰나는 지나가도, 울림은 남아요",
      "shard.title": (deep, color) => `${deep ? "깊은 바다" : "얕은 물가"}의 ${color} 구슬`,
      "shard.line": (deep, wave) => `${deep ? "묵직하고" : "맑고"} ${wave} 물결이 다듬은 구슬이에요.`,
      "song.line": (inst, feel, secs) => `${inst ? `${inst} 연주한 ` : ""}${feel ? `${feel} 노래` : "가사 없는 노래"}${secs ? ` · ${secs}초` : ""}`,
    },
    en: {
      "title.sub": "Echo of a Moment", "title.start": "Begin",
      "back.home": "Back to start", "step.choose": "Topic", "step.record": "Record", "step.bead": "Bead", "step.listen": "Melody", "step.mail": "Sticker", "step.qr": "QR", "step.place": "Place",
      "intro.q": "In 2026, what feelings have sunk<br>to the deepest part of your memory?",
      "intro.l1": "Even a sharp shard,<br>rolled long enough by the waves, becomes a round glass bead.",
      "intro.l2": "The sea takes decades.<br>Here, it takes just twenty seconds of your voice.",
      "intro.ask": "Beside those feelings, is there<br>something you've never said out loud?",
      "intro.go": "I'll cast it into this sea", "intro.skip": "Skip and start",
      "intro.left": ["Tap the three feelings that run deepest, and lift them up", "Lift up two more", "Lift up the last one"],
      "choose.h": "Which memory will you leave?",
      "choose.claude": "To write a few words to go with your song, only the text of what you said is sent to Claude (Anthropic). Your voice is never sent.",
      "back.rechoose": "Choose again", "prompt.other": "Show another sentence",
      "prompt.okSentence": "Use this sentence", "prompt.okWord": "Use this word",
      "back.rerecord": "Record again",
      "result.aria": "Sea-glass bead",
      "result.return": "Your voice has returned to the sea.<br>All that remains is the grain the waves carved.", "result.erased": "The recording of your voice was erased as soon as it was analyzed.",
      "result.default": "Your sea-glass bead", "result.colorLabel": "Bead color · ",
      "result.grain": "See the grain the waves carved",
      "result.note": "Your bead color comes from the sound of your voice and your words, not your emotions.",
      "pick.h": "Pick up one bead of this color from the display shelf",
      "pick.sub": "Take a <b id=\"pick-rec\"></b> bead and go on.",
      "pick.aria": "Color of the bead you picked",
      "btn.next": "I have my bead · Hear my melody",
      "progress": "<span id=\"elapsed\">0.0</span> s <span class=\"muted\">/ <span id=\"total\">5</span> s</span>",
      "listen.back": "See my bead again", "listen.h": "My own melody", "listen.lead": "This is the echo your bead makes.", "listen.made": "A song made from the rhythm and rise and fall of your voice, and the feeling in your words.",
      "listen.aria": "My bead's song", "reply.from": "From Echo of a Moment, to you", "listen.wave": "Listen from where you tap",
      "play.pause": "Pause", "play.again": "Play again",
      "listen.note": "Place your bead on the sand and it sounds with everyone else's echoes.",
      "place.back": "Hear my melody again",
      "place.h": "Now place your bead yourself<br>anywhere you like on the beach (the sand)",
      "place.sub": "The further left, the sooner it sounds.<br>When a light of the same color glows on the back wall, it joins the others.",
      "place.waiting": "Waiting for your bead…", "place.waitCam": "Waiting for your bead… (please check the camera connection)",
      "place.placed": "Your echo is now in harmony with the others",
      "place.countPlaced": (n) => `${n} ${n === 1 ? "echo is" : "echoes are"} sounding together in this sea right now`,
      "place.countWait": (n) => `${n} ${n === 1 ? "echo is" : "echoes are"} waiting for you in this sea right now`,
      "btn.toMail": "Get my QR sticker", "btn.skipPrint": "Skip printing", "place.bye": "Returning to the start in a moment",
      "mail.back": "Back", "mail.h": "Take it home like a message in a bottle",
      "mail.sub": "Scan the QR to hear your bead and melody again. No name or contact details are included.",
      "remote.start": "Start recording", "remote.stop": "I'm done speaking", "remote.note": "Save this page's address to listen again anytime.", "remote.mic": "Can't use the microphone. Please allow it in your browser.", "remote.busy": "Sending…", "remote.open": "Open my page ↗", "remote.done": "Back to start",
      "btn.toQr": "Get my QR", "qr.h": "Scan the QR with your phone camera", "qr.sub": "Like a message in a bottle, hear your bead and melody again anytime. No name or contact details are included.", "qr.aria": "QR code to my bead song", "qr.note": "It opens anywhere with an internet connection.", "qr.noteLan": "For now it only opens on the same Wi-Fi as this computer.", "btn.qrDone": "Got it · Go place my bead",
      "mail.paper": "Preview of the printed paper", "mail.qrNote": "The QR code opens on the same Wi-Fi as this laptop.",
      "btn.print": "Print my QR sticker", "btn.printStart": "Print", "btn.printAgain": "Print again", "btn.finish": "Finish",
      "printing": "Printing…", "printDone": "Your sticker is ready",
      "printDoneSub": "The words you let out today are no longer sharp.<br>Take care, even beyond the sea.",
      "conn": "Connecting…", "devhint": "Dev: Space = button",
      "status.armed": "Press the button to start recording", "hint.armed": "Press the button once to start, and press it again to stop.\nYou can speak for up to 20 seconds.",
      "status.recording": "Listening", "hint.recording": "When you're done, press the button once more to stop recording.",
      "status.processing": "The waves are smoothing your shard", "status.done": "Your sea-glass bead",
      "err.conn": "Lost connection to the program. Please try again in a moment.", "err.record": "Couldn't record.",
      "hint.retry": "Please press the button again in a moment", "err.color": "Couldn't change the color.",
      "err.qr": "Couldn't create the QR code.", "err.print": "Couldn't print.",
      "err.arm": "You can't choose right now. Please try again in a moment.", "err.rearm": "You can't record again right now. Please try again in a moment.",
      "conn.lost": "Lost connection to the program — reconnecting…", "conn.mock": " · test mic",
      "song.loadFail": "Couldn't load the song", "themes": (list) => `In your story · ${list.join(" · ")}`, "rec": "Suggested",
      "label.listen": "Listen to my song", "label.from": "From Echo of a Moment, to you", "label.myWord": "My word",
      "label.tail": "The moment passes, but its echo remains",
      "shard.title": (deep, color) => `A ${color.toLowerCase()} bead from ${deep ? "the deep sea" : "the shallows"}`,
      "shard.line": (deep, wave) => `A bead smoothed by ${deep ? "heavy" : "clear"}, ${wave} waves.`,
      "song.line": (inst, feel, secs) => {
        const base = feel ? `A ${feel} song` : "A song without words";
        return `${base}${inst ? ` played on the ${inst}` : ""}${secs ? ` · ${secs} s` : ""}`;
      },
    },
    ja: {
      "title.sub": "刹那の響き · Echo of a Moment", "title.start": "はじめる",
      "back.home": "最初に戻る", "step.choose": "テーマ", "step.record": "録音", "step.bead": "玉", "step.listen": "旋律", "step.mail": "ステッカー", "step.qr": "QR", "step.place": "置く",
      "intro.q": "2026年、あなたの記憶のいちばん深いところに<br>沈んでいる感情は何ですか？",
      "intro.l1": "鋭いかけらも、<br>波に長く転がされると、まるいガラス玉になります。",
      "intro.l2": "海では何十年もかかることですが、<br>ここではあなたの声の20秒で十分です。",
      "intro.ask": "その感情のそばに、まだ口にできていない<br>ひと言はありますか？",
      "intro.go": "この海に投げてみます", "intro.skip": "すぐにはじめる",
      "intro.left": ["いちばん深く残る感情を三つ選んで、すくい上げてください", "あと二つ、すくい上げてください", "最後の一つをすくい上げてください"],
      "choose.h": "どんな記憶を残しますか？",
      "choose.claude": "歌に添えるひと言を書くために、話した内容は文字だけが Claude（Anthropic）に送られます。声は送りません。",
      "back.rechoose": "選び直す", "prompt.other": "別の文を見る",
      "prompt.okSentence": "この文にします", "prompt.okWord": "この言葉にします",
      "back.rerecord": "録音し直す",
      "result.aria": "シーグラスの玉",
      "result.return": "あなたの声は海へ帰りました。<br>残ったのは、波が刻んだ模様だけです。", "result.erased": "録音したあなたの声は、分析が終わるとすぐに消されました。",
      "result.default": "あなたのシーグラスの玉", "result.colorLabel": "玉の色 · ",
      "result.grain": "波が刻んだ模様をくわしく見る",
      "result.note": "玉の色は感情ではなく、声の響きと言葉で決まります。",
      "pick.h": "陳列棚から、この色の玉を一つ手に取ってください",
      "pick.sub": "<b id=\"pick-rec\"></b>の玉を持って次へ進んでください。",
      "pick.aria": "手に取った玉の色",
      "btn.next": "玉を取りました · わたしの旋律を聴く",
      "progress": "<span id=\"elapsed\">0.0</span>秒 <span class=\"muted\">/ <span id=\"total\">5</span>秒</span>",
      "listen.back": "玉をもう一度見る", "listen.h": "わたしだけの旋律", "listen.lead": "あなたの玉が奏でる響きです。", "listen.made": "あなたの声のリズムと抑揚、言葉にこもった気持ちから生まれた歌です。",
      "listen.aria": "わたしの玉の歌", "reply.from": "刹那の響きから、あなたへ", "listen.wave": "押したところから聴けます",
      "play.pause": "一時停止", "play.again": "もう一度聴く",
      "listen.note": "砂の上に玉を置くと、ほかの響きと一緒に鳴ります。",
      "place.back": "旋律をもう一度聴く",
      "place.h": "では、浜辺（砂の上）の好きな場所に<br>玉をご自身で置いてください",
      "place.sub": "左に置くほど早く鳴ります。<br>奥の壁に同じ色の光がともると、一緒に鳴りはじめます。",
      "place.waiting": "玉を待っています…", "place.waitCam": "玉を待っています…（カメラの接続を確認してください）",
      "place.placed": "あなたの響きが、ほかの響きと和音になりました",
      "place.countPlaced": (n) => `いまこの海で、${n}個の響きが一緒に鳴っています`,
      "place.countWait": (n) => `いまこの海では、${n}個の響きがあなたを待っています`,
      "btn.toMail": "QRステッカーを受け取る", "btn.skipPrint": "印刷せずに進む", "place.bye": "まもなく最初の画面に戻ります",
      "mail.back": "前に戻る", "mail.h": "ボトルメールのように持ち帰ってください",
      "mail.sub": "QRを読み取ると、玉と旋律をもう一度聴けます。名前や連絡先は含まれません。",
      "remote.start": "録音を始める", "remote.stop": "話し終えました", "remote.note": "このページのアドレスを保存すれば、いつでもまた聴けます。", "remote.mic": "マイクを使えません。ブラウザでマイクを許可してください。", "remote.busy": "送信中…", "remote.open": "わたしのページを開く ↗", "remote.done": "最初に戻る",
      "btn.toQr": "QRを受け取る", "qr.h": "スマートフォンのカメラでQRを読み取ってください", "qr.sub": "ボトルメールのように、玉と旋律をいつでももう一度聴けます。名前や連絡先は含まれません。", "qr.aria": "わたしの玉の歌へのQRコード", "qr.note": "インターネットにつながる場所なら、どこでも開けます。", "qr.noteLan": "いまは、このコンピューターと同じWi-Fiでのみ開けます。", "btn.qrDone": "読み取りました · 玉を置きに行く",
      "mail.paper": "印刷される紙のプレビュー", "mail.qrNote": "QRコードは、このノートパソコンと同じWi-Fiで開けます。",
      "btn.print": "QRステッカーを印刷する", "btn.printStart": "印刷する", "btn.printAgain": "もう一度印刷する", "btn.finish": "終える",
      "printing": "印刷中…", "printDone": "ステッカーができました",
      "printDoneSub": "今日口にしたひと言は、もう鋭くありません。<br>海の外でも、元気でいてくださいね。",
      "conn": "接続中…", "devhint": "開発用: スペースキー = ボタン",
      "status.armed": "ボタンを押すと録音がはじまります", "hint.armed": "ボタンを一度押すと録音がはじまり、もう一度押すと止まります。\n最長20秒まで話せます。",
      "status.recording": "聴いています", "hint.recording": "話し終えたら、もう一度ボタンを押して録音を終えてください。",
      "status.processing": "波があなたのかけらを磨いています", "status.done": "あなたのシーグラスの玉",
      "err.conn": "プログラムとの接続が切れました。少し待ってからもう一度お試しください。", "err.record": "録音できませんでした。",
      "hint.retry": "少し待ってから、もう一度ボタンを押してください", "err.color": "色を変更できませんでした。",
      "err.qr": "QRコードを作れませんでした。", "err.print": "印刷できませんでした。",
      "err.arm": "いまは選べません。少し待ってからもう一度お試しください。", "err.rearm": "いまは録音し直せません。少し待ってからもう一度お試しください。",
      "conn.lost": "プログラムとの接続が切れました — 再接続しています…", "conn.mock": " · テスト用マイク",
      "song.loadFail": "歌を読み込めませんでした", "themes": (list) => `お話にこめられたもの · ${list.join(" · ")}`, "rec": "おすすめ",
      "label.listen": "わたしの歌を聴く", "label.from": "刹那の響きから、あなたへ", "label.myWord": "わたしの言葉",
      "label.tail": "刹那は過ぎても、響きは残ります",
      "shard.title": (deep, color) => `${deep ? "深い海" : "浅い波打ち際"}の${color}の玉`,
      "shard.line": (deep, wave) => `${deep ? "重く" : "澄んだ"}${wave}波が磨いた玉です。`,
      "song.line": (inst, feel, secs) => `${inst ? `${inst}で奏でる、` : ""}${feel ? `${feel}歌` : "歌詞のない歌"}${secs ? ` · ${secs}秒` : ""}`,
    },
    zh: {
      "title.sub": "刹那回响 · Echo of a Moment", "title.start": "开始",
      "back.home": "回到开头", "step.choose": "主题", "step.record": "录音", "step.bead": "珠子", "step.listen": "旋律", "step.mail": "贴纸", "step.qr": "二维码", "step.place": "放置",
      "intro.q": "2026年，在你记忆最深的地方，<br>沉着怎样的情绪？",
      "intro.l1": "再锋利的碎片，<br>被海浪久久翻滚，也会变成圆润的玻璃珠。",
      "intro.l2": "在海里需要几十年，<br>在这里，只需要你的声音二十秒钟。",
      "intro.ask": "在那些情绪旁边，有没有一句<br>还没说出口的话？",
      "intro.go": "我要把它投进这片海", "intro.skip": "直接开始",
      "intro.left": ["点选三个留在心底最深处的情绪，把它们捞上来", "再捞起两个", "捞起最后一个"],
      "choose.h": "你想留下哪段记忆？",
      "choose.claude": "为了写一句陪伴你的歌的话，只有你所说内容的文字会发送给 Claude（Anthropic）。声音不会被发送。",
      "back.rechoose": "重新选择", "prompt.other": "换一句",
      "prompt.okSentence": "就用这句", "prompt.okWord": "就用这个词",
      "back.rerecord": "重新录音",
      "result.aria": "海玻璃珠",
      "result.return": "你的声音已回到大海。<br>留下的，只有海浪刻下的纹理。", "result.erased": "你的录音在分析结束后就立刻删除了。",
      "result.default": "你的海玻璃珠", "result.colorLabel": "珠子颜色 · ",
      "result.grain": "细看海浪刻下的纹理",
      "result.note": "珠子的颜色由声音和话语决定，而不是情绪。",
      "pick.h": "请从陈列架上拿起一颗这个颜色的珠子",
      "pick.sub": "请拿着<b id=\"pick-rec\"></b>珠子继续。",
      "pick.aria": "你拿起的珠子的颜色",
      "btn.next": "珠子拿好了 · 听我的旋律",
      "progress": "<span id=\"elapsed\">0.0</span>秒 <span class=\"muted\">/ <span id=\"total\">5</span>秒</span>",
      "listen.back": "再看一次珠子", "listen.h": "专属于我的旋律", "listen.lead": "这是你的珠子发出的回响。", "listen.made": "这是用你声音的节奏与起伏、话语里的心意谱成的歌。",
      "listen.aria": "我的珠子之歌", "reply.from": "刹那回响，致你", "listen.wave": "从点击的位置开始播放",
      "play.pause": "暂停", "play.again": "再听一次",
      "listen.note": "把珠子放在沙子上，它会与其他回响一起响起。",
      "place.back": "再听一次旋律",
      "place.h": "现在请亲手把珠子放在海滩（沙子上）<br>你喜欢的位置",
      "place.sub": "放得越靠左，就越早响起。<br>后墙亮起同色的光时，就开始一同响起。",
      "place.waiting": "正在等待你的珠子…", "place.waitCam": "正在等待你的珠子…（请检查摄像头连接）",
      "place.placed": "你的回响已与其他回响化为和声",
      "place.countPlaced": (n) => `此刻，这片海里有${n}个回响正一同响起`,
      "place.countWait": (n) => `此刻，这片海里有${n}个回响正在等你`,
      "btn.toMail": "领取二维码贴纸", "btn.skipPrint": "不打印，继续", "place.bye": "稍后将回到开始画面",
      "mail.back": "返回", "mail.h": "像漂流瓶里的信一样带回家吧",
      "mail.sub": "扫描二维码，就能再次听到你的珠子与旋律。不包含姓名或联系方式。",
      "remote.start": "开始录音", "remote.stop": "说完了", "remote.note": "保存这个页面地址，随时都能再听。", "remote.mic": "无法使用麦克风。请在浏览器中允许麦克风。", "remote.busy": "发送中…", "remote.open": "打开我的页面 ↗", "remote.done": "回到开始",
      "btn.toQr": "领取二维码", "qr.h": "请用手机相机扫描二维码", "qr.sub": "像漂流瓶里的信一样，随时再次听到你的珠子与旋律。不包含姓名或联系方式。", "qr.aria": "通往我的珠子之歌的二维码", "qr.note": "只要能上网，在哪里都能打开。", "qr.noteLan": "目前只能在与这台电脑相同的 Wi-Fi 下打开。", "btn.qrDone": "扫好了 · 去放珠子",
      "mail.paper": "打印纸预览", "mail.qrNote": "二维码需连接与这台笔记本电脑相同的 Wi-Fi 才能打开。",
      "btn.print": "打印二维码贴纸", "btn.printStart": "打印", "btn.printAgain": "重新打印", "btn.finish": "结束",
      "printing": "打印中…", "printDone": "贴纸打印好了",
      "printDoneSub": "今天说出口的那句话，已不再锋利。<br>在大海之外，也请好好的。",
      "conn": "连接中…", "devhint": "开发用：空格键 = 按钮",
      "status.armed": "按下按钮即开始录音", "hint.armed": "按一下按钮开始录音，再按一下就会停止。\n最多可以说20秒。",
      "status.recording": "正在聆听", "hint.recording": "说完后，请再按一次按钮结束录音。",
      "status.processing": "海浪正在打磨你的碎片", "status.done": "你的海玻璃珠",
      "err.conn": "与程序的连接已断开，请稍后再试。", "err.record": "未能录音。",
      "hint.retry": "请稍后再按一次按钮", "err.color": "未能更改颜色。",
      "err.qr": "未能生成二维码。", "err.print": "未能打印。",
      "err.arm": "现在无法选择，请稍后再试。", "err.rearm": "现在无法重新录音，请稍后再试。",
      "conn.lost": "与程序的连接已断开 — 正在重新连接…", "conn.mock": " · 测试麦克风",
      "song.loadFail": "未能载入歌曲", "themes": (list) => `故事里的元素 · ${list.join(" · ")}`, "rec": "推荐",
      "label.listen": "听我的歌", "label.from": "刹那回响，致你", "label.myWord": "我的词语",
      "label.tail": "刹那会过去，回响会留下",
      "shard.title": (deep, color) => `${deep ? "深海" : "浅滩"}的${color}色珠子`,
      "shard.line": (deep, wave) => `由${deep ? "沉稳" : "清澈"}而${wave}的海浪打磨而成的珠子。`,
      "song.line": (inst, feel, secs) => `${inst ? `用${inst}演奏的` : ""}${feel ? `${feel}歌` : "没有歌词的歌"}${secs ? ` · ${secs}秒` : ""}`,
    },
  };

  // ---------------------------------------------------------------- 이름표: 서버·설정에서 오는 한국어 → 각 언어 [en, ja, zh]
  const NAMES = {
    color: {
      "파랑": ["Blue", "青", "蓝"], "보라": ["Purple", "紫", "紫"], "초록": ["Green", "緑", "绿"], "주황": ["Orange", "オレンジ", "橙"],
      "빨강": ["Red", "赤", "红"], "하늘": ["Sky blue", "空色", "天蓝"], "청록": ["Teal", "青緑", "青绿"], "연두": ["Lime", "黄緑", "嫩绿"],
      "노랑": ["Yellow", "黄", "黄"], "분홍": ["Pink", "ピンク", "粉"],
    },
    category: {
      "내가 들은 가장 인상 깊은 말": ["The most memorable words I've ever heard", "いままで聞いた中で、いちばん心に残った言葉", "我听过的最难忘的一句话"],
      "가장 기억하고 싶은 순간": ["The moment I most want to remember", "いちばん覚えておきたい瞬間", "最想记住的瞬间"],
      "미래의 나에게 하고 싶은 말": ["What I want to say to my future self", "未来の自分に伝えたいこと", "想对未来的自己说的话"],
    },
    theme: {
      "바다·물": ["Sea · Water", "海・水", "海·水"], "하늘·밤": ["Sky · Night", "空・夜", "天空·夜晚"],
      "자연·식물": ["Nature · Plants", "自然・植物", "自然·植物"], "해·여름": ["Sun · Summer", "太陽・夏", "阳光·夏天"],
      "겨울·처음": ["Winter · Beginnings", "冬・はじまり", "冬天·初次"], "가족·사람": ["Family · People", "家族・人", "家人·人"],
      "집·일상": ["Home · Everyday", "家・日常", "家·日常"], "고마움·다짐": ["Gratitude · Promises", "感謝・誓い", "感谢·决心"],
    },
    feature: {
      "음높이 변화": ["Pitch range", "声の抑揚", "音高变化"], "말 속도": ["Speaking pace", "話す速さ", "语速"],
      "음절 길이": ["Syllable length", "音節の長さ", "音节长度"], "강세 차이": ["Emphasis", "強弱の差", "重音差异"],
      "음색 밝기": ["Tone brightness", "声の明るさ", "音色明亮度"],
    },
    featureWord: {
      "잔잔함": ["Gentle", "穏やか", "平缓"], "보통": ["Medium", "ふつう", "适中"], "큼": ["Wide", "大きい", "大"],
      "느림": ["Slow", "ゆっくり", "慢"], "빠름": ["Fast", "速い", "快"], "짧음": ["Short", "短い", "短"], "김": ["Long", "長い", "长"],
      "고름": ["Even", "均一", "均匀"], "뚜렷함": ["Strong", "はっきり", "明显"], "어두움": ["Dark", "暗い", "暗"], "밝음": ["Bright", "明るい", "明亮"],
    },
    instrument: {
      "피아노": ["piano", "ピアノ", "钢琴"], "통기타": ["acoustic guitar", "アコースティックギター", "木吉他"], "바이올린": ["violin", "バイオリン", "小提琴"],
      "첼로": ["cello", "チェロ", "大提琴"], "베이스": ["bass", "ベース", "贝斯"], "일렉트릭 피아노": ["electric piano", "エレクトリックピアノ", "电钢琴"],
      "플루트": ["flute", "フルート", "长笛"], "마림바": ["marimba", "マリンバ", "马林巴"], "하프": ["harp", "ハープ", "竖琴"], "드럼": ["drums", "ドラム", "鼓"],
    },
    // 노래 분위기 (som/emotion.py VALENCE_WORDS · AROUSAL_WORDS)
    valence: { "아련하고": ["wistful", "切なく", "伤感而"], "담담하고": ["calm", "淡々と", "淡然而"], "밝고": ["bright", "明るく", "明朗而"] },
    arousal: { "잔잔한": ["gentle", "穏やかな", "平缓的"], "부드럽게 흐르는": ["softly flowing", "やわらかく流れる", "轻柔流淌的"], "반짝이는": ["sparkling", "きらめく", "闪亮的"] },
    wave: {
      "잔잔한": ["calm", "穏やかな", "平静"], "고요히 흔들리는": ["gently swaying", "静かに揺れる", "轻轻摇曳"], "출렁이는": ["rolling", "うねる", "起伏"],
      "일렁이는": ["shimmering", "ゆらめく", "荡漾"], "넘실대는": ["surging", "満ちあふれる", "汹涌"],
    },
    // 감정 건지기 낱말 (app.js INTRO_WORDS)
    emotion: {
      "설렘": ["Excitement", "ときめき", "心动"], "행복": ["Happiness", "幸せ", "幸福"], "그리움": ["Longing", "恋しさ", "思念"],
      "미련": ["Lingering", "未練", "留恋"], "무기력": ["Listlessness", "無気力", "无力感"], "불안": ["Anxiety", "不安", "不安"],
      "후련함": ["Release", "すっきり", "释然"], "뿌듯함": ["Pride", "誇らしさ", "自豪"], "외로움": ["Loneliness", "孤独", "孤独"],
      "고마움": ["Gratitude", "感謝", "感激"], "서운함": ["Hurt", "やるせなさ", "失落"], "평온": ["Calm", "穏やかさ", "平静"],
      "기대": ["Anticipation", "期待", "期待"], "아쉬움": ["Wistfulness", "名残惜しさ", "遗憾"], "지침": ["Exhaustion", "疲れ", "疲惫"],
      "용기": ["Courage", "勇気", "勇气"], "안도": ["Relief", "安堵", "安心"], "두려움": ["Fear", "恐れ", "恐惧"],
      "벅참": ["Elation", "胸いっぱい", "激动"], "막막함": ["Uncertainty", "途方に暮れる", "迷茫"], "부끄러움": ["Embarrassment", "恥ずかしさ", "害羞"],
      "억울함": ["Resentment", "悔しさ", "委屈"], "다정함": ["Tenderness", "優しさ", "温柔"], "기쁨": ["Joy", "喜び", "喜悦"],
      "슬픔": ["Sadness", "悲しみ", "悲伤"], "쓸쓸함": ["Melancholy", "物寂しさ", "落寞"], "허무함": ["Emptiness", "虚しさ", "空虚"],
      "초조함": ["Restlessness", "焦り", "焦虑"], "감동": ["Being moved", "感動", "感动"], "짜릿함": ["Thrill", "スリル", "兴奋"],
      "홀가분함": ["Lightness", "身軽さ", "轻松"], "자신감": ["Confidence", "自信", "自信"], "혼란": ["Confusion", "混乱", "混乱"],
    },
    // 구슬 둘레 빛의 정서 이름 (bead3d.js EMOTION_AURA 키)
    mood: {
      "기쁨": ["joy", "喜び", "喜悦"], "고마움·사랑": ["gratitude · love", "感謝・愛", "感谢·爱"], "평온": ["calm", "穏やかさ", "平静"],
      "희망·다짐": ["hope · resolve", "希望・決意", "希望·决心"], "그리움": ["longing", "恋しさ", "思念"], "슬픔": ["sadness", "悲しみ", "悲伤"],
      "미안함": ["remorse", "申し訳なさ", "歉意"], "걱정·두려움": ["worry · fear", "心配・恐れ", "担忧·恐惧"], "속상함": ["hurt", "悔しさ", "难过"],
    },
    motif: {
      cat: ["a cat", "猫", "猫"], dog: ["a puppy", "子犬", "小狗"], butterfly: ["a butterfly", "蝶", "蝴蝶"], fish: ["a fish", "魚", "鱼"],
      bird: ["a flying bird", "飛ぶ鳥", "飞鸟"], cake: ["a birthday cake", "誕生日ケーキ", "生日蛋糕"], music: ["musical notes", "音符", "音符"],
      plane: ["a paper plane", "紙飛行機", "纸飞机"], rain: ["clouds and raindrops", "雲と雨粒", "云和雨滴"], snow: ["a snowflake", "雪の結晶", "雪花"],
      star: ["a star", "星", "星星"], moon: ["the moon and stars", "月と星", "月亮和星星"], sun: ["sunbeams", "陽ざし", "阳光"],
      flower: ["a flower", "花", "花"], dandelion: ["a dandelion in the wind", "風に舞うたんぽぽ", "随风飘散的蒲公英"], letter: ["a letter", "手紙", "信"],
      galaxy: ["a galaxy", "銀河", "银河"], shell: ["a seashell", "巻き貝", "海螺"], feather: ["a feather", "羽根", "羽毛"],
      mountain: ["mountains and the moon", "山と月", "山与月"], tree: ["a tree", "木", "树"], leaf: ["a leaf", "木の葉", "树叶"],
      wave: ["layered waves", "重なる波", "层层波浪"], lotus: ["a lotus", "蓮の花", "莲花"], heart: ["a heart", "ハート", "爱心"],
      house: ["a home", "家", "家"], abstract: ["a pattern drawn by your voice", "声で描いた模様", "用声音描绘的花纹"],
    },
    aura: {
      sparkle: ["sparkling light", "きらめく光", "闪烁的光"], glow: ["a warm, lingering glow", "あたたかく包む光", "温暖萦绕的光"],
      ripple: ["gentle ripples", "穏やかな波紋", "平静的涟漪"], rise: ["rising light", "立ちのぼる光", "向上升起的光"],
      orbit: ["circling shooting stars", "巡る流れ星", "环绕的流星"], fall: ["slowly falling droplets", "ゆっくり落ちるしずく", "缓缓落下的水滴"],
      swirl: ["a swirl", "渦", "漩涡"], dust: ["quiet specks of light", "静かな光の粒", "静谧的光尘"],
    },
  };

  // 더한 언어: 화면 문구 · 이름표 (배열은 NAMES[종류] 의 한국어 키 순서 그대로 짝짓는다)
  const MORE_NAMES = {};
  for (const [l, m] of Object.entries(MORE)) {
    UI[l] = m.ui;
    MORE_NAMES[l] = {};
    for (const [kind, arr] of Object.entries(m.names || {})) {
      const keys = Object.keys(NAMES[kind] || {});
      if (keys.length !== arr.length) console.warn(`[i18n] ${l}.${kind}: ${arr.length}개 (한국어 ${keys.length}개)`);
      MORE_NAMES[l][kind] = Object.fromEntries(keys.map((k, i) => [k, arr[i] ?? k]));
    }
  }

  // 응원 한 마디 (설정의 [reply]·[cheer] 문장이 한국어로 왔을 때는 그대로 — 다른 언어를 고르면 서버가 그 언어로 보낸다)

  let lang = "ko";
  const koHtml = new Map();   // 처음 읽은 한국어 원문 (요소 → {html, attrs})
  const idx = (l) => ({ en: 0, ja: 1, zh: 2 })[l];

  function t(key, ...args) {
    const v = (UI[lang] && UI[lang][key] !== undefined) ? UI[lang][key] : UI.ko[key];
    if (typeof v === "function") return v(...args);
    if (v === undefined) return key;
    return v;
  }

  function name(kind, ko) {
    if (lang === "ko" || ko == null) return ko;
    if (MORE_NAMES[lang]) return (MORE_NAMES[lang][kind] && MORE_NAMES[lang][kind][ko]) || ko;
    const row = NAMES[kind] && NAMES[kind][ko];
    return row ? row[idx(lang)] : ko;
  }

  // 구슬 문양 설명 (bead3d.js info) — 한국어는 원래 문장, 다른 언어는 종류(kind)로 새로 쓴다
  function motifLine(i) {
    if (lang === "ko") return i.motifKind === "abstract"   // 부가 설명은 한 줄만 (목소리 결은 '파도가 새긴 결'에 따로 있음, 2026-12-10)
      ? "목소리의 높낮이와 빠르기로 그린 무늬"   // 덧붙임·마침표 없이 이 한 줄로 끝 (2026-12-10)
      : `${i.why} 그린 ${i.motif}${i.auraWhy ? ` · '${i.auraWhy}'의 ${i.aura}` : ""}.`;
    if (MORE[lang]) {
      const mn = MORE_NAMES[lang];
      return MORE[lang].motif({
        abstract: i.motifKind === "abstract", whyKind: i.whyKind, whyWord: i.whyWord,
        m: (mn.motif && mn.motif[i.motifKind]) || i.motif, a: (mn.aura && mn.aura[i.auraKind]) || i.aura,
        mood: i.auraWhy ? name("mood", i.auraWhy) : "", th: i.whyTheme ? name("theme", i.whyTheme).replace(/ · /g, MORE[lang].and || " & ") : "",
      });
    }
    const k = idx(lang), m = (NAMES.motif[i.motifKind] || [i.motif, i.motif, i.motif])[k];
    const a = (NAMES.aura[i.auraKind] || [i.aura, i.aura, i.aura])[k];
    const mood = i.auraWhy ? name("mood", i.auraWhy) : "";
    const th = i.whyTheme ? name("theme", i.whyTheme) : "";
    if (lang === "en") {
      const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
      const from = i.whyKind === "word" ? ` drawn from the word '${i.whyWord}'` : i.whyKind === "theme" ? ` drawn from your story of ${th}` : "";
      const head = i.motifKind === "abstract" ? "A pattern drawn from the rise and pace of your voice" : `${cap(m)}${from}`;
      const ring = mood ? ` · ${a} of ${mood}` : "";
      return `${head}${ring}.`;
    }
    if (lang === "ja") {
      const from = i.whyKind === "word" ? `「${i.whyWord}」という言葉から描いた` : i.whyKind === "theme" ? `「${th}」のお話から描いた` : "";
      const head = i.motifKind === "abstract" ? "声の高さと速さで描いた模様" : `${from}${m}`;
      const ring = mood ? ` · 「${mood}」の${a}` : "";
      return `${head}${ring}。`;
    }
    const from = i.whyKind === "word" ? `从“${i.whyWord}”这个词描绘的` : i.whyKind === "theme" ? `从“${th}”的故事描绘的` : "";
    const head = i.motifKind === "abstract" ? "用声音的高低与快慢描绘的花纹" : `${from}${m}`;
    const ring = mood ? ` · “${mood}”的${a}` : "";
    return `${head}${ring}。`;
  }

  // 노래 분위기 '아련하고 잔잔한' → 각 언어
  function feel(ko) {
    if (!ko || lang === "ko") return ko;
    const v = Object.keys(NAMES.valence).find((w) => ko.startsWith(w));
    const a = Object.keys(NAMES.arousal).find((w) => ko.endsWith(w));
    if (!v || !a) return "";
    if (MORE[lang]) return MORE[lang].feel(MORE_NAMES[lang].valence[v], MORE_NAMES[lang].arousal[a]);
    const k = idx(lang);
    if (lang === "en") return `${NAMES.valence[v][k]}, ${NAMES.arousal[a][k]}`;
    return `${NAMES.valence[v][k]}${NAMES.arousal[a][k]}`;
  }

  // '바이올린으로' → 악기 이름 (각 언어)
  function instrument(phrase) {
    if (!phrase) return "";
    if (lang === "ko") return phrase;
    const ko = phrase.replace(/(으로|로)$/, "");
    return name("instrument", ko);
  }

  // index.html 의 data-i18n (innerHTML) · data-i18n-attr="aria-label:키;title:키"
  function apply() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n], [data-i18n-attr]").forEach((el) => {
      if (!koHtml.has(el)) {
        const attrs = {};
        (el.dataset.i18nAttr || "").split(";").filter(Boolean).forEach((p) => { const [a] = p.split(":"); attrs[a] = el.getAttribute(a); });
        koHtml.set(el, { html: el.innerHTML, attrs });
      }
      const orig = koHtml.get(el);
      const key = el.dataset.i18n;
      if (key) {
        const v = lang === "ko" ? null : UI[lang][key];
        // 안에 id 가 있는 요소(경과 시간 등)는 현재 값을 지켜서 옮긴다
        const keep = {};
        el.querySelectorAll("[id]").forEach((c) => { keep[c.id] = c.textContent; });
        el.innerHTML = typeof v === "string" ? v : orig.html;
        for (const [id, text] of Object.entries(keep)) { const c = el.querySelector(`#${id}`); if (c) c.textContent = text; }
      }
      (el.dataset.i18nAttr || "").split(";").filter(Boolean).forEach((p) => {
        const [a, k] = p.split(":");
        const v = lang === "ko" ? null : UI[lang][k];
        el.setAttribute(a, typeof v === "string" ? v : orig.attrs[a]);
      });
    });
    document.querySelectorAll(".lang-pick button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === lang)));
  }

  const listeners = [];
  function setLang(next) {
    lang = LANGS.includes(next) ? next : "ko";
    apply();
    listeners.forEach((fn) => fn(lang));
  }

  window.I18N = {
    LANGS, LANG_NAMES, t, name, motifLine, feel, instrument, setLang, apply,
    get lang() { return lang; },
    onChange(fn) { listeners.push(fn); },
  };
})();
