// 찰나의 울림 — 화면 제어. 공모전판/과제전판 한 파일 (서버 --site 로 고름 → config.site)
// 녹음과 버튼은 파이썬 서버(som/web.py)가 맡고, 이 스크립트는 /api/events 로 받은 단계를 화면에 그린다.
// 외부 참여 (/remote, 2026-12-09): 이 화면을 연 기기의 마이크로 녹음해 /api/remote/record 로 보내고,
// 서버 단계(SSE) 대신 이 화면 안에서 단계를 직접 그린다. 전시장 참여와 섞이지 않는다.
"use strict";

const $ = (id) => document.getElementById(id);
const screens = { title: $("screen-title"), intro: $("screen-intro"), choose: $("screen-choose"), prompt: $("screen-prompt"), record: $("screen-record"),
                  listen: $("screen-listen"), place: $("screen-place"), mail: $("screen-mail"), qr: $("screen-qr") };
const AFTER_RESULT = ["listen", "mail", "qr", "place"];   // 결과 뒤 화면들: 음율 → (공모전) 스티커 프린트 / (과제전) 화면 QR → 구슬 올리기 (서버 단계는 계속 done)
const recordScreen = screens.record;
// 외부 참여: 서버의 /remote 주소, 또는 서버 없는 브라우저판 (static-shim.js 가 SOM_STATIC 을 켬)
const REMOTE = window.SOM_STATIC === true || location.pathname.replace(/\/+$/, "") === "/remote";

let config = { categories: [], record_s: 5, dev_button: false };
let currentScreen = "title";
let phase = "title";
let mailTrackId = null;   // 이메일 양식이 어떤 노래의 것인지 (새 결과가 오면 양식을 비움)
let freshPage = true;     // 이 화면을 막 열었음 — 앞사람이 남긴 단계(결과·버튼 대기)로 건너뛰지 않고 첫 화면부터
let recordCategory = null;   // 지금 고른 참여 방식 ('다시 녹음하기'에서 같은 방식으로 다시 버튼 대기)
let recordPrompt = "";       // 화면에 보여 준 문장 / 고른 단어

// 참여 방식 3가지 (서버 [web] categories 와 같은 이름) — 지원신청서 2026-11-23
const MODES = {
  "문장 말하기": { desc: "화면에 나오는 문장을 내 목소리로 읽어요.", hint: "화면의 문장을 천천히 소리 내어 읽어 주세요.", ask: "이 문장을 소리 내어 읽어 주세요" },
  "단어 말하기": { desc: "지금 떠오르는 단어 하나를 말해요.", hint: "지금 떠오르는 단어 하나를 말해 주세요.", ask: "" },
  "단어 고르기": { desc: "여러 단어 중 하나를 골라 소리 내어 말해요.", hint: "고른 단어를 소리 내어 말해 주세요.", ask: "마음에 닿는 단어 하나를 골라 주세요" },
};

// 화면 문구는 i18n.js (I18N.t) — 한국어 기본, 첫 화면 오른쪽 위에서 English · 日本語 · 中文
const t = (key, ...args) => window.I18N.t(key, ...args);
const tn = (kind, ko) => window.I18N.name(kind, ko);
const TEXT = {
  armed:      { status: "status.armed", hint: "hint.armed" },
  opening:    { status: "status.armed", hint: "hint.armed" },
  recording:  { status: "status.recording", hint: "hint.recording" },
  processing: { status: "status.processing", hint: "" },
  done:       { status: "status.done", hint: "" },
};

function show(name) {
  currentScreen = name;
  document.body.dataset.screen = name;   // 배경(ambient.js) 세기
  if (name === "listen") startListen(); else stopListen();
  if (name === "place") startPlace(); else stopPlace();
  if (name === "intro") startIntro(); else stopIntro();
  for (const [key, el] of Object.entries(screens)) el.classList.toggle("active", key === name);
  updateBgm();
}

async function postJson(path, body) {
  if (REMOTE) { const r = remoteApi(path, body); if (r) return r; }
  let res;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
  } catch (_) {   // 서버가 꺼졌거나 다시 켜지는 중 — 버튼이 눌린 채 멈추지 않게 실패로 돌려준다
    return { ok: false, data: { error: t("err.conn") } };
  }
  let data = {};
  try { data = await res.json(); } catch (_) { /* 본문 없음 */ }
  return { ok: res.ok, data };
}

async function post(path, body) {
  return (await postJson(path, body)).ok;
}

function setProgress(elapsed, total) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, elapsed / total)) : 0;
  $("progress-fill").style.width = `${(ratio * 100).toFixed(2)}%`;
  $("elapsed").textContent = Math.min(elapsed, total).toFixed(1);
  $("progress").setAttribute("aria-valuenow", elapsed.toFixed(1));
}

function renderPhase(ev) {
  const first = freshPage;
  freshPage = false;
  const prevPhase = phase;
  phase = ev.phase;
  recordScreen.dataset.phase = phase;
  // 녹음이 끝나는 순간: 던진 한 마디가 바다에 닿는다 — 퐁당 소리와 화면 가운데의 큰 물결 (마이크가 닫힌 뒤라 녹음에 섞이지 않음)
  if (!first && phase === "processing" && ["opening", "recording"].includes(prevPhase)) splash();

  // 막 연 화면: 누군가 녹음 중이 아니면 첫 화면에서 시작한다. 앞사람이 '마치기'를 누르지 않고 떠났어도
  // 그 사람의 결과나 버튼 대기 화면이 다음 사람에게 뜨지 않게. 버튼 대기는 풀어 두어 엉뚱한 녹음을 막는다.
  if (first && !["opening", "recording", "processing"].includes(phase)) {
    if (phase === "armed" || phase === "error") post("/api/disarm");
    show("title");
    return;
  }

  if (phase === "title") {
    if (["record", ...AFTER_RESULT].includes(currentScreen)) show("title");
    return;
  }
  if (AFTER_RESULT.includes(currentScreen) && phase === "done") return;  // 결과 뒤 화면들은 그대로
  show("record");
  recordCategory = ev.category || null;
  recordPrompt = ev.prompt || "";
  $("record-category").textContent = tn("category", ev.category || "");
  $("record-prompt").hidden = !recordPrompt;
  $("record-prompt").textContent = recordPrompt && ev.category === "문장 말하기" ? `“${recordPrompt}”` : recordPrompt;
  $("total").textContent = String(ev.record_s);
  $("progress").setAttribute("aria-valuemax", String(ev.record_s));

  if (phase === "error") {
    $("record-status").textContent = (window.I18N.lang === "ko" && ev.message) || t("err.record");
    $("record-hint").textContent = t("hint.retry");
  } else {
    const k = TEXT[phase] || TEXT.armed;
    $("record-status").textContent = k.status ? t(k.status) : "";
    $("record-hint").textContent = (["armed", "opening"].includes(phase) && window.I18N.lang === "ko" && MODES[ev.category]?.hint) || (k.hint ? t(k.hint) : "");
  }

  const bead = phase === "done" ? ev.bead : null;
  $("result").hidden = !bead;
  recordScreen.classList.toggle("has-result", Boolean(bead));
  if (bead) {
    renderBead(bead, ev);
    if (ev.track_id === mailTrackId && ev.reply_final) setReply(ev.track_id, ev.reply, true);   // 다시 연결됐을 때
    if (ev.track_id !== mailTrackId) {
      resetMail(ev);
      resetPlace();
      describeSong(ev);
      buildSwatches(ev);
      resetReply(ev);
      loadListen(ev);
      window.somAmbient?.add(bead.themes);   // 이야기에 담긴 낱말이 배경에 금빛으로 떠오름
    }
  }

  if (phase === "armed" || phase === "error") setProgress(0, ev.record_s);
  if (phase === "processing" || phase === "done") setProgress(ev.record_s, ev.record_s);

  const busy = ["opening", "recording", "processing"].includes(phase);
  if (REMOTE) updateRemoteButton();
  $("btn-rechoose").hidden = busy || phase === "done";
  $("btn-rerecord").hidden = phase !== "done";   // 기억구슬 화면: 같은 방식·문장으로 다시 녹음
  updateBgm();
}

// 3D 기억구슬 (web/bead3d.js): 투명한 유리 속에 말의 뜻·목소리로 만든 문양. WebGL 이 없으면 CSS 구슬 그대로
const beadView = { trackId: null, views: [] };

function mountBead3d(bead, ev, force = false) {
  if (!window.SomBead || (beadView.trackId === ev.track_id && !force)) return;
  beadView.views.forEach((v) => v.destroy());
  beadView.trackId = ev.track_id;
  const spec = { hex: bead.hex, levels: bead.levels, themes: bead.themes, emotions: ev.mood?.labels || [], sentence: ev.sentence || "" };
  if (force && beadView.look) spec.look = beadView.look;   // 색만 바꾸고 문양은 그대로
  const big = window.SomBead.mount($("bead"), spec);
  const small = window.SomBead.mount(document.querySelector("#screen-listen .bead-small"), spec, { small: true });
  const place = window.SomBead.mount($("place-bead"), spec, { small: true });
  beadView.views = [big, small, place].filter(Boolean);
  beadView.look = big ? big.look : null;
  beadView.spec = spec;
  const motif = $("bead-motif");
  motif.hidden = !big;
  if (big) {
    const i = big.info;
    motif.textContent = window.I18N.motifLine(i);
  }
}

function renderBead(bead, ev) {
  $("result").style.setProperty("--bead", bead.hex);
  screens.listen.style.setProperty("--bead", bead.hex);
  screens.place.style.setProperty("--bead", bead.hex);
  $("bead-color-name").textContent = tn("color", bead.name);
  showShard(bead.name);
  mountBead3d(bead, ev);
  const themes = bead.themes || [];
  $("themes").hidden = themes.length === 0;
  $("themes").textContent = themes.length ? t("themes", themes.map((x) => tn("theme", x))) : "";
  const dl = $("features");
  dl.innerHTML = "";
  for (const row of bead.rows) {
    const item = document.createElement("div");
    item.className = "feature";
    item.innerHTML = '<dt></dt><dd><span class="feature-bar"><span></span></span><span class="feature-word"></span></dd>';
    item.querySelector("dt").textContent = tn("feature", row.label);
    item.querySelector(".feature-word").textContent = tn("featureWord", row.word);
    item.querySelector(".feature-bar span").style.width = row.level == null ? "0%" : `${row.level * 100}%`;
    item.title = row.value;  // 마우스를 올리면 측정값
    dl.appendChild(item);
  }
}

// ---------- 바다유리 구슬 이름: 10색의 lightness(묵직함~맑음)는 바다의 깊이, warmth(움직임 5단계)는 물결의 세기
const WAVES = ["잔잔한", "고요히 흔들리는", "출렁이는", "일렁이는", "넘실대는"];

function shardInfo(name) {
  const c = (config.colors || []).find((g) => g.name === name);
  if (!c || c.lightness == null || c.warmth == null) return null;
  const deep = c.lightness < 0.55;
  const wave = WAVES[Math.max(0, Math.min(4, Math.round(c.warmth * 5 - 0.5)))];
  return { title: t("shard.title", deep, tn("color", name)), line: t("shard.line", deep, tn("wave", wave)) };
}

function showShard(name) {
  const info = shardInfo(name);
  $("bead-name").textContent = info ? info.title : t("status.done");
  $("bead-shard").hidden = !info;
  $("bead-shard").textContent = info ? info.line : "";
}

// ---------- 구슬 색: 목소리로 정해진 색 하나 (참여자가 고르지 않는다 — 2026-12-09). 진열 선반에서 이 색 구슬을 집는다.
// 웹캠이 이 색으로 내 구슬을 알아본다
const pick = { trackId: null, name: "", ev: null };

function buildSwatches(ev) {
  pick.trackId = ev.track_id;
  pick.ev = ev;
  pick.name = ev.bead?.name || ev.recommended || "";
  $("pick-rec").textContent = tn("color", pick.name);
  const box = $("swatches");
  box.innerHTML = "";
  const c = (config.colors || []).find((x) => x.name === pick.name);
  const hex = c?.hex || ev.bead?.hex;
  if (!hex) return;
  const chip = document.createElement("div");
  chip.className = "swatch fixed";
  chip.style.setProperty("--c", hex);
  chip.innerHTML = "<i></i><span></span>";
  chip.querySelector("span").textContent = tn("color", pick.name);
  box.appendChild(chip);
}

// ---------- 노래 소개
function describeSong(ev) {
  const moods = ev.mood?.labels || [];
  const line = t("song.line", window.I18N.instrument(ev.mood?.instrument_phrase), window.I18N.feel(ev.mood?.feel), ev.song_s ? ev.song_s.toFixed(1) : "");
  $("listen-song").textContent = line;
  $("listen-mood").hidden = true;   // 지원신청서: 감정을 판별하지 않는다 — 화면에는 단어·응원 문구·음율만
  $("listen-word").hidden = !ev.word;
  $("listen-word").textContent = ev.word ? `‘${ev.word}’` : "";
}

// ---------- 내 구슬 노래 듣기: 혼자 듣는 화면. 화면이 열리면 처음부터 한 번 재생한다.
// (이 화면에는 악보판이 없으므로 함께 흐르는 루프는 들리지 않는다)
const listen = { audio: $("listen-audio"), trackId: null, url: null, peaks: [], raf: 0, wantPlay: false };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function loadListen(ev) {
  stopListen();
  const id = ev.track_id;
  listen.trackId = id;
  listen.peaks = [];
  $("listen-play").disabled = true;
  $("listen-now").textContent = "0:00";
  $("listen-len").textContent = clock(ev.song_s || 0);
  fetch(`/api/tracks/${encodeURIComponent(id)}.wav`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .then((buf) => {
      if (listen.trackId !== id) return null;
      if (listen.url) URL.revokeObjectURL(listen.url);
      listen.url = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
      listen.audio.src = listen.url;
      $("listen-play").disabled = false;
      if (listen.wantPlay) playListen();
      return new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf.slice(0));
    })
    .then((data) => {
      if (!data || listen.trackId !== id) return;
      listen.peaks = peaksOf(data.getChannelData(0), 72);
      drawListen();
    })
    .catch(() => { if (listen.trackId === id) $("listen-song").textContent = t("song.loadFail"); });
}

function peaksOf(samples, n) {
  const step = Math.max(1, Math.floor(samples.length / n));
  const peaks = [];
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * step, end = Math.min(samples.length, j + step); j < end; j++) m = Math.max(m, Math.abs(samples[j]));
    peaks.push(m);
  }
  const top = Math.max(...peaks) || 1;
  return peaks.map((p) => p / top);
}

function playListen() {
  listen.wantPlay = false;
  listen.audio.currentTime = 0;
  listen.audio.play().catch(() => {});   // 자동 재생이 막히면 재생 버튼으로
}

function startListen() {
  requestAnimationFrame(drawListen);
  reply.openedAt = performance.now();
  scheduleReply();
  if (listen.audio.src && !$("listen-play").disabled) playListen(); else listen.wantPlay = true;
}

function stopListen() {
  clearTimeout(reply.timer);
  listen.wantPlay = false;
  listen.audio.pause();
  if (listen.audio.src) listen.audio.currentTime = 0;
}

function drawListen() {
  const canvas = $("listen-canvas");
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const css = getComputedStyle(screens.listen);
  const gold = css.getPropertyValue("--gold").trim() || "#c9a96b";
  const bead = css.getPropertyValue("--bead").trim() || gold;
  const dur = listen.audio.duration || 0;
  const at = dur ? listen.audio.currentTime / dur : 0;
  const gap = H / 6;   // 오선 다섯 줄
  ctx.strokeStyle = css.getPropertyValue("--wave-line").trim() || "rgba(201,169,107,0.22)";   // 밝은 화면: 옅은 파랑 (style.css)
  ctx.lineWidth = 1;
  for (let i = 1; i <= 5; i++) {
    ctx.beginPath(); ctx.moveTo(0, Math.round(i * gap) + 0.5); ctx.lineTo(W, Math.round(i * gap) + 0.5); ctx.stroke();
  }
  const n = listen.peaks.length;   // 파형: 들은 부분은 구슬 빛
  if (n) {
    const slot = W / n, bw = Math.max(1.5, slot * 0.45);
    for (let i = 0; i < n; i++) {
      const h = Math.max(2, listen.peaks[i] * (H - gap * 2));
      const played = (i + 0.5) / n <= at;
      ctx.shadowBlur = played ? 10 : 0;
      ctx.shadowColor = bead;
      ctx.fillStyle = played ? bead : (css.getPropertyValue("--wave-idle").trim() || "rgba(236,227,207,0.28)");
      ctx.fillRect(i * slot + (slot - bw) / 2, (H - h) / 2, bw, h);
    }
  }
  if (at > 0) {
    ctx.shadowBlur = 12; ctx.shadowColor = gold; ctx.fillStyle = gold;
    ctx.fillRect(at * W - 0.75, 2, 1.5, H - 4);
  }
  ctx.shadowBlur = 0;
}

function tickListen() {
  $("listen-now").textContent = clock(listen.audio.currentTime);
  drawListen();
  if (!listen.audio.paused) listen.raf = requestAnimationFrame(tickListen);
}

function initListen() {
  const a = listen.audio;
  $("listen-play").addEventListener("click", () => {
    if (a.paused) a.play().catch(() => {}); else a.pause();
  });
  $("listen-wave").addEventListener("click", (e) => {
    if (!a.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * a.duration;
    if (a.paused) a.play().catch(() => {});
    tickListen();
  });
  a.addEventListener("loadedmetadata", () => { $("listen-len").textContent = clock(a.duration); });
  a.addEventListener("play", () => {
    $("listen-play").classList.add("playing");
    $("listen-play").setAttribute("aria-label", t("play.pause"));
    cancelAnimationFrame(listen.raf);
    tickListen();
  });
  a.addEventListener("pause", () => {
    $("listen-play").classList.remove("playing");
    $("listen-play").setAttribute("aria-label", t("play.again"));
    tickListen();
  });
  a.addEventListener("ended", () => { a.currentTime = 0; tickListen(); });
  // 아두이노 소형 스피커도 개인 노래의 선율을 같은 자리에서 따라 내도록 서버에 알린다
  const tellSpeaker = (on) => post("/api/listen/melody", { track_id: listen.trackId, at: a.currentTime, on });
  a.addEventListener("playing", () => tellSpeaker(true));
  a.addEventListener("seeked", () => { if (!a.paused) tellSpeaker(true); });
  a.addEventListener("pause", () => tellSpeaker(false));
  a.addEventListener("ended", () => tellSpeaker(false));
  window.addEventListener("resize", drawListen);
}

// ---------- 한 마디: 참여자의 말에 건네는 공감·위로·응원 (서버: som/reply.py)
// 먼저 노트북 안 문장 모음의 줄이 오고, Claude 의 답이 오면 바뀐다(final). 노래 듣기 화면이 열리고 노래가 조금 흐른 뒤
// final 이 되었거나 reply_wait_s 가 지나면 한 줄씩 번지듯 나타난다. 한 번 나타난 뒤에는 바꾸지 않는다.
const reply = { trackId: null, text: "", final: false, shown: false, openedAt: 0, timer: 0 };

function resetReply(ev) {
  Object.assign(reply, { trackId: ev.track_id, text: ev.reply || "", final: Boolean(ev.reply_final), shown: false });
  clearTimeout(reply.timer);
  $("listen-reply").classList.remove("shown", "waiting");
  $("listen-reply").hidden = !ev.reply;
  $("reply-text").textContent = "";
}

function setReply(trackId, text, final) {
  if (trackId !== reply.trackId || reply.shown || !text) return;
  reply.text = text;
  reply.final = final;
  if (currentScreen === "listen") scheduleReply();
}

function scheduleReply() {
  if (!reply.text || reply.shown) return;
  clearTimeout(reply.timer);
  const opened = (performance.now() - reply.openedAt) / 1000;
  const wait = reply.final ? Math.max(0, 1.4 - opened)                        // 노래가 먼저 조금 흐르고
                           : Math.max(0, (config.reply_wait_s ?? 4) - opened);  // Claude 를 기다리다가
  $("listen-reply").classList.toggle("waiting", !reply.final);
  reply.timer = setTimeout(showReply, wait * 1000);
}

function showReply() {
  if (reply.shown || currentScreen !== "listen") return;
  reply.shown = true;
  const box = $("reply-text");
  box.textContent = "";
  for (const line of reply.text.split("\n")) {
    const span = document.createElement("span");
    span.textContent = line;
    box.appendChild(span);
  }
  $("listen-reply").classList.remove("waiting");
  $("listen-reply").classList.add("shown");
}

// ---------- 1-1. 가라앉은 감정들: 건져 올리면 날카로운 유리 조각이 둥근 유리구슬이 된다
// (실제 참여자의 말이 아니라 미리 써 둔 예시 문장 — 목소리와 말은 저장하지 않는다는 약속을 지킨다)
// 요즘의 나를 나타내는 감정 낱말. 건져 올리면 그 감정의 무늬(themes → 문양)와 빛(emotions → 둘레 빛), 색으로 유리구슬이 된다
const INTRO_WORDS = [
  { w: "설렘",   emo: "기쁨",        theme: "자연·식물", color: "분홍" },
  { w: "행복",   emo: "기쁨",        theme: "해·여름",   color: "노랑" },
  { w: "그리움", emo: "그리움",      theme: "하늘·밤",   color: "보라" },
  { w: "미련",   emo: "그리움",      theme: "바다·물",   color: "청록" },
  { w: "무기력", emo: "슬픔",        theme: "겨울·처음", color: "하늘" },
  { w: "불안",   emo: "걱정·두려움", theme: "바다·물",   color: "파랑" },
  { w: "후련함", emo: "평온",        theme: "바다·물",   color: "하늘" },
  { w: "뿌듯함", emo: "희망·다짐",   theme: "고마움·다짐", color: "주황" },
  { w: "외로움", emo: "그리움",      theme: "하늘·밤",   color: "파랑" },
  { w: "고마움", emo: "고마움·사랑", theme: "가족·사람", color: "빨강" },
  { w: "서운함", emo: "속상함",      theme: "가족·사람", color: "보라" },
  { w: "평온",   emo: "평온",        theme: "자연·식물", color: "연두" },
  { w: "기대",   emo: "희망·다짐",   theme: "해·여름",   color: "노랑" },
  { w: "아쉬움", emo: "그리움",      theme: "겨울·처음", color: "청록" },
  { w: "지침",   emo: "슬픔",        theme: "집·일상",   color: "초록" },
  { w: "용기",   emo: "희망·다짐",   theme: "해·여름",   color: "빨강" },
  { w: "안도",   emo: "평온",        theme: "집·일상",   color: "연두" },
  { w: "두려움", emo: "걱정·두려움", theme: "하늘·밤",   color: "파랑" },
  { w: "벅참",   emo: "기쁨",        theme: "해·여름",   color: "주황" },
  { w: "막막함", emo: "걱정·두려움", theme: "겨울·처음", color: "초록" },
  { w: "부끄러움", emo: "미안함",    theme: "자연·식물", color: "분홍" },
  { w: "억울함", emo: "속상함",      theme: "바다·물",   color: "빨강" },
  { w: "다정함", emo: "고마움·사랑", theme: "집·일상",   color: "주황" },
  { w: "기쁨",   emo: "기쁨",        theme: "해·여름",   color: "노랑" },
  { w: "슬픔",   emo: "슬픔",        theme: "바다·물",   color: "파랑" },
  { w: "쓸쓸함", emo: "그리움",      theme: "겨울·처음", color: "하늘" },
  { w: "허무함", emo: "슬픔",        theme: "하늘·밤",   color: "보라" },
  { w: "초조함", emo: "걱정·두려움", theme: "집·일상",   color: "주황" },
  { w: "감동",   emo: "고마움·사랑", theme: "자연·식물", color: "분홍" },
  { w: "짜릿함", emo: "기쁨",        theme: "해·여름",   color: "빨강" },
  { w: "홀가분함", emo: "평온",      theme: "바다·물",   color: "청록" },
  { w: "자신감", emo: "희망·다짐",   theme: "해·여름",   color: "주황" },
  { w: "혼란",   emo: "걱정·두려움", theme: "바다·물",   color: "보라" },
];
const INTRO_SLOTS = [[11, 56], [31, 54], [51, 57], [71, 55], [89, 57],
                     [21, 68], [42, 70], [62, 67], [82, 69],
                     [11, 81], [31, 83], [51, 80], [71, 82], [89, 80]];   // 화면 아래쪽 (가로 %, 세로 %)
const introLeft = (k) => t("intro.left")[k];   // 남은 개수 안내 (i18n.js)
const feelText = (f) => tn("emotion", f.w);   // 감정 낱말 (고른 언어로 보여 줌, 구슬 문양은 한국어 낱말로 정해 같은 감정 = 같은 구슬)
const INTRO_NEED = 3;                                                            // 세 개를 건지면 이야기가 이어진다
const intro = { found: 0, timers: [], beads: [] };

// 깨진 유리 모양 (모서리 6개의 날카로운 다각형)과 둥근 모양을 같은 점 24개로 — clip-path 가 한 모양에서 다른 모양으로 흐르듯 바뀐다
function shardShapes() {
  const N = 25, per = 5, a0 = Math.random() * 360;   // 모서리 5개, 길이가 들쭉날쭉한 깨진 유리
  const corners = Array.from({ length: N / per }, (_, i) => {
    const a = (a0 + i * 72 + (Math.random() - 0.5) * 50) * Math.PI / 180, r = i % 2 ? 22 + Math.random() * 14 : 42 + Math.random() * 8;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  });
  const jag = [], round = [];
  for (let j = 0; j < N; j++) {
    const c = corners[Math.floor(j / per)], d = corners[(Math.floor(j / per) + 1) % corners.length], k = (j % per) / per;
    jag.push(`${(c[0] + (d[0] - c[0]) * k).toFixed(1)}% ${(c[1] + (d[1] - c[1]) * k).toFixed(1)}%`);
    const a = (a0 + j * (360 / N)) * Math.PI / 180;
    round.push(`${(50 + 48 * Math.cos(a)).toFixed(1)}% ${(50 + 48 * Math.sin(a)).toFixed(1)}%`);
  }
  return { jag: `polygon(${jag.join(", ")})`, round: `polygon(${round.join(", ")})` };
}

function startIntro() {
  stopIntro();
  intro.found = 0;
  const sea = $("intro-sea");
  sea.innerHTML = "";
  $("intro-sub").textContent = introLeft(0);
  $("intro-hint").classList.remove("gone");
  $("intro-message").hidden = true;
  $("btn-intro-skip").hidden = false;
  const shuffled = [...INTRO_WORDS].sort(() => Math.random() - 0.5);
  const words = shuffled.slice(0, INTRO_SLOTS.length);
  window.somAmbient?.setPool(shuffled.slice(INTRO_SLOTS.length).map(feelText), INTRO_SLOTS);   // 배경에 떠다니는 글자도 남은 감정들로
  words.forEach((f, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sunk";
    b.textContent = feelText(f);
    b._feel = f;
    b.style.left = `${INTRO_SLOTS[i][0]}%`;
    b.style.top = `${INTRO_SLOTS[i][1]}%`;
    b.style.setProperty("--sway", `${(5 + Math.random() * 4).toFixed(1)}s`);
    b.style.animationDelay = `${(-Math.random() * 8).toFixed(1)}s`;
    b.addEventListener("click", () => rescueWord(b));
    sea.append(b);
  });
}

function stopIntro() {
  window.somAmbient?.setPool(null);   // 배경 글자를 평소대로 (startIntro 가 곧바로 감정으로 다시 채운다)
  intro.timers.forEach(clearTimeout);
  intro.timers = [];
  intro.beads.forEach((v) => v.destroy());   // 3D 구슬(WebGL)을 정리한다
  intro.beads = [];
}

// 배경에 떠다니는 감정 글자도 건질 수 있다: 누른 자리의 글자를 배경에서 꺼내 같은 방식으로 떠올린다
function initIntroBackground() {
  const sea = $("intro-sea");
  sea.addEventListener("click", (e) => {
    if (e.target !== sea || intro.found >= INTRO_NEED) return;
    const got = window.somAmbient?.hit(e.clientX, e.clientY);
    if (!got) return;
    const f = INTRO_WORDS.find((x) => feelText(x) === got.text);
    if (!f) return;
    const b = document.createElement("button");   // 배경 글자 자리에 같은 낱말을 잠깐 세워 두고 떠오르게
    b.type = "button";
    b.className = "sunk from-bg";
    b.textContent = feelText(f);
    b._feel = f;
    b.style.left = `${(got.x / window.innerWidth) * 100}%`;
    b.style.top = `${(got.y / window.innerHeight) * 100}%`;
    b.style.fontSize = `${got.size}px`;
    sea.append(b);
    requestAnimationFrame(() => rescueWord(b));
  });
  sea.addEventListener("mousemove", (e) => {
    sea.style.cursor = e.target === sea && intro.found < INTRO_NEED && window.somAmbient?.hit(e.clientX, e.clientY, true) ? "pointer" : "";
  });
}

function rescueWord(b) {
  if (intro.found >= INTRO_NEED || b.classList.contains("rising")) return;
  const k = intro.found++;
  const later = (ms, f) => intro.timers.push(setTimeout(f, ms));
  b.classList.add("rising");   // 말이 물 위로 떠오르며 사라지고
  const f = b._feel || {};
  const named = (config.colors || []).find((c) => c.name === f.color);
  const colors = (config.colors || []).map((c) => c.hex);
  const hex = named ? named.hex : colors.length ? colors[Math.floor(Math.random() * colors.length)] : "#5cc3f0";
  const shard = document.createElement("div");
  const { jag, round } = shardShapes();
  shard.className = "shard";
  shard.style.left = b.style.left;
  shard.style.top = b.style.top;
  shard.style.setProperty("--c", hex);
  shard.style.setProperty("--jag", jag);
  shard.style.setProperty("--round", round);
  shard.innerHTML = '<i></i><div class="shard-bead"></div>';
  $("intro-sea").append(shard);
  const shelfX = 38 + k * 12;
  $("intro-sub").textContent = introLeft(Math.min(k + 1, 2));
  later(30, () => shard.classList.add("show"));                 // 그 자리에 날카로운 유리 조각이 나타나
  later(800, () => shard.classList.add("round"));               // 파도에 굴려지며 둥글게 다듬어지고
  later(1100, () => { shard.style.left = `${shelfX}%`; shard.style.top = "38%"; });   // 위로 떠오르며 (질문 아래에 모인다)
  later(2000, () => {                                           // 그 감정의 무늬가 새겨진 유리구슬이 된다
    const view = window.SomBead && window.SomBead.mount(shard.querySelector(".shard-bead"),
      { hex, levels: {}, themes: f.theme ? [f.theme] : [], emotions: f.emo ? [f.emo] : [], sentence: f.w || "" }, { small: true });
    if (view) intro.beads.push(view);
    shard.classList.add("glass");
  });
  later(3000, () => {                                           // 구슬 아래에 건져 올린 감정
    const word = document.createElement("p");
    word.className = "shard-word";
    word.textContent = f.w ? feelText(f) : "";
    word.style.left = `${shelfX}%`;
    word.style.top = "calc(38% + 56px)";
    $("intro-sea").append(word);
    shard._word = word;
  });
  if (intro.found < INTRO_NEED) return;
  later(1800, () => {
    $("intro-hint").classList.add("gone");
    window.somAmbient?.calm();   // 배경 감정 글자도 뒤로 물러난다
    document.querySelectorAll("#intro-sea .sunk:not(.rising)").forEach((w) => w.classList.add("sinking"));
  });
  later(3300, () => {   // 세 구슬이 감정 이름과 함께 위로 떠올라 다음 이야기에 자리를 내어 준다
    document.querySelectorAll("#intro-sea .shard").forEach((sh) => {
      sh.style.top = "17%";
      if (sh._word) sh._word.style.top = "calc(17% + 56px)";
    });
  });
  later(4300, () => { $("intro-message").hidden = false; $("btn-intro-skip").hidden = true; });
}

// ---------- 모래 위에 구슬 놓기: 실물 구슬을 놓으면 웹캠이 알아본다. 이 화면은 안내와 '놓였어요' 표시만 한다.
// (돌아가는 악보판과 루프 소리는 제작자 화면 /studio 에서 — 참여 화면은 소리를 켜지 않는다)
// 구슬이 인식되면 잠시 '화음이 되었어요'를 보여 준 뒤 저절로 첫 화면으로 돌아간다 (다음 사람을 위해)
const PLACE_HOME_MS = 5000;
const place = { timer: 0, placed: false, homeTimer: 0 };

// 해변에서 함께 울리는 다른 구슬들: 내 구슬 둘레에 작은 구슬로 놓이고, 각자 물결을 내며 겹쳐 울린다 (2026-12-10)
function drawEnsemble(hexes) {
  const box = $("place-ensemble");
  if (!box) return;
  const shown = hexes.slice(0, 12);
  const key = shown.join(",");
  if (box.dataset.key === key) return;   // 같은 구성이면 다시 그리지 않음 (물결이 끊기지 않게)
  box.dataset.key = key;
  box.querySelectorAll(".mate").forEach((m) => m.remove());
  shown.forEach((hex, i) => {
    const a = (i / Math.max(shown.length, 1)) * Math.PI * 2 - Math.PI / 2 + (i % 2 ? 0.18 : -0.12);
    const r = 40 + (i % 3) * 5;   // 반지름(%) — 고르게 둘러싸되 조금씩 들쭉날쭉
    const m = document.createElement("i");
    m.className = "mate";
    m.style.setProperty("--c", /^#[0-9a-f]{6}$/i.test(hex || "") ? hex : "#9fd8c8");
    m.style.left = `${50 + Math.cos(a) * r}%`;
    m.style.top = `${50 + Math.sin(a) * r * 1.05}%`;
    m.style.animationDelay = `${(-i * 0.9).toFixed(1)}s`;
    box.append(m);
  });
}

function resetPlace() {
  place.placed = false;
  clearTimeout(place.homeTimer);
  $("place-bye").hidden = true;
  $("place-state").textContent = t("place.waiting");
  $("place-state").classList.remove("placed");
  $("place-count").hidden = true;
  drawEnsemble([]);
}

function startPlace() {
  stopPlace();
  resetPlace();
  pollPlace();
}

function stopPlace() {
  clearTimeout(place.timer);
  clearTimeout(place.homeTimer);
}

async function pollPlace() {
  clearTimeout(place.timer);
  try {
    const st = await (await fetch("/api/tray/state")).json();
    const mine = st.tracks.find((t) => t.id === mailTrackId);
    const placed = Boolean(mine && mine.state !== "pending");
    if (placed !== place.placed) {
      place.placed = placed;
      $("place-state").textContent = placed ? t("place.placed") : t("place.waiting");
      $("place-state").classList.toggle("placed", placed);
      if (placed) {   // 트레이판에 내 구슬이 인식됨 → 잠시 뒤 처음 화면으로
        $("place-bye").hidden = false;
        clearTimeout(place.homeTimer);
        place.homeTimer = setTimeout(() => { if (currentScreen === "place") finish(); }, PLACE_HOME_MS);
      }
    }
    if (!placed && !st.vision?.connected) $("place-state").textContent = t("place.waitCam");
    // 지금 해변에서 울리고 있는 구슬 수 (사라지는 중인 것 포함, 내 구슬은 놓이기 전이면 빼고)
    const others = st.tracks.filter((t) => (t.state === "placed" || t.state === "fading") && t.id !== mailTrackId).length;
    const count = $("place-count");
    count.hidden = others === 0;
    count.textContent = placed ? t("place.countPlaced", others + 1) : t("place.countWait", others);
    drawEnsemble(st.tracks.filter((t) => (t.state === "placed" || t.state === "fading") && t.id !== mailTrackId).map((t) => t.hex));
  } catch (_) { /* 서버가 잠시 멈춰도 계속 */ }
  if (currentScreen === "place") place.timer = setTimeout(pollPlace, 700);
}

// ---------- 배경음: 노래가 흐르기 전까지 은은하게 깔리는 잔잔한 소리 (서버가 만든 /api/ambient.wav 를 끊김 없이 되풀이)
// 자기 노래를 들을 때, 악보판 루프가 흐를 때, 마이크로 녹음할 때는 조용해진다.
const bgm = { ctx: null, gain: null, started: false, level: -1 };

// 배경음과 버튼 효과음이 함께 쓰는 소리 장치. 브라우저는 사람이 한 번 누르기 전에는 소리를 막을 수 있어 첫 누름에서 깨운다
function audioCtx() {
  if (!bgm.ctx && window.AudioContext) {
    bgm.ctx = new AudioContext();
    const wake = () => { if (bgm.ctx.state !== "running") bgm.ctx.resume().catch(() => {}); };
    for (const type of ["pointerdown", "keydown", "touchstart"]) document.addEventListener(type, wake, { passive: true });
    wake();
  }
  return bgm.ctx;
}

function bgmLevel() {
  if (!config.ambient?.enabled) return 0;
  if (currentScreen === "listen") return 0;                                    // 내 구슬 노래
  if (currentScreen === "record" && ["opening", "recording"].includes(phase)) return 0;   // 마이크에 섞이지 않게
  if (currentScreen === "record" && ["armed", "error"].includes(phase)) return 0.6;             // 이야기를 떠올리는 동안 한 걸음 물러남
  return 1;
}

function updateBgm() {
  if (!bgm.gain) return;
  const level = bgmLevel();
  if (level === bgm.level) return;
  const now = bgm.ctx.currentTime;
  const mic = currentScreen === "record" && level === 0;
  const fade = mic ? 0.25 : config.ambient.fade_s;   // 녹음 직전에는 빨리 줄인다
  bgm.gain.gain.cancelScheduledValues(now);
  bgm.gain.gain.setValueAtTime(bgm.gain.gain.value, now);
  bgm.gain.gain.setTargetAtTime(level * config.ambient.volume, now, fade / 4);
  bgm.level = level;
}

async function initBgm() {
  if (!config.ambient?.enabled || !audioCtx()) return;
  bgm.gain = bgm.ctx.createGain();
  bgm.gain.gain.value = 0;
  bgm.gain.connect(bgm.ctx.destination);
  startWaves();   // 파도 소리도 같은 음량 조절(bgm.gain)을 거쳐서, 녹음·내 노래 들을 때 함께 조용해진다
  let buf = null;
  while (!buf) {   // 서버가 켜질 때 만드는 중이면 잠시 뒤 다시
    try {
      const res = await fetch("/api/ambient.wav");
      if (res.ok) buf = await bgm.ctx.decodeAudioData(await res.arrayBuffer());
    } catch (_) { /* 다시 시도 */ }
    if (!buf) await new Promise((r) => setTimeout(r, 1500));
  }
  const src = bgm.ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.connect(bgm.gain);
  src.start();
  bgm.level = -1;
  updateBgm();
}

// ---------- 파도 소리: 멀리서 밀려왔다 빠지는 잔잔한 백색소음 (브라우저에서 바로 만든다, 약 32초마다 되풀이)
// 낮게 웅웅거리는 물소리(브라운 잡음) + 부서질 때 쏴아 하는 거품 소리(걸러 낸 백색 잡음)를 파도 모양으로 키웠다 줄인다
const WAVE_LEVEL = 0.55;   // 배경음 대비 파도 소리 크기 (0~1) — 전시장에서 맞추기

function makeWaveBuffer(ctx) {
  const sr = ctx.sampleRate, len = Math.round(sr * 32), fade = Math.round(sr * 2);
  const total = len + fade;
  // 파도 하나: 5.5~9초마다, 2~3초에 걸쳐 차오르고 천천히 빠진다
  const waves = [];
  for (let t = 0.5; t < total / sr; t += 5.5 + Math.random() * 3.5) waves.push({ t, rise: 2 + Math.random(), fall: 3.5 + Math.random() * 2, a: 0.6 + Math.random() * 0.4 });
  const env = (sec) => {
    let e = 0.18;   // 늘 깔려 있는 먼 물결
    for (const w of waves) {
      const d = sec - w.t;
      if (d < 0 || d > w.rise + w.fall) continue;
      e += w.a * (d < w.rise ? Math.sin((d / w.rise) * Math.PI / 2) ** 2 : Math.exp(-((d - w.rise) / w.fall) * 3));
    }
    return Math.min(1.2, e);
  };
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(total);
    let brown = 0, lp = 0, hp = 0, prev = 0;
    for (let i = 0; i < total; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + white * 0.02) * 0.995;           // 낮은 웅웅거림
      lp += (white - lp) * 0.25;                          // 부드러운 거품 소리 (너무 날카롭지 않게)
      hp = lp - prev; prev = lp;
      const e = env(i / sr + ch * 0.07);                  // 왼쪽·오른쪽이 살짝 어긋나 넓게 들린다
      raw[i] = brown * 3.2 * (0.5 + 0.5 * e) + (lp * 0.35 + hp * 0.15) * e * e;
    }
    const out = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) out[i] = raw[i];
    for (let i = 0; i < fade; i++) {                      // 끝을 처음과 겹쳐 이음매 없이 되풀이
      const k = i / fade;
      out[i] = raw[len + i] * (1 - k) + raw[i] * k;
    }
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
    if (peak > 0) for (let i = 0; i < len; i++) out[i] *= 0.8 / peak;
  }
  return buf;
}

function startWaves() {
  const ctx = bgm.ctx;
  const src = ctx.createBufferSource();
  src.buffer = makeWaveBuffer(ctx);
  src.loop = true;
  const tone = ctx.createBiquadFilter();   // 물속에서 듣는 것처럼 높은 소리를 걷어 낸다
  tone.type = "lowpass";
  tone.frequency.value = 1800;
  const g = ctx.createGain();
  g.gain.value = WAVE_LEVEL;
  src.connect(tone); tone.connect(g); g.connect(bgm.gain);
  src.start();
}

// ---------- 누를 때 화면 전체가 물속처럼 잔잔하게 일렁였다 가라앉는다 (SVG 물결 필터, 약 1.6초)
const water = { svg: null, map: null, turb: null, start: 0, raf: 0 };

function wobble() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!water.svg) {
    const ns = "http://www.w3.org/2000/svg";
    water.svg = document.createElementNS(ns, "svg");
    water.svg.setAttribute("aria-hidden", "true");
    water.svg.style.cssText = "position:absolute;width:0;height:0";
    water.svg.innerHTML = '<filter id="water-wobble" x="-5%" y="-5%" width="110%" height="110%">'
      + '<feTurbulence type="fractalNoise" baseFrequency="0.006 0.012" numOctaves="2" seed="3" result="n"/>'
      + '<feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>';
    document.body.append(water.svg);
    water.turb = water.svg.querySelector("feTurbulence");
    water.map = water.svg.querySelector("feDisplacementMap");
  }
  water.start = performance.now();
  document.body.classList.add("wobbling");
  if (water.raf) return;
  const DUR = 2200, PEAK = 10;   // 일렁임 길이(ms)와 세기(px)
  const step = (t) => {
    const k = (t - water.start) / DUR;
    if (k >= 1) {
      water.map.setAttribute("scale", "0");
      document.body.classList.remove("wobbling");
      water.raf = 0;
      return;
    }
    const amp = PEAK * Math.sin(Math.min(1, k * 6) * Math.PI / 2) * (1 - k) ** 2;   // 빠르게 일렁이고 천천히 가라앉음
    water.map.setAttribute("scale", amp.toFixed(2));
    const f = 0.006 + 0.0015 * Math.sin(t * 0.006);   // 물결 무늬가 흘러가듯
    water.turb.setAttribute("baseFrequency", `${f.toFixed(4)} ${(f * 2).toFixed(4)}`);
    water.raf = requestAnimationFrame(step);
  };
  water.raf = requestAnimationFrame(step);
}

// ---------- 화면 어디를 눌러도 물결 파동이 번진다: 누른 자리에서 동그란 물결 세 겹이 멀리까지 퍼진다
let rippleLayer = null;

function rippleAt(x, y, scale, rings = 3) {
  if (!rippleLayer) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const delays = reduce ? [0] : [0, 220, 460, 720, 1000].slice(0, rings);
  delays.forEach((delay, k) => {
    const r = document.createElement("span");
    r.className = k % 2 === 1 ? "ripple soft" : "ripple";
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    r.style.setProperty("--ripple-scale", (scale * (1 - k * 0.12)).toFixed(1));
    r.style.animationDelay = `${delay}ms`;
    r.addEventListener("animationend", () => r.remove());
    rippleLayer.append(r);
  });
}

// 던진 한 마디가 바다에 닿는 순간: 퐁당 소리 + 화면 가운데에서 크게 번지는 물결 다섯 겹
function splash() {
  wobble();
  // 내 말이 울림이 되는 순간 (2026-12-10): 화면 끝까지 번지는 물결 다섯 겹 + 가운데서 퍼지는 은은한 빛
  const W = window.innerWidth, H = window.innerHeight;
  rippleAt(W / 2, H / 2, Math.hypot(W, H) / 40 * 1.1, 5);
  if (rippleLayer && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const f = document.createElement("span");
    f.className = "splash-glow";
    f.addEventListener("animationend", () => f.remove());
    rippleLayer.append(f);
  }
  playDrop();
}

function playDrop() {
  if (!config.chime?.enabled) return;
  const ctx = audioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  const out = chimeOut(ctx);
  // 물방울: 짧게 아래에서 위로 휘는 사인파 + 뒤따르는 작은 방울 하나
  for (const [at, f0, f1, amp, dur] of [[0, 520, 1400, 1, 0.16], [0.11, 900, 1900, 0.35, 0.09]]) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f0, now + at);
    osc.frequency.exponentialRampToValueAtTime(f1, now + at + dur);
    g.gain.setValueAtTime(0, now + at);
    g.gain.linearRampToValueAtTime(amp * 1.6, now + at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + at + dur * 1.6);
    osc.connect(g); g.connect(out);
    osc.start(now + at); osc.stop(now + at + dur * 2);
  }
}

function initRipple() {
  const layer = document.createElement("div");
  layer.className = "ripple-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  rippleLayer = layer;
  document.addEventListener("pointerdown", (e) => {
    // 화면 어디를 눌러도 물결이 번진다 (버튼이면 버튼 안쪽에도 물빛이 한 번)
    const el = e.target.closest("button:not(:disabled), .choice, #board:not(.locked)");
    const rect = el ? el.getBoundingClientRect() : null;
    wobble();
    rippleAt(e.clientX, e.clientY, 9);   // 물결이 퍼지는 크기 (40px × 9 ≈ 지름 360px)
    // 버튼 안쪽에도 물빛이 한 번 (자리 잡는 방식이 정해진 버튼에만 — 배치를 바꾸지 않게)
    if (el && getComputedStyle(el).position !== "static" && getComputedStyle(el, "::after").content === "none") {
      el.style.setProperty("--rx", `${e.clientX - rect.left}px`);
      el.style.setProperty("--ry", `${e.clientY - rect.top}px`);
      el.classList.remove("ripple-glow");
      void el.offsetWidth;
      el.classList.add("ripple-glow");
      clearTimeout(el._rippleTimer);
      el._rippleTimer = setTimeout(() => el.classList.remove("ripple-glow"), 950);
    }
  }, { passive: true });
}

// ---------- 버튼 효과음: 유리 종 세 음이 아주 빠르게 올라가며 반짝이고, 옅은 메아리로 번진다 (약 1초 안에 사라짐)
// 음은 배경음과 같은 조성의 5음 음계 높은 음역에서 고른다 → 배경음 위에 얹혀도 어울린다
const chime = { out: null, last: 0 };

function chimeOut(ctx) {
  if (chime.out) return chime.out;
  const out = ctx.createGain();
  out.gain.value = config.chime.volume * 0.22;
  const delay = ctx.createDelay(1);           // 몽환적인 메아리: 짧은 되울림 + 높은 소리는 점점 흐려짐
  delay.delayTime.value = 0.13;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 5200;
  const wet = ctx.createGain();
  wet.gain.value = 0.45;
  out.connect(ctx.destination);
  out.connect(delay); delay.connect(tone); tone.connect(fb); fb.connect(delay); tone.connect(wet);
  wet.connect(ctx.destination);
  chime.out = out;
  return out;
}

function bell(ctx, out, midi, at, amp) {
  const f = 440 * 2 ** ((midi - 69) / 12);
  // 유리 종: 기음 + 맑은 2배음 + 아주 짧게 반짝이는 비정수 배음
  for (const [ratio, a, decay] of [[1, 1, 0.55], [2, 0.18, 0.25], [4.07, 0.07, 0.08]]) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = f * ratio;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(amp * a, at + 0.004);
    g.gain.setTargetAtTime(0, at + 0.004, decay / 3);
    osc.connect(g); g.connect(out);
    osc.start(at);
    osc.stop(at + decay * 2 + 0.1);
  }
}

// 물방울: 물 위로 똑 떨어질 때의 '또잉' — 사인파가 아주 짧게 위로 미끄러지며 사라진다 (2026-12-09, 작게)
function waterDrop(ctx, out, at, f0, amp) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(f0, at);
  osc.frequency.exponentialRampToValueAtTime(f0 * 2.4, at + 0.07);   // 똑 → 잉 (위로 휘는 음)
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(amp, at + 0.006);
  g.gain.setTargetAtTime(0, at + 0.02, 0.045);
  osc.connect(g); g.connect(out);
  osc.start(at);
  osc.stop(at + 0.35);
}

function playChime() {
  if (!config.chime?.enabled) return;
  const ctx = audioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - chime.last < 0.06) return;        // 한 번 누름에 두 번 울리지 않게
  chime.last = now;
  const f0 = 520 + Math.random() * 260;       // 누를 때마다 물방울 크기가 조금씩 달라진다
  waterDrop(ctx, chimeOut(ctx), now + 0.005, f0, 0.45);
  if (Math.random() < 0.35) waterDrop(ctx, chimeOut(ctx), now + 0.11, f0 * 1.35, 0.12);   // 가끔 작은 물방울이 한 번 더
}

function initChime() {
  // 화면의 모든 버튼(주제 고르기·다음·재생·악보판에 놓기 …). 꺼져 있는 버튼은 click 이 오지 않는다
  document.addEventListener("click", (e) => {
    if (e.target.closest("button, .choice, #board:not(.locked), input[type=checkbox]")) playChime();
  });
}

function resetMail(ev) {
  mailTrackId = ev.track_id;
  $("mail-error").textContent = "";
  resetPrint();
  $("qr-error").textContent = "";
  $("qr-box").innerHTML = "";
}

// ---------- 과제전판 마지막 화면: 프린터 없이 화면에 큰 QR 을 띄워 휴대폰 카메라로 찍어 가게 한다
// QR 은 인터넷 주소(서버 --public-url-file, 과제전-실행.command 가 cloudflared 로 만든 주소)의 개인 페이지를 가리킨다
async function showScreenQr() {
  $("qr-error").textContent = "";
  $("qr-box").innerHTML = "";
  $("qr-box").classList.add("loading");
  if (beadView.look && beadView.trackId === mailTrackId) await postJson("/api/my/look", { track_id: mailTrackId, look: beadView.look });
  try {
    const res = await fetch(`/api/share/${mailTrackId}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    $("qr-box").innerHTML = data.svg;
    $("qr-link").href = data.url;
    const local = /^http:\/\/(\d+\.){3}\d+/.test(data.url);   // 인터넷 주소 없이 와이파이 주소로 만들어졌으면 알려 준다
    $("qr-note").textContent = REMOTE ? t("remote.note") : t(local ? "qr.noteLan" : "qr.note");
  } catch (e) {
    $("qr-error").textContent = (window.I18N.lang === "ko" && e.message) || t("err.qr");
  }
  $("qr-box").classList.remove("loading");
}

// 공모전판/과제전판에서만 보이는 것 (data-only="공모전|과제전")
function applySite() {
  const site = config.site || "공모전";
  const tags = REMOTE ? ["remote"] : [site, "exhibit"];   // 외부 참여: 프린터·진열 선반·모래판 안내 없음
  document.body.dataset.site = REMOTE ? "remote" : site;
  document.querySelectorAll("[data-only]").forEach((el) => {
    el.hidden = !el.dataset.only.split(" ").some((x) => tags.includes(x));
  });
}

// ---------- 외부 참여: 이 기기의 마이크로 녹음 (서버 단계 대신 화면 안에서)
const remote = { category: "", prompt: "", stream: null, ctx: null, node: null, chunks: [], rate: 48000, timer: 0, started: 0 };

function remoteEvent(extra) {
  return { type: "phase", category: remote.category, prompt: remote.prompt, record_s: config.record_s || 10, ...extra };
}

function remoteApi(path, body) {   // 전시장 버튼 API 를 이 화면 안에서 처리 (없는 것은 서버로)
  const ok = { ok: true, data: { ok: true } };
  if (path === "/api/arm") {
    remote.category = body.category; remote.prompt = body.prompt || "";
    renderPhase(remoteEvent({ phase: "armed" }));
    return ok;
  }
  if (path === "/api/disarm") { remoteStop(true); phase = "title"; return ok; }
  if (path === "/api/press") { if (phase === "armed" || phase === "error") remoteStart(); return ok; }
  if (path === "/api/stop") { if (phase === "recording") remoteStop(false); return ok; }
  if (["/api/listen/melody", "/api/print", "/api/loop/listen"].includes(path)) return ok;
  return null;
}

function updateRemoteButton() {
  const b = $("btn-remote-rec");
  b.classList.toggle("recording", phase === "recording");
  b.textContent = t(phase === "recording" ? "remote.stop" : "remote.start");
  b.disabled = phase === "opening";
}

async function remoteStart() {
  renderPhase(remoteEvent({ phase: "opening" }));
  try {
    remote.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  } catch (_) {
    renderPhase(remoteEvent({ phase: "error", message: t("remote.mic") }));
    $("record-status").textContent = t("remote.mic");
    return;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  remote.ctx = new Ctx();
  await remote.ctx.resume?.();
  remote.rate = remote.ctx.sampleRate;
  remote.chunks = [];
  const src = remote.ctx.createMediaStreamSource(remote.stream);
  remote.node = remote.ctx.createScriptProcessor(4096, 1, 1);
  remote.node.onaudioprocess = (e) => { if (phase === "recording") remote.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(remote.node);
  remote.node.connect(remote.ctx.destination);   // 출력은 0 (소리 안 남) — 연결해야 처리가 돈다
  remote.started = performance.now();
  renderPhase(remoteEvent({ phase: "recording" }));
  const total = config.record_s || 10;
  clearInterval(remote.timer);
  remote.timer = setInterval(() => {
    const el = (performance.now() - remote.started) / 1000;
    setProgress(el, total);
    if (el >= total) remoteStop(false);
  }, 100);
}

function remoteRelease() {
  clearInterval(remote.timer);
  try { remote.node?.disconnect(); } catch (_) { /* 이미 끊김 */ }
  remote.stream?.getTracks().forEach((tr) => tr.stop());
  remote.ctx?.close?.();
  remote.node = remote.stream = remote.ctx = null;
}

async function remoteStop(cancel) {
  if (phase !== "recording" && !cancel) return;
  const chunks = remote.chunks, rate = remote.rate;
  remoteRelease();
  if (cancel) return;
  renderPhase(remoteEvent({ phase: "processing" }));
  const q = new URLSearchParams({ category: remote.category, prompt: remote.prompt, lang: window.I18N.lang });
  let res, data = {};
  try {
    res = await fetch(`/api/remote/record?${q}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: encodeWav(chunks, rate) });
    data = await res.json();
  } catch (_) { res = null; }
  if (phase !== "processing") return;   // 그사이 처음으로 돌아갔다
  if (res && res.ok) { renderPhase(data); return; }
  renderPhase(remoteEvent({ phase: "error", message: data.error || t("err.conn") }));
  setTimeout(() => { if (phase === "error") renderPhase(remoteEvent({ phase: "armed" })); }, 3500);
}

function encodeWav(chunks, rate) {   // 16비트 모노 WAV
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, x) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

// ---------- 마지막 화면: 종이 만들기 → 프린트 → 마치기
const paper = { matrix: null, url: "", timer: 0 };

function wrapText(ctx, text, maxWidth) {
  const out = [];
  for (const para of (text || "").split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth) { line = next; continue; }
      if (line) out.push(line);
      line = word;
      while (ctx.measureText(line).width > maxWidth) {   // 띄어쓰기 없이 긴 말은 글자로 자른다
        let n = line.length - 1;
        while (n > 1 && ctx.measureText(line.slice(0, n)).width > maxWidth) n--;
        out.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    if (line) out.push(line);
  }
  return out;
}

// 흑백 종이를 그린다. 인쇄와 미리 보기가 같은 그림을 쓴다
// print_height 가 있으면 라벨 한 장 안에 맞춘다. 라벨이 인쇄 폭(PW)보다 좁으면 label_width 만큼만 쓰고 (label_left 부터),
// 라벨 가장자리에서 label_margin 만큼 띄운 상자(W × H) 안에 그린다:
//   넓은 라벨: 제목 / [구슬 | QR] 나란히 / 한 마디   세로로 긴 라벨: 제목 / 구슬 / QR / 한 마디
//   넘치면 글씨·QR·구슬을 줄이고, 남으면 가운데에 놓는다
function drawPaper() {
  const PW = config.print_width || 384, LH = config.print_height || 0;
  const LW = LH && config.label_width ? Math.min(PW, config.label_width) : PW;
  const M = LH ? (config.label_margin ?? 0) : 0;
  const LX = LW < PW ? (config.label_left ?? Math.floor((PW - LW) / 2)) : 0;
  const W = LW - M * 2, H = LH ? LH - M * 2 : 0;
  const c = $("paper");
  // 미리 보기 캔버스에는 라벨 한 장만 그린다 (인쇄할 때 paperRaster 가 label_left 만큼 띄워 프린터 폭에 맞춘다)
  c.width = LH ? LW : PW; c.height = LH || 1800;
  c.dataset.printLeft = LH ? LX : 0;
  c.classList.toggle("label", !!LH);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(M, M);
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  const SERIF = '"Pretendard", "Gowun Dodum", "Apple SD Gothic Neo", sans-serif';
  const margin = config.label_margin != null && LH ? 0 : Math.round(W * 0.05), pad = H ? (config.label_margin != null ? 0 : Math.round(H * 0.03)) : 18;
  const spec = beadView.spec && window.SomBead ? beadView.spec : null;
  const n = paper.matrix ? paper.matrix.length : 0;
  const k = H ? Math.min(1, Math.max(0.75, W / 384)) : Math.min(1, W / 384);

  const layout = (o, draw, dy = 0) => {
    let y = pad + dy;
    const write = (text, size, gap, maxLines, cx = W / 2, width = W - margin * 2) => {
      if (!size) return;   // 0 = 이 줄은 뺀다 (짧은 라벨)
      ctx.font = `700 ${size}px ${SERIF}`;
      let lines = wrapText(ctx, text, width);
      if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, "…"); }
      for (const line of lines) { if (draw) ctx.fillText(line, cx, y); y += Math.round(size * 1.4); }
      y += gap;
    };
    const inset = margin + Math.round(W * 0.08);
    const rule = () => { if (draw) ctx.fillRect(inset, y, W - inset * 2, 1); y += o.gap; };
    write("찰나의 울림", o.title, 0);
    write("Echo of a Moment", o.sub, o.gap);
    if (o.side) {   // 라벨: 구슬과 QR 을 나란히
      rule();
      const qr = o.cell * n, labelH = n ? Math.round(o.label * 1.4) + 4 : 0;
      const rowH = Math.max(spec ? o.radius * 2 : 0, n ? qr + labelH : 0);
      const leftX = n ? Math.round(W * 0.27) : W / 2, rightX = spec ? Math.round(W * 0.73) : W / 2;
      if (spec && draw) { window.SomBead.drawOnPaper(ctx, leftX, y + rowH / 2, o.radius, { ...spec, look: beadView.look }); ctx.fillStyle = "#000"; }
      if (n) {
        const top = y + Math.round((rowH - qr - labelH) / 2), x0 = Math.round(rightX - qr / 2);
        if (draw) paper.matrix.forEach((row, r) => { for (let q = 0; q < n; q++) if (row[q] === "1") ctx.fillRect(x0 + q * o.cell, top + r * o.cell, o.cell, o.cell); });
        const save = y; y = top + qr + 4; write(t("label.listen"), o.label, 0, 1, rightX, W / 2 - margin); y = save;
      }
      y += rowH + o.gap;
    } else {        // 이어진 롤: 위아래로
      if (spec && o.radius) {
        if (draw) { window.SomBead.drawOnPaper(ctx, W / 2, y + o.radius, o.radius, { ...spec, look: beadView.look }); ctx.fillStyle = "#000"; }
        y += o.radius * 2 + (H ? o.gap : 14);
      }
      if (n) {
        rule();
        const size = o.cell * n, x0 = Math.floor((W - size) / 2);
        if (draw) paper.matrix.forEach((row, r) => { for (let q = 0; q < n; q++) if (row[q] === "1") ctx.fillRect(x0 + q * o.cell, y + r * o.cell, o.cell, o.cell); });
        y += size + 6;
        write(t("label.listen"), o.label, o.gap);
      }
    }
    const word = pick.ev?.word ? `‘${pick.ev.word}’` : "";
    const cheer = [word, reply.text].filter(Boolean).join("\n");
    if (cheer) { rule(); write(reply.text ? t("label.from") : t("label.myWord"), o.label, 4); write(cheer, o.body, 0, o.maxLines); }
    if (o.tail) {   // 유리병 편지의 끝: 몇 번째 울림인지와 작품의 한 문장
      const no = pick.ev?.number ? `No.${pick.ev.number} · ` : "";
      y += o.gap;
      write(`${no}${t("label.tail")}`, o.tail, 0, 2);
    }
    return y + pad - dy;
  };

  let o;
  if (H && H > W) {   // 세로로 긴 라벨 (가로 30 × 세로 50mm): 위아래로 쌓고 넘치면 줄인다
    o = { side: false, title: Math.round(24 * k), sub: Math.round(14 * k), label: Math.round(15 * k), body: Math.round(19 * k),
          gap: Math.round(12 * k), cell: n ? Math.max(3, Math.min(6, Math.floor((W * 0.6) / n))) : 0,
          radius: spec ? Math.floor(W * 0.34) : 0, maxLines: 0, tail: Math.round(13 * k) };
    const minR = Math.round(W * 0.18);
    const steps = [() => o.gap > 6 && (o.gap -= 2), () => o.radius > minR && (o.radius -= 4), () => o.body > 14 && (o.body -= 1),
                   () => o.cell > 4 && (o.cell -= 1), () => (o.maxLines = Math.max(2, (o.maxLines || 8) - 1)) && o.maxLines > 2,
                   () => o.label > 12 && (o.label -= 1), () => o.title > 18 && (o.title -= 1), () => o.sub > 0 && !(o.sub = 0),
                   () => o.tail > 11 && (o.tail -= 1), () => o.cell > 3 && (o.cell -= 1), () => o.body > 12 && (o.body -= 1),
                   () => o.maxLines > 1 && (o.maxLines = 1), () => o.tail > 0 && !(o.tail = 0)];
    for (let guard = 0; guard < 160 && layout(o, false) > H; guard++) if (!steps.some((f) => f())) break;
  } else if (H) {
    const col = Math.floor(W / 2 - margin * 1.5);   // 한쪽 칸의 폭
    o = { side: true, title: Math.round(24 * k), sub: Math.round(13 * k), label: Math.round(15 * k), body: Math.round(19 * k),
          gap: Math.round(12 * k), cell: n ? Math.max(3, Math.min(5, Math.floor(col / n))) : 0,
          radius: Math.floor(col / 2), maxLines: 0, tail: Math.round(12 * k) };
    const minR = Math.round(col * 0.32);
    const steps = [() => o.gap > 6 && (o.gap -= 2), () => o.body > 14 && (o.body -= 1), () => o.radius > minR && (o.radius -= 4),
                   () => o.cell > 3 && (o.cell -= 1), () => o.label > 12 && (o.label -= 1), () => o.title > 18 && (o.title -= 1),
                   () => (o.maxLines = Math.max(2, (o.maxLines || 8) - 1)) && o.maxLines > 2,
                   // 그래도 넘치면 (30mm 처럼 짧은 라벨): 영문 부제 빼기 → 한 마디 한 줄 → 제목·구슬 더 줄이기
                   () => o.sub > 0 && !(o.sub = 0), () => o.maxLines > 1 && (o.maxLines = 1),
                   () => o.title > 14 && (o.title -= 1), () => o.radius > Math.round(col * 0.2) && (o.radius -= 4), () => o.tail > 0 && !(o.tail = 0)];
    for (let guard = 0; guard < 120 && layout(o, false) > H; guard++) if (!steps.some((f) => f())) break;
  } else {
    o = { side: false, title: Math.round(26 * k), sub: Math.round(15 * k), label: Math.round(16 * k), body: Math.round(20 * k),
          gap: Math.round(14 * k), cell: n ? Math.max(3, Math.floor((W * (k < 1 ? 0.62 : 0.42)) / n)) : 0,
          radius: spec ? Math.floor(W * 0.34) : 0, maxLines: 0, tail: Math.round(15 * k) };
  }

  ctx.fillStyle = "#000";
  if (H) {
    const used = layout(o, false);
    if (used > H) console.warn("라벨에 다 들어가지 않았어요", used, H);
    layout(o, true, Math.max(0, Math.floor((H - used) / 2)));   // 남는 높이는 위아래로 나눠 가운데에
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return;
  }
  const used = layout(o, true);
  const img = ctx.getImageData(0, 0, W, used);   // 이어진 롤: 필요한 높이만 남긴다
  c.height = used;
  ctx.putImageData(img, 0, 0);
}

function paperRaster() {
  const c = $("paper"), cw = c.width, h = c.height;
  const left = Number(c.dataset.printLeft) || 0;   // 라벨이 인쇄 폭 안에서 시작하는 자리
  const w = Math.max(config.print_width || 384, cw + left);
  const d = c.getContext("2d").getImageData(0, 0, cw, h).data;
  const stride = Math.ceil(w / 8), bytes = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4, px = x + left;
      if (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 190) bytes[y * stride + (px >> 3)] |= 0x80 >> (px & 7);
    }
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return { width: w, height: h, data: btoa(bin) };
}

function resetPrint() {
  $("btn-print").hidden = false;
  $("btn-print").textContent = t("btn.printStart");
  $("btn-skip-print").hidden = false;
  $("printing").hidden = true;
  $("btn-back-listen").hidden = false;
}

async function showQr() {
  $("mail-error").textContent = "";
  resetPrint();
  paper.matrix = null;
  if (beadView.look && beadView.trackId === mailTrackId) await postJson("/api/my/look", { track_id: mailTrackId, look: beadView.look });
  try {
    const res = await fetch(`/api/share/${mailTrackId}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    paper.matrix = data.matrix;
    paper.url = data.url;
  } catch (e) {
    $("mail-error").textContent = (window.I18N.lang === "ko" && e.message) || t("err.qr");
  }
  if (document.fonts?.ready) await document.fonts.ready;
  drawPaper();
}

async function printPaper() {
  $("mail-error").textContent = "";
  drawPaper();
  $("printing").hidden = false;   // '프린트 중…'
  $("btn-print").hidden = true;
  $("btn-skip-print").hidden = true;
  $("btn-back-listen").hidden = true;
  const started = performance.now();
  const { ok, data } = await postJson("/api/print", paperRaster());
  // 짧게 끝나도 아이콘이 한 번은 돌도록
  await new Promise((r) => setTimeout(r, Math.max(0, 2400 - (performance.now() - started))));
  $("printing").hidden = true;
  if (ok) { show("place"); return; }   // 마지막 안내: 구슬을 직접 올려 주세요
  $("mail-error").textContent = (window.I18N.lang === "ko" && data.error) || t("err.print");
  $("btn-print").hidden = false;
  $("btn-print").textContent = t("btn.printAgain");
  $("btn-skip-print").hidden = false;
  $("btn-back-listen").hidden = false;
}

async function finish() {   // 한 사람이 끝나면 다음 사람을 위해 한국어로 돌아간다
  if (await post("/api/disarm")) { window.I18N.setLang("ko"); show("title"); }
}

function connectEvents() {
  const es = new EventSource("/api/events");
  es.onopen = async () => {
    // 서버가 다시 켜졌고 아무도 참여 중이 아니면 화면도 새로 연다 (고친 화면 파일을 받도록)
    if (config.boot) {
      try {
        const c = await (await fetch("/api/config", { cache: "no-store" })).json();
        if (c.boot && c.boot !== config.boot && currentScreen === "title") { location.reload(); return; }
        config = { ...config, ...c };
      } catch (_) { /* 다음 연결 때 */ }
    }
    $("conn").textContent = config.link ? `${config.link}${config.mock_mic ? t("conn.mock") : ""}` : "";
    $("conn").classList.remove("lost");
  };
  es.onerror = () => {
    $("conn").textContent = t("conn.lost");
    $("conn").classList.add("lost");
  };
  es.onmessage = (msg) => {
    const ev = JSON.parse(msg.data);
    if (ev.type === "phase") renderPhase(ev);
    else if (ev.type === "reply") setReply(ev.track_id, ev.text, true);
    else if (ev.type === "progress" && phase === "recording") setProgress(ev.elapsed, ev.total);
  };
}

function buildChoices() {
  const box = $("choices");
  box.innerHTML = "";
  config.categories.forEach((label) => {
    const b = document.createElement("button");
    b.className = "choice";
    const desc = MODES[label]?.desc;   // 참여 방식일 때만 설명 (예전 질문은 예전 모양 그대로)
    b.innerHTML = (desc ? '<span><span class="choice-label"></span><p class="choice-desc"></p></span>' : '<span class="choice-label"></span>');
    b.querySelector(".choice-label").textContent = tn("category", label);
    if (desc) b.querySelector(".choice-desc").textContent = desc;
    b.addEventListener("click", () => chooseMode(label));
    box.appendChild(b);
  });
}

// 참여 방식 → (문장 말하기·단어 고르기는 문장·단어를 먼저 고르고) → 버튼 대기
const promptState = { mode: "", value: "", order: [] };

async function arm(mode, prompt) {
  if (!(await post("/api/arm", { category: mode, prompt, lang: window.I18N.lang }))) toast(t("err.arm"));
}

function chooseMode(mode) {
  if (mode === "단어 말하기" || !MODES[mode]) { arm(mode, ""); return; }
  promptState.mode = mode;
  promptState.value = "";
  $("prompt-heading").textContent = MODES[mode].ask;
  const sentence = mode === "문장 말하기";
  $("prompt-sentence").hidden = !sentence;
  $("word-grid").hidden = sentence;
  $("btn-other-sentence").hidden = !sentence || (config.sentences || []).length < 2;
  if (sentence) nextSentence(); else buildWords();
  $("btn-prompt-ok").textContent = sentence ? t("prompt.okSentence") : t("prompt.okWord");
  $("btn-prompt-ok").disabled = !promptState.value;
  show("prompt");
}

function nextSentence() {
  const all = config.sentences || [];
  if (!promptState.order.length) promptState.order = all.filter((x) => x !== promptState.value).sort(() => Math.random() - 0.5);
  promptState.value = promptState.order.shift() || all[0] || "";
  $("prompt-sentence").textContent = `“${promptState.value}”`;
  $("btn-prompt-ok").disabled = !promptState.value;
}

function buildWords() {
  const grid = $("word-grid");
  grid.innerHTML = "";
  for (const w of config.words || []) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "word";
    b.textContent = w;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      promptState.value = w;
      for (const o of grid.children) o.setAttribute("aria-pressed", String(o === b));
      $("btn-prompt-ok").disabled = false;
    });
    grid.appendChild(b);
  }
}

// 첫 화면 오른쪽 위: 언어 고르기 (기본 한국어)
function initLang() {
  window.I18N.apply();   // 한국어 원문을 기억해 둔다
  // 언어: 'Language' 를 누르면 네 언어 목록이 열리고, 고르면 닫힌다
  const langMenu = $("lang-menu"), langToggle = $("lang-toggle"), langPick = $("lang-pick");
  const setLangOpen = (open) => {
    langPick.hidden = !open; langToggle.setAttribute("aria-expanded", String(open)); langMenu.classList.toggle("open", open);
    if (open) (langPick.querySelector('[aria-checked="true"]') || langPick.querySelector("button")).focus();
  };
  const showLang = () => {
    const on = langPick.querySelector('[aria-checked="true"]');
    if (on) $("lang-current").textContent = on.textContent;
  };
  langToggle.addEventListener("click", (e) => { e.stopPropagation(); setLangOpen(langPick.hidden); });
  document.addEventListener("click", (e) => { if (!langMenu.contains(e.target)) setLangOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !langPick.hidden) { setLangOpen(false); langToggle.focus(); } });
  document.querySelectorAll(".lang-pick button").forEach((b) => b.addEventListener("click", () => {
    window.I18N.setLang(b.dataset.lang); showLang(); setLangOpen(false); langToggle.focus();
  }));
  showLang();
  window.I18N.onChange((lang) => {
    buildChoices();
    if (pick.ev) buildSwatches(pick.ev);   // 정해진 구슬 색 이름도 새 언어로
    window.somAmbient?.setLang?.(lang);
  });
}

// ---- 현장용 안전장치 (2026-12-03)
// 알림창(alert)은 전시 화면 전체를 막으므로 쓰지 않고, 잠깐 떴다 사라지는 안내로 보여 준다
function toast(text, ms = 3500) {
  let el = $("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), ms);
}

// 화면 스크립트 오류가 나도 멈추지 않게 기록만 한다
window.addEventListener("error", (e) => console.warn("[som] 화면 오류:", e.message));
window.addEventListener("unhandledrejection", (e) => console.warn("[som] 화면 오류:", e.reason));

// 서버가 아직 켜지는 중이면 (현장-실행이 다시 켜는 중 등) 될 때까지 다시 묻는다
async function loadConfig() {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch("/api/config", { cache: "no-store" });
      if (res.ok) return await res.json();
    } catch (_) { /* 서버 꺼짐 */ }
    if (i === 2) { $("conn").textContent = t("conn.lost"); $("conn").classList.add("lost"); }
    await new Promise((r) => setTimeout(r, 1500));
  }
}

const PAGE_LOADED_AT = Date.now();
let lastActivity = Date.now();
function initFieldSafety() {
  for (const type of ["pointerdown", "keydown", "touchstart", "wheel"]) {
    document.addEventListener(type, () => { lastActivity = Date.now(); }, { passive: true, capture: true });
  }
  const idleReset = (config.idle_reset_s ?? 300) * 1000;       // 5분 동안 손길이 없으면 첫 화면으로 (2026-12-10: 3분 → 5분)
  const reloadAfter = (config.reload_after_h ?? 3) * 3600e3;   // 오래 켜 둔 화면은 쉬는 동안 새로 고침 (메모리 정리)
  setInterval(async () => {
    const idle = Date.now() - lastActivity;
    const busy = ["opening", "recording", "processing"].includes(phase);
    if (currentScreen !== "title" && !busy && idleReset > 0 && idle > idleReset) {
      lastActivity = Date.now();
      console.info("[som] 한동안 아무도 없어 첫 화면으로 돌아갑니다");
      await post("/api/disarm");
      window.I18N.setLang("ko");
      show("title");
    } else if (currentScreen === "title" && phase === "title" && idle > 60e3 && Date.now() - PAGE_LOADED_AT > reloadAfter) {
      location.reload();
    }
  }, 5000);
}

async function init() {
  config = await loadConfig();
  if (config.raw_deleted === false) $("bead-erased").hidden = true;   // 원본을 남기는 설정이면 '지워졌어요'라고 말하지 않는다
  applySite();
  initFieldSafety();
  initLang();
  buildChoices();
  $("dev-hint").hidden = !config.dev_button;
  $("claude-note").hidden = !config.reply_claude;   // 문장을 Claude 로 보낼 때만 알림
  $("btn-other-sentence").addEventListener("click", nextSentence);
  $("btn-prompt-ok").addEventListener("click", () => { if (promptState.value) arm(promptState.mode, promptState.value); });

  $("btn-start").addEventListener("click", () => show("intro"));
  $("btn-intro-go").addEventListener("click", () => show("choose"));
  $("btn-intro-skip").addEventListener("click", () => show("choose"));
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => show(b.dataset.go)));
  $("btn-rechoose").addEventListener("click", async () => { if (await post("/api/disarm")) show("choose"); });
  $("btn-rerecord").addEventListener("click", async () => {   // 같은 주제로 버튼 대기 화면에 돌아간다
    if (!recordCategory || !(await post("/api/arm", { category: recordCategory, prompt: recordPrompt, lang: window.I18N.lang }))) toast(t("err.rearm"));
  });
  initListen();
  $("btn-to-mail").addEventListener("click", () => { show("mail"); showQr(); });
  $("btn-to-qr").addEventListener("click", () => { show("qr"); showScreenQr(); });
  $("btn-back-listen-qr").addEventListener("click", () => show("listen"));
  $("btn-qr-done").addEventListener("click", () => show("place"));
  $("btn-back-listen").addEventListener("click", () => show("listen"));
  $("btn-skip-print").addEventListener("click", () => show("place"));
  $("btn-next").addEventListener("click", () => show("listen"));
  $("btn-back-bead").addEventListener("click", () => show("record"));
  $("btn-print").addEventListener("click", printPaper);
  $("btn-remote-rec").addEventListener("click", () => post(phase === "recording" ? "/api/stop" : "/api/press"));
  $("btn-remote-done").addEventListener("click", () => finish());
  // 맨 위 '처음으로': 어느 화면에서든 늘 누를 수 있다 (녹음 대기·녹음도 풀고 첫 화면으로)
  if ($("btn-home")) $("btn-home").addEventListener("click", async () => { await post("/api/disarm"); window.I18N.setLang("ko"); show("title"); });

  // 스페이스바: 녹음 중이면 말을 마친 것으로 보고 녹음을 끝낸다 (Arduino 모드에서도)
  // 개발용: Arduino 없이 버튼 대기 중에는 버튼을 대신한다 (서버가 --no-arduino / --mock 일 때만)
  document.addEventListener("keydown", (e) => {
    const typing = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName);
    // 결과 화면에서는 버튼이 쓰이지 않으므로 스페이스바를 화면의 버튼들에 양보한다
    if (e.code !== "Space" || currentScreen !== "record" || phase === "done" || e.repeat || typing) return;
    if (phase === "recording") {
      e.preventDefault();
      post("/api/stop");
    } else if (REMOTE && (phase === "armed" || phase === "error")) {
      e.preventDefault();
      post("/api/press");
    } else if (config.dev_button) {
      e.preventDefault();
      post("/api/press");
    } else if (phase === "armed") {
      // 예비 버튼: 아두이노가 빠져 있는 동안만 서버가 받아 준다 (연결돼 있으면 서버가 거절 — 아무 일 없음)
      e.preventDefault();
      post("/api/press");
    }
  });

  if (REMOTE) { freshPage = false; $("conn").textContent = ""; $("dev-hint").hidden = true; }
  else connectEvents();
  initChime();
  initRipple();
  initIntroBackground();
  initBgm();
}

init();


// ---------- 맨 위 단계 표시 (2026-12-10 리디자인): 지금 화면이 몇 번째 단계인지. 흐름 코드는 건드리지 않고 화면 이름만 본다
(function initStepper() {
  const list = document.getElementById("stepper");
  if (!list) return;
  const rec = document.getElementById("screen-record");
  const update = () => {
    const name = document.body.dataset.screen;
    const step = name === "prompt" ? "choose" : name === "record" ? (rec.classList.contains("has-result") ? "bead" : "record") : name;
    const items = [...list.querySelectorAll("li")].filter((li) => !li.hidden);
    const at = items.findIndex((li) => li.dataset.step === step);
    items.forEach((li, i) => {
      li.classList.toggle("done", at >= 0 && i < at);
      li.classList.toggle("now", i === at);
      if (i === at) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
      li.querySelector("i").textContent = String(i + 1);
    });
  };
  new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ["data-screen", "data-site"] });
  new MutationObserver(update).observe(rec, { attributes: true, attributeFilter: ["class"] });
  update();
})();


// ---------- 배경의 비단 물결: 아주 가는 선 수십 가닥이 리본처럼 겹쳐 흐른다 (2026-12-10 유리·비눗방울 디자인)
(function buildSilk() {
  const svg = document.getElementById("silk");
  if (!svg) return;
  const NS = "http://www.w3.org/2000/svg";
  const lerp = (a, b, t) => a + (b - a) * t;
  const ribbons = [];
  const ribbon = (cls, n, f, sp) => {
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", cls);
    const paths = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const path = document.createElementNS(NS, "path");
      path.setAttribute("stroke-opacity", (0.25 + 0.75 * Math.sin(Math.PI * t)).toFixed(2));   // 가운데 가닥이 가장 밝게
      g.appendChild(path);
      paths.push([path, t]);
    }
    svg.appendChild(g);
    ribbons.push({ f, paths, sp });
  };
  // 잔잔한 물결 (2026-12-10): 두 조절점이 서로 다른 박자로 천천히 오르내리고, 가닥마다 조금씩 늦게 따라와 물결이 번져 간다
  // 왼쪽 아래에서 솟아 오른쪽으로 비틀려 흐르는 큰 리본
  ribbon("silk-a", 46, (t, w1, w2) => [-120, lerp(820, 900, t) + w2 * 10, 380, lerp(560, 980, t) + w1 * 60, lerp(980, 760, t), lerp(820, 300, t) - w2 * 55, 1560, lerp(330, 560, t) + w1 * 18], 1);
  // 오른쪽 위에서 내려오는 작은 리본
  ribbon("silk-b", 34, (t, w1, w2) => [lerp(640, 760, t), -80, 980 + w2 * 30, lerp(140, 330, t) + w1 * 40, 1180, lerp(-20, 260, t) - w2 * 35, 1560, lerp(280, 470, t) + w1 * 14], 0.8);
  const draw = (ms) => {
    const T = ms / 1000;
    for (const r of ribbons) {
      for (const [path, t] of r.paths) {
        const w1 = Math.sin(T * 0.32 * r.sp + t * 1.6), w2 = Math.sin(T * 0.21 * r.sp + 1.3 + t * 2.2);
        const p = r.f(t, w1, w2).map((v) => v.toFixed(1));
        path.setAttribute("d", `M${p[0]} ${p[1]} C${p[2]} ${p[3]} ${p[4]} ${p[5]} ${p[6]} ${p[7]}`);
      }
    }
  };
  draw(0);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let last = 0;
  const loop = (ms) => {
    if (ms - last > 40 && !document.hidden) { draw(ms); last = ms; }   // 초당 25번이면 충분히 부드럽다
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();
