// 찰나의 울림 — 배경. 밤바다 속(달빛 줄기·수면 일렁임·기포)에 오선이 천천히 물결치고, 기억의 낱말이 빛나며 떠다닌다.
// 화면 내용과 상관없이 혼자 돈다. 참여자의 이야기에서 나온 낱말은 window.somAmbient.add() 로 띄운다.
// 낱말은 한국어와 영어로 섞여 떠오른다.
"use strict";

(() => {
  // [한국어, 영어] — 떠오를 때마다 둘 중 하나로 (같은 기억이 두 말로 번갈아 떠다님)
  const WORDS = [
    ["그리움", "longing"], ["첫눈", "first snow"], ["여름밤", "summer night"], ["골목길", "alley"],
    ["할머니", "grandma"], ["바다", "sea"], ["웃음", "laughter"], ["편지", "letter"], ["노을", "sunset"],
    ["기차", "train"], ["운동장", "playground"], ["별", "star"], ["오후", "afternoon"], ["약속", "promise"],
    ["봄", "spring"], ["안녕", "hello"], ["고마워", "thank you"], ["비 오는 날", "rainy day"],
    ["자장가", "lullaby"], ["졸업", "graduation"], ["창가", "by the window"], ["엄마", "mom"],
    ["자전거", "bicycle"], ["꿈", "dream"], ["숨바꼭질", "hide and seek"], ["그날", "that day"],
    ["손", "hands"], ["온기", "warmth"], ["기다림", "waiting"], ["처음", "the first time"],
  ];
  const EN_SHARE = 0.45;   // 영어로 떠오를 비율
  // 참여 화면에서 다른 언어를 고르면: 그 언어 + 영어로 (English 는 영어만). WORDS 와 같은 차례
  const LOCAL = {
    ja: ["恋しさ", "初雪", "夏の夜", "路地", "おばあちゃん", "海", "笑い声", "手紙", "夕焼け", "汽車", "校庭", "星", "午後", "約束",
         "春", "こんにちは", "ありがとう", "雨の日", "子守唄", "卒業", "窓辺", "お母さん", "自転車", "夢", "かくれんぼ", "あの日",
         "手", "ぬくもり", "待つこと", "はじめて"],
    zh: ["思念", "初雪", "夏夜", "小巷", "奶奶", "大海", "笑声", "信", "晚霞", "火车", "操场", "星星", "午后", "约定",
         "春天", "你好", "谢谢", "下雨天", "摇篮曲", "毕业", "窗边", "妈妈", "自行车", "梦", "捉迷藏", "那一天",
         "手", "温暖", "等待", "第一次"],
  };
  let lang = "ko";
  function pickMemoryWord() {
    const i = Math.floor(Math.random() * WORDS.length);
    if (lang === "en") return WORDS[i][1];
    const local = lang === "ko" ? WORDS[i][0] : LOCAL[lang][i];
    return Math.random() < EN_SHARE ? WORDS[i][1] : local;
  }
  // 참여자 이야기의 주제(settings.toml [meaning] themes 의 label) → 영어
  const THEME_EN = {
    "바다·물": "sea · water", "하늘·밤": "sky · night", "자연·식물": "nature · plants", "해·여름": "sun · summer",
    "겨울·처음": "winter · beginnings", "가족·사람": "family · people", "집·일상": "home · everyday",
    "고마움·다짐": "gratitude · promise",
  };
  const isLatin = (text) => /[A-Za-z]/.test(text) && !/[\uAC00-\uD7A3]/.test(text);
  // 음표는 낱말과 따로, 더 많이 그러나 희미하게 (낱말이 먼저 읽히도록 빛 번짐 없이)
  const GLYPHS = ["♪", "♩", "♫", "♬", "♪", "♩", "𝄞", "♭", "♯", "♮"];   // 맥 기본 글꼴로 그려지는 것만 (□ 로 깨지지 않게)
  const NOTE_ALPHA = [0.05, 0.13];
  const IVORY = [242, 236, 226];   // 따뜻한 진주빛 (2026-12-10 햇빛·힐링)   // 진주빛 (2026-12-10 유리·비눗방울 디자인: 금빛 → 달빛 파랑)
  const GOLD = [232, 208, 172];    // 햇빛 받은 모래빛

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canvas = document.createElement("canvas");
  canvas.id = "ambient";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");

  let W = 0, H = 0, dpr = 1;
  let staves = [], words = [], notes = [], dust = [], bubbles = [], rays = [];
  const SEA = [150, 215, 235];   // 물속 달빛
  const queued = [];   // 참여자의 낱말 (다음 자리가 나면 먼저 띄움)
  let quiet = 0, quietTarget = 0;   // 감정을 다 건진 뒤 배경 감정 글자를 물러나게 (0~1)
  const POOL_SHOW = 8;               // 감정 건지기 화면에서 배경에 동시에 떠 있는 감정 수 (나머지 자리는 비워 둔다)
  let avoid = [];      // 화면 앞쪽 감정 버튼 자리 ([가로 %, 세로 %]) — 배경 감정이 그 위에 겹치지 않게
  let pool = null;     // 감정 건지기 화면에서만: 배경 낱말을 이 감정들로만 (눌러서 건질 수 있음). null = 평소 낱말

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const readSerif = () => getComputedStyle(document.documentElement).getPropertyValue("--serif").trim() || "serif";
  let serif = readSerif();   // 언어가 바뀌면 그 언어의 글꼴로 다시 읽는다

  // 화면마다 배경 세기: 첫 화면은 또렷하게, 글을 읽는 화면은 한 걸음 물러나게
  const INTENSITY = { title: 1, intro: 0.4, choose: 0.7, record: 0.55, listen: 0.5, place: 0.4, mail: 0.6, sent: 0.9 };
  let intensity = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gap = Math.max(10, Math.min(16, H / 60));
    staves = [0.2, 0.5, 0.8].map((y, i) => ({
      y: H * y + rand(-20, 20),
      gap,
      amp: rand(6, 14),
      len: rand(0.0018, 0.003),     // 물결 길이
      speed: rand(0.00006, 0.00012) * (i % 2 ? -1 : 1),
      phase: rand(0, Math.PI * 2),
      alpha: i === 1 ? 0.16 : 0.09,
    }));

    const count = Math.round(Math.min(26, Math.max(12, (W * H) / 60000)));
    words = Array.from({ length: count }, () => makeWord(true));
    notes = Array.from({ length: Math.round(count * 0.9) }, () => makeNote(true));
    dust = Array.from({ length: Math.round((W * H) / 9000) }, () => ({
      x: rand(0, W), y: rand(0, H), r: rand(0.4, 1.4),
      vx: rand(-0.04, 0.04), vy: rand(-0.08, -0.01),
      tw: rand(0, Math.PI * 2), tws: rand(0.0006, 0.0018),
      gold: Math.random() < 0.4,
    }));
    // 밤바다 속: 수면에서 내려오는 달빛 줄기와 아래에서 떠오르는 기포
    rays = Array.from({ length: 6 }, (_, i) => ({
      x: W * (0.12 + i * 0.15 + rand(-0.04, 0.04)), w: rand(60, 180), tilt: rand(-0.18, 0.18),
      a: rand(0.035, 0.075), sp: rand(0.00012, 0.00025), ph: rand(0, Math.PI * 2),
    }));
    bubbles = Array.from({ length: Math.round(Math.min(46, Math.max(18, (W * H) / 40000))) }, () => makeBubble(true));
  }

  function makeBubble(scatter) {
    const r = Math.random() < 0.8 ? rand(1.2, 3.2) : rand(4, 8);
    return { x: rand(0, W), y: scatter ? rand(0, H) : H + rand(10, 80), r,
             vy: -rand(0.012, 0.03) * (1 + r / 6), wob: rand(0, Math.PI * 2), ws: rand(0.0012, 0.0026), a: rand(0.18, 0.4) };
  }

  // 수면 아래에서 올려다본 일렁이는 빛 (위쪽 띠)
  function drawSurface(t) {
    const band = H * 0.22;
    const g = ctx.createLinearGradient(0, 0, 0, band);
    g.addColorStop(0, rgba(SEA, 0.12 * intensity));
    g.addColorStop(1, rgba(SEA, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, band);
    ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) {
      const yb = 6 + k * 14, ph = t * (0.0004 + k * 0.00012) + k * 1.7;
      ctx.strokeStyle = rgba(SEA, (0.14 - k * 0.028) * intensity);
      ctx.beginPath();
      for (let x = 0; x <= W; x += 10) {
        const y = yb + Math.sin(x * 0.012 + ph) * 4 + Math.sin(x * 0.031 - ph * 1.6) * 2.2;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawRays(t) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const r of rays) {
      const sway = Math.sin(t * r.sp + r.ph);
      const a = r.a * (0.6 + 0.4 * Math.sin(t * r.sp * 1.7 + r.ph * 2)) * intensity;
      const top = r.x + sway * 30, len = H * 0.95, spread = r.w * (1.6 + 0.3 * sway);
      const bx = top + (r.tilt + sway * 0.05) * len;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, rgba(SEA, a));
      g.addColorStop(0.55, rgba(SEA, a * 0.35));
      g.addColorStop(1, rgba(SEA, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(top - r.w * 0.25, 0);
      ctx.lineTo(top + r.w * 0.25, 0);
      ctx.lineTo(bx + spread / 2, len);
      ctx.lineTo(bx - spread / 2, len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBubbles(t, dt) {
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      b.y += b.vy * dt;
      if (b.y < -10) { bubbles[i] = makeBubble(false); continue; }
      const x = b.x + Math.sin(t * b.ws + b.wob) * (2 + b.r);
      const fadeTop = Math.min(1, b.y / (H * 0.25));   // 수면 가까이 가면 흐려진다
      const a = b.a * fadeTop * (0.5 + 0.5 * intensity);
      ctx.strokeStyle = rgba(SEA, a);
      ctx.lineWidth = b.r > 3.5 ? 1 : 0.8;
      ctx.beginPath();
      ctx.arc(x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = rgba([235, 250, 255], a * 0.9);   // 작은 반짝임
      ctx.beginPath();
      ctx.arc(x - b.r * 0.35, b.y - b.r * 0.35, Math.max(0.5, b.r * 0.25), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 다른 감정 글자와 겹치지 않도록, 몇 군데를 뽑아 보고 가장 넉넉한 자리에 띄운다
  function roomyPlace(live) {
    let best = null, bestGap = -1;
    for (let k = 0; k < 12; k++) {
      const x = rand(0.02, 0.9) * W, y = rand(0.34, 0.92) * H;
      const spots = [...live.map((w) => [w.x, w.y]), ...avoid.map(([px, py]) => [px / 100 * W - 30, py / 100 * H])];
      const gap = Math.min(Infinity, ...spots.map(([sx, sy]) => Math.hypot((sx - x) / 2.2, sy - y)));
      if (gap > bestGap) { bestGap = gap; best = { x, y }; }
    }
    return best;
  }

  function poolWord(scatter) {
    // 이미 화면에 떠 있는 감정은 빼고 고른다 (같은 감정이 두 번 보이지 않게). 남은 게 없으면 빈 자리로 두었다가 다음에 다시
    const live = words.filter((w) => w && w.feel && w.text);
    const shown = new Set(live.map((w) => w.text));
    const free = live.length >= POOL_SHOW ? [] : pool.filter((t) => !shown.has(t));
    const size = rand(18, 30);
    const life = rand(16000, 26000);
    return {
      text: free.length ? pick(free) : "", ...roomyPlace(live),
      vx: rand(0.004, 0.01), vy: rand(-0.003, 0.002), size, color: Math.random() < 0.4 ? GOLD : IVORY,
      peak: rand(0.42, 0.62), born: performance.now() - (scatter ? rand(0, life * 0.6) : 0), life, sway: rand(0, Math.PI * 2),
      mine: false, feel: true,
    };
  }

  function makeWord(scatter, text) {
    if (pool && !text) return poolWord(scatter);
    const mine = Boolean(text);
    const size = mine ? rand(26, 38) : rand(13, 28);
    const life = mine ? rand(16000, 22000) : rand(14000, 26000);
    return {
      text: text || pickMemoryWord(),
      x: rand(-0.05, 1.0) * W,
      y: rand(0.08, 0.92) * H,
      vx: rand(0.004, 0.012),      // px/ms — 아주 천천히 오른쪽으로 (루프스테이션처럼)
      vy: rand(-0.004, 0.002),
      size,
      color: mine || Math.random() < 0.35 ? GOLD : IVORY,
      peak: mine ? 0.85 : rand(0.08, 0.18) * (size / 56 + 0.6),   // 메인 글씨와 함께 읽히지 않게 연하게 (2026-12-10)
      born: performance.now() - (scatter ? rand(0, life) : 0),
      life,
      sway: rand(0, Math.PI * 2),
      mine,
    };
  }

  function drawStaves(t) {
    for (const s of staves) {
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, rgba(GOLD, 0));
      grad.addColorStop(0.2, rgba(GOLD, s.alpha * intensity));
      grad.addColorStop(0.5, rgba(IVORY, s.alpha * 1.2 * intensity));
      grad.addColorStop(0.8, rgba(GOLD, s.alpha * intensity));
      grad.addColorStop(1, rgba(GOLD, 0));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1;
      const ph = s.phase + t * s.speed * 6;
      for (let line = 0; line < 5; line++) {
        const base = s.y + (line - 2) * s.gap;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 12) {
          const y = base
            + Math.sin(x * s.len + ph) * s.amp
            + Math.sin(x * s.len * 2.3 - ph * 1.3 + line * 0.15) * s.amp * 0.25;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }

  function drawDust(t, dt) {
    for (const d of dust) {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y < -4) { d.y = H + 4; d.x = rand(0, W); }
      if (d.x < -4) d.x = W + 4; else if (d.x > W + 4) d.x = -4;
      const a = (0.25 + 0.35 * Math.sin(t * d.tws + d.tw)) * intensity;
      if (a <= 0) continue;
      ctx.fillStyle = rgba(d.gold ? GOLD : SEA, a);   // 금빛 달빛 조각과 푸른 야광 플랑크톤
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function makeNote(scatter) {
    const life = rand(18000, 32000);
    return {
      text: pick(GLYPHS),
      x: rand(-0.05, 1.0) * W,
      y: rand(0.05, 0.95) * H,
      vx: rand(0.003, 0.01),
      vy: rand(-0.006, 0.001),
      size: rand(16, 34),
      color: Math.random() < 0.5 ? GOLD : IVORY,
      peak: rand(NOTE_ALPHA[0], NOTE_ALPHA[1]),
      born: performance.now() - (scatter ? rand(0, life) : 0),
      life,
      sway: rand(0, Math.PI * 2),
      tilt: rand(-0.25, 0.25),
    };
  }

  function drawNotes(t, dt) {
    ctx.textBaseline = "middle";
    ctx.shadowBlur = 0;
    for (let i = 0; i < notes.length; i++) {
      let n = notes[i];
      const age = (t - n.born) / n.life;
      if (age >= 1) { notes[i] = makeNote(false); continue; }
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      const fade = age < 0.3 ? age / 0.3 : age > 0.7 ? (1 - age) / 0.3 : 1;
      const a = n.peak * fade * intensity;
      if (a < 0.008) continue;
      ctx.save();
      ctx.translate(n.x, n.y + Math.sin(t * 0.0005 + n.sway) * 8);
      ctx.rotate(n.tilt + Math.sin(t * 0.0003 + n.sway) * 0.08);
      ctx.font = `${n.size}px ${serif}`;
      ctx.fillStyle = rgba(n.color, a);
      ctx.fillText(n.text, 0, 0);
      ctx.restore();
    }
  }

  function drawWords(t, dt) {
    ctx.textBaseline = "middle";
    for (let i = 0; i < words.length; i++) {
      let w = words[i];
      const age = (t - w.born) / w.life;
      if (age >= 1) {
        w = words[i] = makeWord(false, queued.shift());
        continue;
      }
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      // 천천히 나타났다가, 머물다가, 흩어진다
      const fade = age < 0.25 ? age / 0.25 : age > 0.7 ? (1 - age) / 0.3 : 1;
      const a = w.peak * fade * fade * (w.mine ? 1 : w.feel ? 1 - quiet * 0.8 : intensity);
      w.ha = 0;
      if (a < 0.01 || !w.text) continue;
      const y = w.y + Math.sin(t * 0.0004 + w.sway) * 6;
      // 영어는 기울인 세리프로 조금 작게 — 한글 낱말과 같은 무게로 보이게
      ctx.font = isLatin(w.text) ? `italic ${Math.round(w.size * 0.9)}px ${serif}` : `${w.size}px ${serif}`;
      ctx.shadowColor = rgba(w.color, Math.min(1, a * 1.6));
      ctx.shadowBlur = w.size * (w.mine ? 1.1 : w.feel ? 0.7 : 0.35);
      ctx.fillStyle = rgba(w.color, a);
      ctx.fillText(w.text, w.x, y);
      if (w.feel) { w.ha = a; w.hy = y; w.hw = ctx.measureText(w.text).width; }   // 눌렀는지 알아보기 위한 자리
    }
    ctx.shadowBlur = 0;
  }

  // ---------- 물고기 다섯 종이 한 마리씩: 멀리서 은은하게, 천천히 유유히 (2026-12-10)
  //   흰동가리 · 블루탱 · 노랑둥이(옐로탱) · 엔젤피시 · 카디널테트라
  const SPECIES = ["clown", "bluetang", "yellowtang", "angel", "tetra"];
  const SIZE = { clown: 1, bluetang: 1.15, yellowtang: 1.05, angel: 1.1, tetra: 0.6 };
  const fish = [];
  function makeFish(scatter, sp) {
    const depth = rand(0, 1);                                         // 0 = 가까이, 1 = 멀리
    const dir = Math.random() < 0.5 ? 1 : -1;
    const L = (58 - depth * 22 + rand(-4, 4)) * SIZE[sp];
    const x = scatter ? rand(0, W) : (dir > 0 ? -80 - rand(0, 500) : W + 80 + rand(0, 500));
    const y = rand(0.16, 0.88) * H;
    return { sp, x, baseY: y, y, dir, L, depth, speed: rand(0.011, 0.02) * (1 - depth * 0.35) * (sp === "tetra" ? 1.3 : 1),
      phase: rand(0, 6.28), yAmp: rand(8, 22), wag: rand(0.005, 0.008) * (sp === "tetra" ? 1.5 : 1), alpha: 0.58 - depth * 0.2, pause: 0 };
  }
  function seedFish() { fish.length = 0; for (const sp of SPECIES) fish.push(makeFish(true, sp)); }

  // 한 마리씩 작은 판에 온전히 그린 뒤 통째로 연하게 얹는다 (지느러미와 몸이 겹친 자리가 탁해지지 않게)
  const fishCv = document.createElement("canvas");
  const fctx = fishCv.getContext("2d");
  function fishBody(sp, L, wag) {
    const S = Math.ceil(L * 1.6 * dpr);
    if (fishCv.width !== S) { fishCv.width = fishCv.height = S; }
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, S, S);
    fctx.setTransform(dpr, 0, 0, dpr, S / 2 + L * 0.1 * dpr, S / 2);
    fishShape(fctx, sp, L, wag);
    fishLight(fctx, sp, L);
    return S;
  }
  // 입체: 그린 물고기 위에만 빛을 얹는다 — 위에서 비치는 햇빛, 둥근 몸의 그늘, 젖은 비늘의 반짝임, 등쪽 가장자리 빛
  function fishLight(c, sp, L) {
    const tall = sp === "angel" || sp === "yellowtang";
    c.save();
    c.globalCompositeOperation = "source-atop";
    let g = c.createRadialGradient(L * 0.12, -L * 0.16, L * 0.02, L * 0.02, 0, L * (tall ? 0.62 : 0.5));
    g.addColorStop(0, "rgba(255, 248, 230, 0.75)");
    g.addColorStop(0.35, "rgba(255, 240, 215, 0.12)");
    g.addColorStop(0.68, "rgba(0, 0, 0, 0.28)");
    g.addColorStop(1, "rgba(0, 10, 20, 0.75)");
    c.fillStyle = g; c.fillRect(-L, -L, L * 2, L * 2);
    g = c.createLinearGradient(0, -L * 0.5, 0, L * 0.5);             // 배 쪽은 물빛 그늘
    g.addColorStop(0, "rgba(255, 255, 255, 0)"); g.addColorStop(0.55, "rgba(0, 0, 0, 0)"); g.addColorStop(1, "rgba(0, 30, 40, 0.45)");
    c.fillStyle = g; c.fillRect(-L, -L, L * 2, L * 2);
    g = c.createLinearGradient(L * 0.45, 0, -L * 0.7, 0);            // 꼬리 쪽으로 갈수록 살짝 멀어지는 느낌
    g.addColorStop(0, "rgba(0, 0, 0, 0)"); g.addColorStop(1, "rgba(0, 20, 30, 0.3)");
    c.fillStyle = g; c.fillRect(-L, -L, L * 2, L * 2);
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "rgba(255, 255, 255, 0.7)";                        // 반짝이는 점
    c.beginPath(); c.ellipse(L * 0.16, -L * (tall ? 0.2 : 0.14), L * 0.06, L * 0.022, -0.35, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  function fishShape(c, sp, L, wag) {
    const K = [50, 34, 34];
    const ell = (x, y, rx, ry, rot, col, a = 1) => { c.fillStyle = rgba(col, a); c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); c.fill(); };
    const tail = (bx, col, h = 0.22, len = 0.26, fork = 0.2) => {
      c.save(); c.translate(bx, 0); c.rotate(wag); c.fillStyle = rgba(col, 1);
      c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(-L * len * 0.6, -L * h * 1.1, -L * len, -L * h);
      c.quadraticCurveTo(-L * (len - fork * 0.3), 0, -L * len, L * h);
      c.quadraticCurveTo(-L * len * 0.6, L * h * 1.1, 0, 0); c.fill(); c.restore();
    };
    const eye = (x, y, r = 0.035) => { ell(x, y, Math.max(1, L * r), Math.max(1, L * r), 0, [255, 252, 245], 0.9); ell(x + L * 0.006, y, Math.max(0.7, L * r * 0.6), Math.max(0.7, L * r * 0.6), 0, K, 0.95); };
    const shine = (x, y, rx, ry) => ell(x, y, L * rx, L * ry, -0.2, [255, 236, 200], 0.28);   // 햇빛이 비친 자리
    const body = (rx, ry, col, deco) => {
      c.save(); c.beginPath(); c.ellipse(0, 0, L * rx, L * ry, 0, 0, Math.PI * 2);
      c.fillStyle = rgba(col, 1); c.fill(); c.clip(); if (deco) deco(); c.restore();
    };
    if (sp === "clown") {
      const O = [255, 150, 72], Wt = [255, 248, 240];
      tail(-L * 0.36, O);
      ell(-L * 0.02, -L * 0.2, L * 0.22, L * 0.1, -0.1, O); ell(-L * 0.04, L * 0.19, L * 0.14, L * 0.07, 0.15, O);
      body(0.42, 0.25, O, () => {
        for (const [cx, bw] of [[0.2, 0.045], [-0.04, 0.06], [-0.31, 0.035]]) {
          c.fillStyle = rgba(Wt, 0.95); c.beginPath(); c.ellipse(L * cx, 0, L * bw, L * 0.3, 0, 0, Math.PI * 2); c.fill();
          c.strokeStyle = rgba(K, 0.4); c.lineWidth = Math.max(0.6, L * 0.02); c.stroke();
        }
      });
      shine(0.06, -0.1, 0.16, 0.05); eye(0.3, -0.04);
    } else if (sp === "bluetang") {
      const B = [64, 118, 228], Y = [255, 214, 72], N = [22, 30, 70];
      tail(-L * 0.38, Y, 0.2, 0.22, 0.4);
      ell(-L * 0.04, -L * 0.22, L * 0.32, L * 0.07, 0, B); ell(-L * 0.06, L * 0.22, L * 0.26, L * 0.06, 0, B);
      body(0.42, 0.28, B, () => {
        c.fillStyle = rgba(N, 0.85); c.beginPath();                  // 등을 따라 휘는 짙은 무늬
        c.moveTo(L * 0.28, -L * 0.1);
        c.quadraticCurveTo(L * 0.02, -L * 0.3, -L * 0.36, -L * 0.04);
        c.quadraticCurveTo(-L * 0.1, -L * 0.02, -L * 0.02, L * 0.06);
        c.quadraticCurveTo(L * 0.12, -L * 0.14, L * 0.28, -L * 0.1); c.fill();
      });
      ell(L * 0.08, L * 0.08, L * 0.07, L * 0.03, 0.4, Y, 0.9);      // 노란 가슴지느러미
      shine(0.12, -0.14, 0.12, 0.04); eye(0.3, -0.06);
    } else if (sp === "yellowtang") {
      const Y = [255, 212, 76];
      tail(-L * 0.3, Y, 0.18, 0.18, 0.3);
      c.fillStyle = rgba(Y, 1);                                       // 크고 둥근 위아래 지느러미
      c.beginPath(); c.moveTo(L * 0.2, -L * 0.2); c.quadraticCurveTo(-L * 0.05, -L * 0.52, -L * 0.3, -L * 0.08); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(L * 0.18, L * 0.2); c.quadraticCurveTo(-L * 0.05, L * 0.5, -L * 0.3, L * 0.08); c.closePath(); c.fill();
      body(0.34, 0.3, Y, () => ell(-L * 0.27, 0, L * 0.02, L * 0.05, 0, [255, 255, 250], 0.9));
      ell(L * 0.36, L * 0.04, L * 0.07, L * 0.035, 0.2, Y);           // 뾰족한 주둥이
      shine(0.06, -0.12, 0.14, 0.05); eye(0.22, -0.08);
    } else if (sp === "angel") {
      const P = [238, 232, 214], D = [60, 52, 50];
      tail(-L * 0.24, P, 0.16, 0.16, 0.2);
      c.fillStyle = rgba(P, 0.95);                                    // 길게 늘어진 지느러미
      c.beginPath(); c.moveTo(L * 0.14, -L * 0.24); c.quadraticCurveTo(-L * 0.02, -L * 0.62, -L * 0.34, -L * 0.6); c.quadraticCurveTo(-L * 0.12, -L * 0.3, -L * 0.2, -L * 0.1); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(L * 0.14, L * 0.24); c.quadraticCurveTo(-L * 0.02, L * 0.62, -L * 0.34, L * 0.6); c.quadraticCurveTo(-L * 0.12, L * 0.3, -L * 0.2, L * 0.1); c.closePath(); c.fill();
      body(0.3, 0.3, P, () => {
        for (const cx of [0.17, -0.02, -0.2]) { c.fillStyle = rgba(D, 0.8); c.fillRect(L * (cx - 0.035), -L * 0.4, L * 0.07, L * 0.8); }
      });
      shine(0.04, -0.12, 0.12, 0.05); eye(0.2, -0.05);
    } else {   // tetra
      const R = [235, 82, 90], Nb = [90, 210, 255], S0 = [200, 210, 220];
      tail(-L * 0.4, S0, 0.14, 0.2, 0.4);
      body(0.45, 0.15, S0, () => {
        c.fillStyle = rgba(R, 0.95); c.fillRect(-L * 0.5, 0, L, L * 0.2);
        c.fillStyle = rgba(Nb, 0.95); c.fillRect(-L * 0.5, -L * 0.06, L, L * 0.06);
      });
      eye(0.32, -0.03, 0.04);
    }
  }
  function drawFish(t, dt) {
    if (!fish.length) seedFish();
    const vis = 0.55 + 0.45 * intensity;
    ctx.shadowBlur = 0;
    for (let i = 0; i < fish.length; i++) {
      const f = fish[i];
      // 가끔 멈칫했다가 다시 (자연스러운 헤엄)
      if (f.pause > 0) f.pause -= dt; else if (Math.random() < dt / 9000) f.pause = rand(600, 1800);
      const go = f.pause > 0 ? 0.25 : 1;
      f.x += f.dir * f.speed * go * dt;
      f.y = f.baseY + Math.sin(t * 0.0005 + f.phase) * f.yAmp;
      if ((f.dir > 0 && f.x > W + 120) || (f.dir < 0 && f.x < -120)) { fish[i] = makeFish(false, f.sp); continue; }
      ctx.save();
      ctx.globalAlpha = f.alpha * vis;
      if (f.depth > 0.5) ctx.filter = "blur(0.8px)";
      ctx.translate(f.x, f.y);
      ctx.scale(f.dir, 1);
      ctx.rotate(Math.cos(t * 0.0005 + f.phase) * 0.12);   // 오르내릴 때 고개도 살짝
      const S = fishBody(f.sp, f.L, Math.sin(t * f.wag * (go < 1 ? 0.5 : 1) + f.phase) * 0.35);
      ctx.drawImage(fishCv, -S / 2 / dpr - f.L * 0.1, -S / 2 / dpr, S / dpr, S / dpr);
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.filter = "none";
  }

  let last = performance.now();
  function frame(t) {
    const dt = Math.min(64, t - last);
    last = t;
    const target = INTENSITY[document.body.dataset.screen] ?? 1;
    intensity += (target - intensity) * Math.min(1, dt / 900);
    quiet += (quietTarget - quiet) * Math.min(1, dt / 900);
    ctx.clearRect(0, 0, W, H);
    drawRays(t);
    drawSurface(t);
    drawStaves(t);
    drawBubbles(t, dt);
    drawDust(t, dt);
    drawFish(t, dt);
    drawNotes(t, dt);   // 음표는 낱말 뒤에
    drawWords(t, dt);
    if (!reduce) requestAnimationFrame(frame);
  }

  window.addEventListener("resize", () => { resize(); if (reduce) frame(performance.now()); });
  resize();
  requestAnimationFrame(frame);

  window.somAmbient = {
    // 참여 화면의 언어 (ko·en·ja·zh) — 떠다니는 기억 낱말을 그 언어로 바꾼다
    setLang(next) {
      lang = next in LOCAL || next === "en" ? next : "ko";
      serif = readSerif();
      if (!pool) words = words.map((w) => (w.mine ? w : makeWord(true)));
      if (reduce) frame(performance.now());
    },
    // 감정 건지기 화면: 배경 낱말을 이 감정들로 바꾼다 (null = 평소 낱말로 되돌림)
    setPool(list, keepClear = []) {
      avoid = keepClear;
      const next = list && list.length ? [...list] : null;
      if (!next && !pool) return;   // 이미 평소 낱말이면 그대로 (화면을 넘길 때마다 글자가 바뀌지 않게)
      pool = next;
      quietTarget = quiet = 0;
      for (let i = 0; i < words.length; i++) words[i] = { text: "" };
      for (let i = 0; i < words.length; i++) words[i] = makeWord(true);   // 하나씩 채워 같은 감정이 겹치지 않게
      if (reduce) frame(performance.now());
    },
    // 감정을 다 건졌을 때: 배경 감정 글자가 뒤로 물러난다
    calm(on = true) { quietTarget = on ? 1 : 0; },
    // (x, y) 에 또렷하게 보이는 감정 낱말이 있으면 { text, x, y } — peek 이 아니면 그 낱말을 건져 내어 배경에서 뺀다
    hit(x, y, peek = false) {
      if (!pool) return null;
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (!w.feel || !w.text || !(w.ha > 0.14)) continue;
        const pad = 12, half = w.size * 0.6 + pad;
        if (x < w.x - pad || x > w.x + w.hw + pad || y < w.hy - half || y > w.hy + half) continue;
        const found = { text: w.text, x: w.x + w.hw / 2, y: w.hy, size: w.size };
        if (!peek) {
          pool = pool.filter((t) => t !== w.text);
          words[i] = makeWord(false);
        }
        return found;
      }
      return null;
    },
    // 참여자의 이야기에서 나온 낱말을 금빛으로 띄운다
    add(list) {
      for (const label of list || []) {
        // 같은 주제를 한국어와 영어로 하나씩
        const local = lang === "en" ? null : lang === "ko" ? label : (window.I18N ? window.I18N.name("theme", label) : label);
        for (const text of [local, THEME_EN[label]]) if (text && !queued.includes(text)) queued.push(String(text));
      }
      // 기다리지 않도록 가장 오래된 낱말 자리를 바로 내준다
      while (queued.length) {
        let oldest = -1;
        for (let i = 0; i < words.length; i++) {
          if (!words[i].mine && (oldest < 0 || words[i].born < words[oldest].born)) oldest = i;
        }
        if (oldest < 0) break;
        words[oldest] = makeWord(false, queued.shift());
      }
      if (reduce) frame(performance.now());
    },
  };
})();
