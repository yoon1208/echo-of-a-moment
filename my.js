// 개인 페이지: 마지막 화면의 QR 이 여는 곳. 내 구슬·목소리 정보·문장·내 노래·전체 루프
"use strict";

const $ = (id) => document.getElementById(id);
const token = location.pathname.split("/")[2] || "";

function voiceRow(r) {
  const row = document.createElement("div");
  row.className = "my-row";
  const label = document.createElement("span");
  label.textContent = r.label || "";
  const bar = document.createElement("i");
  const fill = document.createElement("b");
  fill.style.width = `${Math.round((r.level ?? 0) * 100)}%`;
  bar.append(fill);
  const word = document.createElement("span");
  word.textContent = r.word || "";
  row.append(label, bar, word);
  return row;
}

async function init() {
  const res = await fetch(`/api/my/${encodeURIComponent(token)}`);
  if (!res.ok) {
    $("status").textContent = res.status === 410
      ? "이 울림을 다시 들을 수 있는 24시간이 지났어요.\n그날의 소리는 바다로 돌아갔어요."
      : "이 페이지를 찾을 수 없어요.";
    $("status").style.whiteSpace = "pre-line";
    return;
  }
  const my = await res.json();
  $("bead").style.setProperty("--c", my.bead_hex);
  $("name").textContent = my.bead_name;
  const [y, m, d] = my.date.split("-").map(Number);
  $("meta").textContent = `${y}년 ${m}월 ${d}일 · No.${my.number} 울림${my.instrument ? ` · ${my.instrument}` : ""}`;
  $("meaning").textContent = my.meaning;
  // 지원신청서: QR 페이지에는 구슬 색·나만의 음율·응원 문구(와 말한·고른 단어)만
  const lines = [my.word ? `‘${my.word}’` : "", my.cheer || ""].filter(Boolean);
  if (lines.length) {
    $("sentence").textContent = lines.join("\n");
    $("sentence").style.whiteSpace = "pre-line";
    $("sentence").hidden = false;
  }
  if (my.voice.length) {
    $("voice").append(...my.voice.map(voiceRow));
    $("voice-card").hidden = false;
  }
  $("song").src = my.song_url;
  $("song-save").href = my.song_download || `${my.song_url}?download=1`;   // 브라우저판: 이 기기에서 만든 노래 파일
  if (!my.loop_songs) {   // 브라우저판·외부 참여: 해변(모래판)에 놓이지 않은 노래 — '함께 울린 음악' 없음
    $("loops-title").closest("section").hidden = true;
  }
  $("loop-note").textContent = `해변의 구슬 ${my.loop_songs}개가 함께 울린 25초예요.`;
  $("ebb").textContent = `당신의 울림은 이 바다에서 ${my.loop_songs > 1 ? `${my.loop_songs - 1}개의 울림과 함께 ` : ""}울렸어요.\n언젠가 썰물처럼 바다로 돌아가도, 여기 그날의 소리가 남아 있어요.`;
  $("ebb").hidden = !my.loop_songs;
  for (const a of [$("song"), $("loop")]) {   // 한 번에 하나만
    a.addEventListener("play", () => { for (const o of [$("song"), $("loop")]) if (o !== a) o.pause(); });
  }
  $("content").hidden = false;
  $("status").hidden = true;
  // 처음 보여 준 그 구슬: 문양이 든 색유리. WebGL 이 없으면 CSS 구슬 그대로
  const view = window.SomBead && window.SomBead.mount($("bead"), { hex: my.bead_hex, levels: my.levels, themes: my.themes, emotions: my.emotions, sentence: my.sentence || "", look: my.look });
  if (view) {
    $("motif").textContent = `구슬 속에 ${view.info.motif}. 손가락으로 돌려 보세요.`;
    $("motif").hidden = false;
  }
}

init().catch(() => { $("status").textContent = "불러오지 못했어요. 노트북과 같은 와이파이인지 확인해 주세요."; });
