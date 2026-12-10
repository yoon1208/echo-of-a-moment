// 3D 기억구슬: 구슬 색으로 물든 유리구슬 안에, 말의 의미와 목소리 특징으로 만든 문양이 빛 알갱이로 떠 있다.
// (유리 안에 레이저로 새긴 크리스털처럼) three.js r128 — web/vendor/three.min.js, 인터넷 없이 동작
//
// 문양 고르기 (의미)
//   1) 문장에 나온 낱말 (고양이, 바다, 별 …)          → 그 모양
//   2) 낱말이 없으면 문장의 주제([meaning] themes)    → 주제의 모양
//   3) 그것도 없으면 목소리로만 그린 추상 무늬 8가지 중 하나 (장미곡선·만다라·은하·리본·연꽃·물결·별자리·겹꽃)
//   문양 둘레에는 씨앗으로 고른 장식 테두리가 밝은 빛으로 함께 떠 있다.
//   정서([emotion])는 문양 둘레의 빛 알갱이 움직임: 기쁨 반짝임, 평온 잔물결, 슬픔 떨어지는 물방울 …
// 목소리 특징 (bead.levels, 0~1)
//   말 속도 → 도는 속도 / 음높이 변화 → 문양의 일렁임 / 음절 길이 → 빛 알갱이 크기
//   강세 차이 → 문양의 입체 두께 / 음색 밝기 → 빛의 세기(밝을수록 하얗게)
// 같은 문장·목소리면 같은 구슬이 나오도록 문장으로 씨앗(seed)을 만든다. 문장은 이 화면 밖으로 보내지 않는다.
"use strict";

(function () {
  // ---------------------------------------------------------------- 문양 고르기

  // [낱말들, 문양, 화면에 쓸 이름]
  const WORD_MOTIFS = [
    [["고양이", "냥이"], "cat", "고양이"],
    [["강아지", "멍멍", "댕댕", "반려견"], "dog", "강아지"],
    [["나비"], "butterfly", "나비"],
    [["물고기", "고래", "금붕어", "돌고래"], "fish", "물고기"],
    [["새가", "새를", "새소리", "참새", "비둘기", "갈매기", "새처럼"], "bird", "날아가는 새"],
    [["생일", "케이크", "촛불"], "cake", "생일 케이크"],
    [["노래", "음악", "피아노", "기타", "악기", "합창"], "music", "음표"],
    [["여행", "비행기", "떠났", "공항"], "plane", "종이비행기"],
    [["비가", "빗소리", "장마", "우산", "빗방울"], "rain", "구름과 빗방울"],
    [["눈사람", "눈송이", "함박눈", "눈이 와", "눈이 내"], "snow", "눈송이"],
    [["별", "별빛"], "star", "별"],
    [["달빛", "보름달", "반달", "달이", "달을", "초승달"], "moon", "달과 별"],
    [["햇살", "햇빛", "태양", "해가", "노을", "해돋이"], "sun", "햇살"],
    [["꽃", "벚꽃", "장미", "해바라기"], "flower", "꽃"],
    [["민들레", "바람", "홀씨"], "dandelion", "바람에 날리는 민들레"],
    [["편지", "엽서", "전하고"], "letter", "편지"],
    [["우주", "은하", "꿈을", "꿈이", "꿈은"], "galaxy", "은하"],
    [["조개", "소라", "모래"], "shell", "소라"],
    [["깃털", "할머니", "할아버지", "돌아가"], "feather", "깃털"],
    [["산에", "산을", "등산", "언덕", "산이"], "mountain", "산과 달"],
    [["나무", "숲"], "tree", "나무"],
    [["나뭇잎", "단풍", "낙엽"], "leaf", "나뭇잎"],
    [["파도", "바다", "바닷", "해변", "수영"], "wave", "겹겹의 물결"],
    [["평화", "편안", "고요", "연꽃"], "lotus", "연꽃"],
    [["사랑", "고마", "감사", "소중"], "heart", "마음"],
    [["우리 집", "집에", "집으로", "고향"], "house", "집"],
  ];

  const THEME_MOTIFS = {
    "바다·물": ["wave", "겹겹의 물결"], "하늘·밤": ["moon", "달과 별"], "자연·식물": ["flower", "꽃"],
    "해·여름": ["sun", "햇살"], "겨울·처음": ["snow", "눈송이"], "가족·사람": ["heart", "마음"],
    "집·일상": ["house", "집"], "고마움·다짐": ["lotus", "연꽃"],
  };

  // 정서 → 둘레의 빛 알갱이 [움직임, 화면 설명]
  const EMOTION_AURA = {
    "기쁨": ["sparkle", "반짝이는 빛"], "고마움·사랑": ["glow", "따뜻하게 감도는 빛"], "평온": ["ripple", "잔잔한 물결"],
    "희망·다짐": ["rise", "위로 떠오르는 빛"], "그리움": ["orbit", "맴도는 별똥별"], "슬픔": ["fall", "천천히 떨어지는 물방울"],
    "미안함": ["fall", "천천히 떨어지는 물방울"], "걱정·두려움": ["swirl", "소용돌이"], "속상함": ["swirl", "소용돌이"],
  };

  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 문장 속에서 낱말이 들어 있는 어절 전체를 따옴표로 ('고마' → '고마웠어'라는), 받침에 맞춰 이라는/라는
  function quoteWord(text, hit) {
    let word = (text.split(" ").find((w) => w.includes(hit.trim())) || hit).replace(/[^\p{L}\p{N}]/gu, "") || hit.trim();
    for (const j of ["에서", "에게", "으로", "이랑", "하고", "이가", "이를", "이는", "을", "를", "이", "가", "은", "는", "와", "과", "랑", "도", "의", "에", "로"]) {
      // 조사 떼기: 바다에서 → 바다, 꽃을 → 꽃, 고양이가 → 고양이 (낱말이 남는 경우만)
      if (word.endsWith(j) && word.slice(0, -j.length).includes(hit.trim())) { word = word.slice(0, -j.length); break; }
    }
    const last = word.charCodeAt(word.length - 1);
    const batchim = last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0;
    return `'${word}'${batchim ? "이라는" : "라는"}`;
  }

  const lv = (levels, k) => (levels && levels[k] != null ? levels[k] : 0.5);

  function choose(spec) {
    const text = (spec.sentence || "").replace(/\s+/g, " ");
    let motif = null, why = "", whyKind = "voice", whyWord = "", whyTheme = "";
    for (const [words, kind, label] of WORD_MOTIFS) {
      const hit = words.find((w) => text.includes(w));
      if (hit) { motif = { kind, label }; why = `${quoteWord(text, hit)} 말에서`; whyKind = "word"; whyWord = hit.trim(); break; }
    }
    if (!motif) {
      const theme = (spec.themes || []).find((t) => THEME_MOTIFS[t]);
      if (theme) { motif = { kind: THEME_MOTIFS[theme][0], label: THEME_MOTIFS[theme][1] }; why = `'${theme}' 이야기에서`; whyKind = "theme"; whyTheme = theme; }
    }
    if (!motif) { motif = { kind: "abstract", label: "목소리로 그린 무늬" }; why = "목소리의 높낮이와 빠르기로"; }
    const emo = (spec.emotions || []).find((e) => EMOTION_AURA[e]);
    const aura = emo ? { kind: EMOTION_AURA[emo][0], label: EMOTION_AURA[emo][1], why: emo } : { kind: "dust", label: "고요한 빛 먼지", why: null };
    return { motif, why, aura, whyKind, whyWord, whyTheme };
  }

  // 목소리 특징 → 화면에 보여 줄 한 줄
  function voiceLine(levels) {
    const parts = [];
    const rate = lv(levels, "rate"), bright = lv(levels, "brightness"), pitch = lv(levels, "pitch"), stress = lv(levels, "stress");
    parts.push(rate > 0.6 ? "말이 빨라 빠르게 돌고" : rate < 0.35 ? "말이 느긋해 천천히 돌고" : "알맞은 빠르기로 돌고");
    parts.push(bright > 0.6 ? "목소리가 밝아 환하게 빛나요" : bright < 0.35 ? "목소리가 차분해 은은하게 빛나요" : "부드럽게 빛나요");
    const extra = pitch > 0.6 ? "높낮이가 커서 문양이 일렁여요." : stress > 0.6 ? "힘주어 말해 문양이 도톰해요." : "";
    return `${parts.join(", ")}. ${extra}`.trim();
  }

  // ---------------------------------------------------------------- 문양 그리기 (2D 캔버스 → 빛 알갱이)

  const S = 640;   // 그리기 캔버스 크기 (가는 선까지 또렷하게). 그리는 좌표는 가운데 (0,0), 반지름 약 100

  function star(ctx, x, y, r, n = 5, inner = 0.45) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? r * inner : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }

  function cut(ctx, fn) {
    ctx.save(); ctx.globalCompositeOperation = "destination-out"; fn(); ctx.restore();
  }

  function ellipse(ctx, x, y, rx, ry, rot = 0) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
  }

  const DRAW = {
    fish(ctx) {
      ctx.beginPath();
      ctx.moveTo(-72, 0); ctx.bezierCurveTo(-40, -52, 30, -46, 52, 0); ctx.bezierCurveTo(30, 46, -40, 52, -72, 0); ctx.fill();
      ctx.beginPath(); ctx.moveTo(44, 0); ctx.lineTo(88, -34); ctx.lineTo(78, 0); ctx.lineTo(88, 34); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-10, -36); ctx.quadraticCurveTo(8, -62, 26, -30); ctx.fill();
      cut(ctx, () => { ellipse(ctx, -46, -8, 7, 7); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-20, 0, 30, -0.9, 0.9); ctx.stroke(); });
      ctx.lineWidth = 6; ctx.lineCap = "round";
      for (const y of [64, 82]) {
        ctx.beginPath();
        for (let x = -90; x <= 90; x += 4) ctx.lineTo(x, y + Math.sin(x / 13 + y) * 6);
        ctx.stroke();
      }
      ellipse(ctx, -78, -46, 5, 5); ellipse(ctx, -66, -60, 3.5, 3.5);   // 물방울
    },
    moon(ctx) {
      ellipse(ctx, -12, 4, 62, 62);
      cut(ctx, () => ellipse(ctx, 18, -14, 56, 56));
      star(ctx, 46, -46, 18); star(ctx, 66, 30, 10); star(ctx, 22, 60, 7);
    },
    star(ctx) {
      star(ctx, 0, 6, 78, 5, 0.46);
      cut(ctx, () => star(ctx, 0, 8, 40, 5, 0.46));
      star(ctx, 0, 8, 22, 5, 0.46);
      star(ctx, -70, -62, 9); star(ctx, 72, -54, 7);
    },
    sun(ctx) {
      ellipse(ctx, 0, 0, 36, 36);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.save(); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(48, -8); ctx.lineTo(88, 0); ctx.lineTo(48, 8); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      cut(ctx, () => { ellipse(ctx, -12, -6, 5, 5); ellipse(ctx, 12, -6, 5, 5); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 4, 14, 0.3, Math.PI - 0.3); ctx.stroke(); });
    },
    snow(ctx) {
      ctx.lineWidth = 9; ctx.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        ctx.save(); ctx.rotate((i / 6) * Math.PI * 2);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -86); ctx.stroke();
        for (const [y, l] of [[-40, 22], [-64, 16]]) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(-l, y - l); ctx.moveTo(0, y); ctx.lineTo(l, y - l); ctx.stroke();
        }
        ctx.restore();
      }
      ellipse(ctx, 0, 0, 14, 14);
    },
    heart(ctx) {
      const h = (s, dx, dy) => {
        ctx.beginPath(); ctx.moveTo(dx, dy + 30 * s);
        ctx.bezierCurveTo(dx - 70 * s, dy - 20 * s, dx - 40 * s, dy - 70 * s, dx, dy - 36 * s);
        ctx.bezierCurveTo(dx + 40 * s, dy - 70 * s, dx + 70 * s, dy - 20 * s, dx, dy + 30 * s); ctx.fill();
      };
      h(1.25, -6, 14);
      cut(ctx, () => h(0.8, -6, 10));
      h(0.55, -6, 6);
      h(0.45, 58, -54);
    },
    house(ctx) {
      ctx.beginPath(); ctx.moveTo(-74, -6); ctx.lineTo(0, -78); ctx.lineTo(74, -6); ctx.closePath(); ctx.fill();
      ctx.fillRect(-56, -10, 112, 82);
      ctx.fillRect(34, -72, 16, 34);   // 굴뚝
      cut(ctx, () => { ctx.fillRect(-14, 24, 28, 48); ctx.fillRect(-46, 6, 22, 20); ctx.fillRect(24, 6, 22, 20); ellipse(ctx, 0, -32, 11, 11); });
      for (const [x, y, r] of [[58, -92, 6], [70, -104, 8], [86, -112, 10]]) ellipse(ctx, x, y, r, r);   // 연기
    },
    bird(ctx) {
      ellipse(ctx, 0, 10, 40, 22, -0.15);
      ellipse(ctx, 38, -4, 17, 15);
      ctx.beginPath(); ctx.moveTo(52, -6); ctx.lineTo(74, -2); ctx.lineTo(53, 4); ctx.fill();   // 부리
      ctx.beginPath(); ctx.moveTo(-34, 14); ctx.lineTo(-82, -6); ctx.lineTo(-74, 22); ctx.closePath(); ctx.fill();   // 꼬리
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.bezierCurveTo(-40, -70, 10, -96, 30, -74); ctx.bezierCurveTo(10, -50, 12, -20, 14, 2); ctx.fill();   // 날개
      cut(ctx, () => ellipse(ctx, 42, -8, 3.5, 3.5));
      ctx.lineWidth = 5; ctx.lineCap = "round";
      for (const [x, y] of [[-60, -66], [-80, -40]]) { ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.quadraticCurveTo(x - 5, y - 8, x, y); ctx.quadraticCurveTo(x + 5, y - 8, x + 10, y); ctx.stroke(); }
    },
    cat(ctx) {
      ellipse(ctx, 0, 10, 64, 56);
      ctx.beginPath(); ctx.moveTo(-58, -14); ctx.lineTo(-48, -84); ctx.lineTo(-10, -44); ctx.fill();
      ctx.beginPath(); ctx.moveTo(58, -14); ctx.lineTo(48, -84); ctx.lineTo(10, -44); ctx.fill();
      cut(ctx, () => {
        ellipse(ctx, -24, 0, 9, 13); ellipse(ctx, 24, 0, 9, 13);
        ctx.beginPath(); ctx.moveTo(-7, 22); ctx.lineTo(7, 22); ctx.lineTo(0, 30); ctx.fill();
        ctx.lineWidth = 3.5;
        for (const s of [-1, 1]) for (const dy of [-6, 4]) { ctx.beginPath(); ctx.moveTo(s * 18, 32); ctx.lineTo(s * 70, 32 + dy * 2); ctx.stroke(); }
      });
    },
    dog(ctx) {
      ellipse(ctx, 0, 6, 54, 58);
      ellipse(ctx, -58, 4, 18, 42, 0.35); ellipse(ctx, 58, 4, 18, 42, -0.35);
      ellipse(ctx, 0, 38, 30, 22);
      cut(ctx, () => { ellipse(ctx, -20, -8, 8, 9); ellipse(ctx, 20, -8, 8, 9); ellipse(ctx, 0, 28, 11, 8); ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(0, 36); ctx.lineTo(0, 46); ctx.stroke(); });
    },
    butterfly(ctx) {
      ellipse(ctx, -38, -26, 40, 30, -0.5); ellipse(ctx, 38, -26, 40, 30, 0.5);
      ellipse(ctx, -30, 30, 26, 20, 0.5); ellipse(ctx, 30, 30, 26, 20, -0.5);
      cut(ctx, () => { ellipse(ctx, -42, -28, 13, 10, -0.5); ellipse(ctx, 42, -28, 13, 10, 0.5); ellipse(ctx, -30, 32, 8, 6); ellipse(ctx, 30, 32, 8, 6); ctx.fillRect(-7, -60, 14, 120); });
      ellipse(ctx, 0, 4, 6, 50);
      ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-2, -44); ctx.quadraticCurveTo(-10, -72, -26, -78); ctx.moveTo(2, -44); ctx.quadraticCurveTo(10, -72, 26, -78); ctx.stroke();
    },
    flower(ctx, rnd) {
      const n = 5 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        ellipse(ctx, Math.cos(a) * 40, Math.sin(a) * 40 - 14, 30, 16, a);
      }
      cut(ctx, () => ellipse(ctx, 0, -14, 20, 20));
      ellipse(ctx, 0, -14, 12, 12);
      ctx.lineWidth = 7; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(0, 28); ctx.quadraticCurveTo(8, 60, -2, 94); ctx.stroke();
      ellipse(ctx, 18, 66, 18, 8, -0.6);
    },
    leaf(ctx) {
      ctx.beginPath(); ctx.moveTo(-60, 70); ctx.bezierCurveTo(-90, -10, -10, -90, 70, -76); ctx.bezierCurveTo(70, 10, 10, 80, -60, 70); ctx.fill();
      cut(ctx, () => {
        ctx.lineWidth = 5; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-56, 66); ctx.quadraticCurveTo(0, 0, 60, -66); ctx.stroke();
        for (let i = 1; i < 5; i++) {
          const t = i / 5, x = -56 + 116 * t, y = 66 - 132 * t;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 26, y - 4); ctx.moveTo(x, y); ctx.lineTo(x + 4, y + 26); ctx.stroke();
        }
      });
    },
    rain(ctx) {
      for (const [x, y, r] of [[-34, -30, 30], [6, -46, 38], [44, -26, 28], [0, -16, 34]]) ellipse(ctx, x, y, r, r * 0.86);
      const drop = (x, y, s) => { ctx.beginPath(); ctx.moveTo(x, y - 14 * s); ctx.quadraticCurveTo(x + 10 * s, y, x, y + 8 * s); ctx.quadraticCurveTo(x - 10 * s, y, x, y - 14 * s); ctx.fill(); };
      for (const [x, y, s] of [[-40, 40, 1.1], [-10, 62, 1.3], [22, 44, 1.0], [48, 70, 1.2], [-30, 88, 0.9], [10, 96, 0.8]]) drop(x, y, s);
    },
    music(ctx) {
      ellipse(ctx, -42, 50, 22, 16, -0.4); ellipse(ctx, 40, 34, 22, 16, -0.4);
      ctx.fillRect(-26, -50, 9, 100); ctx.fillRect(56, -66, 9, 100);
      ctx.beginPath(); ctx.moveTo(-26, -50); ctx.lineTo(65, -66); ctx.lineTo(65, -44); ctx.lineTo(-26, -28); ctx.closePath(); ctx.fill();
      cut(ctx, () => { ellipse(ctx, -42, 50, 10, 6, -0.4); ellipse(ctx, 40, 34, 10, 6, -0.4); });
      star(ctx, -70, -50, 8); star(ctx, 82, 74, 6);
    },
    plane(ctx) {
      ctx.beginPath(); ctx.moveTo(-80, 10); ctx.lineTo(84, -50); ctx.lineTo(10, 30); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, 30); ctx.lineTo(84, -50); ctx.lineTo(30, 70); ctx.closePath(); ctx.fill();
      cut(ctx, () => { ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(84, -50); ctx.lineTo(10, 30); ctx.stroke(); });
      ctx.lineWidth = 5; ctx.setLineDash([10, 9]); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-20, 50); ctx.bezierCurveTo(-60, 90, -100, 40, -86, 70); ctx.stroke(); ctx.setLineDash([]);
    },
    cake(ctx) {
      ctx.fillRect(-70, 20, 140, 54); ctx.fillRect(-50, -20, 100, 40);
      cut(ctx, () => { ctx.lineWidth = 5; ctx.beginPath(); for (let x = -70; x <= 70; x += 4) ctx.lineTo(x, 34 + Math.sin(x / 8) * 5); ctx.stroke(); });
      for (const x of [-30, 0, 30]) { ctx.fillRect(x - 4, -54, 8, 32); ctx.beginPath(); ctx.moveTo(x, -78); ctx.quadraticCurveTo(x + 9, -64, x, -58); ctx.quadraticCurveTo(x - 9, -64, x, -78); ctx.fill(); }
    },
    galaxy(ctx, rnd) {
      const arms = 3 + Math.floor(rnd() * 3);
      ctx.lineCap = "round";
      for (let a = 0; a < arms; a++) {
        for (let t = 0.04; t <= 1; t += 0.012) {
          const ang = (a / arms) * Math.PI * 2 + t * 4.4, r = 96 * t;
          ellipse(ctx, Math.cos(ang) * r + (rnd() - 0.5) * 7, Math.sin(ang) * r + (rnd() - 0.5) * 7, 3.2 * (1.25 - t), 3.2 * (1.25 - t));
        }
      }
      ellipse(ctx, 0, 0, 13, 13);
      for (let i = 0; i < 16; i++) star(ctx, (rnd() - 0.5) * 180, (rnd() - 0.5) * 180, 2 + rnd() * 4, 4, 0.35);
    },
    lotus(ctx) {
      ctx.lineWidth = 3.2; ctx.lineJoin = "round"; ctx.lineCap = "round";
      const petal = (a, len, w) => {
        ctx.save(); ctx.translate(0, 38); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-w, -len * 0.42, -w * 0.45, -len * 0.86, 0, -len);
        ctx.bezierCurveTo(w * 0.45, -len * 0.86, w, -len * 0.42, 0, 0); ctx.stroke();
        ctx.restore();
      };
      for (const a of [-1.3, 1.3]) petal(a, 92, 22);
      for (const a of [-0.8, 0.8]) petal(a, 112, 28);
      for (const a of [-0.34, 0.34]) petal(a, 124, 30);
      petal(0, 128, 28);
      for (const [y, w] of [[62, 70], [80, 46]]) {
        ctx.beginPath();
        for (let x = -w; x <= w; x += 3) ctx.lineTo(x, y + Math.sin(x / 11 + y) * 3);
        ctx.stroke();
      }
    },
    wave(ctx) {
      ctx.lineWidth = 2.8; ctx.lineCap = "round";
      const R = 46;
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, 98, 0, Math.PI * 2); ctx.clip();
      for (let row = -3; row <= 3; row++) {   // 뒤(위) 줄부터: 앞줄 물결이 뒷줄을 가린다 (청해파)
        for (let col = -3; col <= 3; col++) {
          const x = col * R + (row % 2 ? R / 2 : 0), y = row * (R * 0.52) + R * 0.5;
          cut(ctx, () => ellipse(ctx, x, y, R, R));
          for (const r of [R, R * 0.68, R * 0.36]) { ctx.beginPath(); ctx.arc(x, y, r, Math.PI, Math.PI * 2); ctx.stroke(); }
        }
      }
      ctx.restore();
    },
    dandelion(ctx, rnd) {
      ctx.lineWidth = 2.4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-10, 8); ctx.quadraticCurveTo(-26, 60, -8, 104); ctx.stroke();
      const seed = (x, y, a, r, w) => {
        const ex = x + Math.cos(a) * r, ey = y + Math.sin(a) * r;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
        for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(a + k * 0.42) * w, ey + Math.sin(a + k * 0.42) * w); ctx.stroke(); }
      };
      for (let i = 0; i < 17; i++) seed(-10, 4, (i / 17) * Math.PI * 2 + rnd() * 0.08, 48 + rnd() * 8, 13);
      ellipse(ctx, -10, 4, 6, 6);
      for (const [x, y, a] of [[56, -62, -0.5], [78, -24, -0.2], [34, -92, -0.9]]) seed(x, y, a, 18, 9);
    },
    letter(ctx) {
      ctx.lineWidth = 5.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.strokeRect(-78, -46, 156, 100);
      ctx.beginPath(); ctx.moveTo(-78, -46); ctx.lineTo(0, 16); ctx.lineTo(78, -46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-78, 54); ctx.lineTo(-20, -2); ctx.moveTo(78, 54); ctx.lineTo(20, -2); ctx.stroke();
      const h = (x, y, k) => { ctx.beginPath(); ctx.moveTo(x, y + 10 * k); ctx.bezierCurveTo(x - 22 * k, y - 6 * k, x - 12 * k, y - 22 * k, x, y - 11 * k); ctx.bezierCurveTo(x + 12 * k, y - 22 * k, x + 22 * k, y - 6 * k, x, y + 10 * k); ctx.fill(); };
      h(0, 16, 0.85); h(58, -74, 0.7); h(82, -92, 0.42);
    },
    shell(ctx) {
      ctx.lineWidth = 5; ctx.lineCap = "round";
      ctx.beginPath();
      for (let t = 0; t <= 1; t += 0.004) { const a = t * Math.PI * 5.6, r = 4 + 80 * t * t; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.stroke();
      ctx.lineWidth = 2.6;
      for (let t = 0.2; t <= 1; t += 0.03) {
        const a = t * Math.PI * 5.6, r = 4 + 80 * t * t, q = 4 + 80 * (t - 0.35) * (t - 0.35);
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); ctx.stroke();
      }
    },
    feather(ctx) {
      ctx.save(); ctx.rotate(0.45);
      ctx.lineWidth = 4; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(0, 96); ctx.lineTo(0, -92); ctx.stroke();
      ctx.lineWidth = 2.5;
      for (let y = -86; y <= 50; y += 6.5) {
        const t = (y + 86) / 136, w = 40 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.08));
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, y + 16); ctx.quadraticCurveTo(s * w * 0.6, y + 8, s * w, y - 7); ctx.stroke(); }
      }
      ctx.restore();
    },
    mountain(ctx) {
      ctx.lineWidth = 4.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
      const peaks = (pts) => { ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke(); };
      peaks([[-94, 56], [-48, -8], [-22, 22], [18, -48], [54, 8], [70, -8], [94, 56]]);
      peaks([[-94, 74], [-58, 34], [-22, 62], [20, 18], [62, 64], [94, 40]]);
      for (let x = -86; x < 90; x += 22) { ctx.beginPath(); for (let i = 0; i <= 10; i++) ctx.lineTo(x + i * 1.8, 90 + Math.sin(i * 0.9) * 2); ctx.stroke(); }
      ellipse(ctx, 50, -66, 17, 17);
      cut(ctx, () => ellipse(ctx, 58, -71, 15, 15));
      star(ctx, -52, -62, 7); star(ctx, -18, -82, 4); star(ctx, 82, -30, 4);
    },
    tree(ctx, rnd) {
      ctx.lineCap = "round";
      const branch = (x, y, a, len, w, d) => {
        const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
        ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
        if (d === 0) { ellipse(ctx, ex, ey, 5 + rnd() * 2, 3.5, a); return; }
        branch(ex, ey, a - 0.38 - rnd() * 0.18, len * 0.76, w * 0.68, d - 1);
        branch(ex, ey, a + 0.34 + rnd() * 0.2, len * 0.74, w * 0.68, d - 1);
      };
      branch(0, 96, -Math.PI / 2, 44, 9, 6);
    },
    abstract(ctx, rnd, levels) {
      const pattern = Math.floor(rnd() * 8);
      if (pattern === 1) return ABSTRACT.mandala(ctx, rnd, levels);
      if (pattern === 2) return DRAW.galaxy(ctx, rnd);
      if (pattern === 3) return ABSTRACT.ribbon(ctx, rnd, levels);
      if (pattern === 4) return DRAW.lotus(ctx);
      if (pattern === 5) return DRAW.wave(ctx);
      if (pattern === 6) return ABSTRACT.constellation(ctx, rnd);
      if (pattern === 7) return ABSTRACT.bloom(ctx, rnd, levels);
      // 장미 곡선 r = cos(kθ): 꽃잎 수는 음높이 변화, 바깥 나선의 감김은 말 속도
      const k = [3, 5, 4, 7, 6][Math.min(4, Math.floor(lv(levels, "pitch") * 5))];
      const turns = 0.8 + lv(levels, "rate") * 1.2;
      ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath();
      for (let t = 0; t <= Math.PI * 2 + 0.01; t += 0.01) { const r = 66 * Math.cos(k * t); ctx.lineTo(r * Math.cos(t), r * Math.sin(t)); }
      ctx.stroke();
      ctx.lineWidth = 3.5;
      const arms = 1 + Math.floor(rnd() * 2);
      for (let a = 0; a < arms; a++) {
        ctx.beginPath();
        for (let t = 0; t <= 1; t += 0.005) {
          const ang = (a / arms) * Math.PI * 2 + t * turns * Math.PI * 2, r = 74 + t * 20;
          ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        ctx.stroke();
      }
      ellipse(ctx, 0, 0, 10, 10);
    },
  };

  const ABSTRACT = {
    mandala(ctx, rnd, levels) {
      const n = 6 + 2 * Math.floor(lv(levels, "pitch") * 4);
      ctx.lineCap = "round"; ctx.lineWidth = 3.4;
      for (let i = 0; i < n; i++) {
        ctx.save(); ctx.rotate((i / n) * Math.PI * 2);
        ctx.beginPath(); ctx.moveTo(0, -14); ctx.bezierCurveTo(-20, -36, -18, -66, 0, -86); ctx.bezierCurveTo(18, -66, 20, -36, 0, -14); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(0, -64); ctx.stroke();
        ellipse(ctx, 0, -96, 4, 4);
        ctx.rotate(Math.PI / n);
        ctx.beginPath(); ctx.moveTo(0, -44); ctx.quadraticCurveTo(-9, -56, 0, -70); ctx.quadraticCurveTo(9, -56, 0, -44); ctx.fill();
        ctx.restore();
      }
      for (const r of [14, 30]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
      ellipse(ctx, 0, 0, 6, 6);
    },
    ribbon(ctx, rnd, levels) {
      // 리사주 곡선: 고리 수는 음높이 변화, 겹침은 말 속도
      const a = 2 + Math.floor(lv(levels, "pitch") * 4), b = a + 1 + Math.floor(rnd() * 2), lines = 2 + Math.floor(lv(levels, "rate") * 3);
      ctx.lineWidth = 2.8; ctx.lineJoin = "round";
      for (let l = 0; l < lines; l++) {
        const ph = 0.5 + l * 0.14, rr = 92 - l * 7;
        ctx.beginPath();
        for (let t = 0; t <= Math.PI * 2 + 0.01; t += 0.008) ctx.lineTo(rr * Math.sin(a * t + ph), rr * Math.sin(b * t));
        ctx.stroke();
      }
    },
    constellation(ctx, rnd) {
      // 세 겹의 고리에 고르게 별을 놓고, 이웃한 별끼리 잇는다
      const rings = [[30, 5], [62, 8], [92, 11]], stars = [];
      ctx.lineWidth = 1.8;
      for (const [R, n] of rings) {
        const ring = [];
        for (let i = 0; i < n; i++) {
          const a = ((i + (rnd() - 0.5) * 0.5) / n) * Math.PI * 2, r = R + (rnd() - 0.5) * 12;
          ring.push([Math.cos(a) * r, Math.sin(a) * r, 3.5 + rnd() * 4.5]);
        }
        ring.forEach((p, i) => {
          if (rnd() < 0.7) { const q = ring[(i + 1) % n]; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
          if (stars.length) {
            const q = stars.reduce((u, v) => (Math.hypot(u[0] - p[0], u[1] - p[1]) < Math.hypot(v[0] - p[0], v[1] - p[1]) ? u : v));
            if (i % 2 === 0) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
          }
        });
        stars.push(...ring);
      }
      for (const p of stars) star(ctx, p[0], p[1], p[2], 4, 0.3);
    },
    bloom(ctx, rnd, levels) {
      const layers = 3 + Math.floor(lv(levels, "stress") * 2), n = 5 + Math.floor(rnd() * 4);
      ctx.lineWidth = 3;
      for (let l = 0; l < layers; l++) {
        const R = 92 - l * (70 / layers), off = (l * Math.PI) / n;
        for (let i = 0; i < n; i++) {
          ctx.save(); ctx.rotate((i / n) * Math.PI * 2 + off);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-R * 0.42, -R * 0.42, -R * 0.26, -R * 0.9, 0, -R); ctx.bezierCurveTo(R * 0.26, -R * 0.9, R * 0.42, -R * 0.42, 0, 0); ctx.stroke();
          ctx.restore();
        }
      }
      ellipse(ctx, 0, 0, 7, 7);
    },
  };

  // 문양 둘레의 장식 테두리 (씨앗으로 고름)
  const ORNAMENTS = [
    (ctx) => { for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; ellipse(ctx, Math.cos(a) * 110, Math.sin(a) * 110, i % 4 ? 1.8 : 3.8, i % 4 ? 1.8 : 3.8); } },
    (ctx) => {
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 24; i++) {
        ctx.save(); ctx.rotate((i / 24) * Math.PI * 2);
        ctx.beginPath(); ctx.moveTo(-8, -105); ctx.quadraticCurveTo(0, -118, 8, -105); ctx.stroke();
        ctx.restore();
      }
    },
    (ctx) => { ctx.lineWidth = 1.8; for (const r of [104, 113]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); } for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; star(ctx, Math.cos(a) * 108.5, Math.sin(a) * 108.5, 5, 4, 0.4); } },
    (ctx) => { ctx.lineWidth = 2; ctx.beginPath(); for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.01) { const r = 108 + Math.sin(a * 18) * 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.stroke(); },
    (ctx) => { for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -102); ctx.quadraticCurveTo(5, -110, 0, -118); ctx.quadraticCurveTo(-5, -110, 0, -102); ctx.fill(); ctx.restore(); } },
  ];

  function canvasPoints(draw, rnd, levels, count) {
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const ctx = c.getContext("2d");
    ctx.translate(S / 2, S / 2);
    ctx.scale(S / 256, S / 256);
    ctx.fillStyle = ctx.strokeStyle = "#fff";
    draw(ctx);
    const data = ctx.getImageData(0, 0, S, S).data;
    const inside = [];
    for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) if (data[(y * S + x) * 4 + 3] > 140) inside.push(x, y);
    const n = inside.length / 2;
    const pts = [];
    if (!n) return pts;
    const depth = 0.05 + lv(levels, "stress") * 0.16;   // 강세 차이 → 입체 두께
    for (let i = 0; i < count; i++) {
      const j = Math.floor(rnd() * n) * 2;
      const x = (inside[j] + rnd() - S / 2) / (S / 2), y = -(inside[j + 1] + rnd() - S / 2) / (S / 2);
      pts.push([x * 0.82, y * 0.82, (rnd() - 0.5) * depth * (1.2 - 0.4 * Math.hypot(x, y))]);
    }
    return pts;
  }

  function motifPoints(kind, rnd, levels, count) {
    return canvasPoints((ctx) => { ctx.scale(0.86, 0.86); (DRAW[kind] || DRAW.abstract)(ctx, rnd, levels); }, rnd, levels, count);
  }

  function ornamentPoints(rnd, levels, count) {
    const orn = ORNAMENTS[Math.floor(rnd() * ORNAMENTS.length)];
    return canvasPoints(orn, rnd, levels, count);
  }

  // ---------------------------------------------------------------- 3D

  const GLASS_VERT = `
    varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position;
      gl_Position = projectionMatrix * mv;
    }`;
  const GLASS_FRAG = `
    uniform vec3 uTint; uniform float uBack;
    varying vec3 vN; varying vec3 vV; varying vec3 vP;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    void main() {
      vec3 n = normalize(vN) * (uBack > 0.5 ? -1.0 : 1.0);
      float ndv = max(dot(n, vV), 0.0);
      float fres = pow(1.0 - ndv, 2.4);
      vec3 l1 = normalize(vec3(-0.5, 0.75, 0.6)), l2 = normalize(vec3(0.6, -0.3, 0.5));
      float ndl = dot(n, l1);
      // 바다유리 결 (고운 모래알)
      float grain = hash(floor(vP * 140.0)) * 0.6 + hash(floor(vP * 37.0)) * 0.4;
      float frost = 0.1 + grain * 0.06;
      // 입체 (2026-12-10): 빛 받는 쪽은 밝고 반대쪽은 짙은 몸통 + 또렷한 반사점 + 넓은 윤 + 가장자리 빛
      float shade = 0.42 + 0.7 * max(ndl, 0.0) - 0.18 * max(-ndl, 0.0);
      float spec = pow(max(dot(reflect(-l1, n), vV), 0.0), 70.0) * 1.3 + pow(max(dot(reflect(-l1, n), vV), 0.0), 12.0) * 0.22;
      float spec2 = pow(max(dot(reflect(-l2, n), vV), 0.0), 24.0) * 0.16;
      vec3 rimC = mix(uTint, vec3(0.9, 0.97, 1.0), 0.6);
      vec3 col;
      float a;
      if (uBack > 0.5) {
        // 안쪽 면: 빛이 유리를 지나 반대편 아래에 모인 자리(초점)가 밝게, 나머지는 깊은 색
        float caus = pow(max(dot(n, -l1), 0.0), 4.0);
        col = uTint * (0.32 + caus * 1.5) + caus * 0.25;
        a = 0.34 + fres * 0.2 + caus * 0.35;
      } else {
        col = mix(uTint * shade + 0.04, vec3(0.94, 0.97, 0.98), frost * 0.5) + rimC * fres * 0.55 + vec3(spec + spec2);
        a = 0.12 + frost * 0.4 + fres * 0.5 + max(-ndl, 0.0) * 0.12 + spec * 0.8 + spec2;
      }
      gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
    }`;
  const DOT_VERT = `
    attribute float aSize; attribute float aPhase; attribute float aBright;
    uniform float uTime; uniform float uScale; uniform float uTwinkle;
    varying float vA;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float tw = 1.0 - uTwinkle * 0.5 * (1.0 + sin(uTime * 3.0 + aPhase));
      vA = aBright * tw * smoothstep(0.98, 0.86, length(position));
      gl_PointSize = aSize * uScale / -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const DOT_FRAG = `
    uniform vec3 uColor;
    varying float vA;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(uColor * (0.6 + a * 0.6), a * vA);
    }`;

  function hexColor(hex) {
    const c = new THREE.Color(hex || "#c9a96b");
    return c;
  }

  function makeDots(points, sizes, phases, brights, color, scale, twinkle) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
    g.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
    g.setAttribute("aBright", new THREE.Float32BufferAttribute(brights, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: DOT_VERT, fragmentShader: DOT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: scale }, uTwinkle: { value: twinkle }, uColor: { value: color } },
    });
    return new THREE.Points(g, m);
  }

  function auraPoints(kind, rnd, n) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (kind === "ripple") {
        const ring = i % 3, a = rnd() * Math.PI * 2, r = 0.72 + ring * 0.07;
        pts.push([Math.cos(a) * r, Math.sin(a) * r * 0.35 - 0.55, Math.sin(a) * r * 0.5]);
      } else if (kind === "orbit") {
        const t = i / n, a = t * Math.PI * 2;
        pts.push([Math.cos(a) * 0.82, Math.sin(a) * 0.3, Math.sin(a) * 0.82 * 0.6]);
      } else {
        let p;
        do { p = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]; } while (Math.hypot(...p) > 0.9 || Math.hypot(p[0], p[1]) < 0.25);
        pts.push(p);
      }
    }
    return pts;
  }

  function moveAura(kind, geo, base, t, speed) {
    const pos = geo.attributes.position;
    for (let i = 0; i < base.length; i++) {
      let [x, y, z] = base[i];
      if (kind === "rise" || kind === "fall") {
        const dir = kind === "rise" ? 1 : -1, span = 1.8;
        y = ((((y + 0.9 + dir * t * 0.12 * speed) % span) + span) % span) - 0.9;
      } else if (kind === "swirl") {
        const a = t * 0.6 * speed * (1.2 - Math.hypot(x, z)), c = Math.cos(a), s = Math.sin(a);
        [x, z] = [x * c - z * s, x * s + z * c];
      } else if (kind === "orbit") {
        const a = t * 0.5 * speed, c = Math.cos(a), s = Math.sin(a);
        [x, z] = [x * c - z * s, x * s + z * c];
      } else if (kind === "ripple") {
        const k = 1 + 0.06 * Math.sin(t * 1.4 + i % 3);
        x *= k; z *= k;
      } else {   // dust, sparkle, glow: 천천히 떠다님
        x += Math.sin(t * 0.4 + i) * 0.02; y += Math.cos(t * 0.33 + i * 1.7) * 0.02;
      }
      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  // spec: {hex, levels, themes, emotions, sentence, look}
  // look: 처음 그릴 때 돌려준 값. 있으면 문장 없이 같은 구슬을 다시 그린다 (QR 페이지)
  // 돌려줌: {destroy(), info: {motif, why, aura, voice}} — WebGL 이 없으면 null (기존 CSS 구슬이 그대로 보임)
  function mount(container, spec, opts = {}) {
    if (!window.THREE) return null;
    const saved = spec.look && spec.look.motif ? spec.look : null;
    const pick = saved
      ? { motif: { kind: saved.motif, label: saved.label }, why: "", aura: { kind: saved.aura, label: saved.auraLabel, why: null } }
      : choose(spec);
    const info = { motif: pick.motif.label, why: pick.why, aura: pick.aura.label, auraWhy: pick.aura.why, voice: voiceLine(spec.levels),
                   motifKind: pick.motif.kind, auraKind: pick.aura.kind, whyKind: pick.whyKind || "", whyWord: pick.whyWord || "",
                   whyTheme: pick.whyTheme || "", levels: spec.levels };
    const canvas = document.createElement("canvas");
    canvas.className = "bead3d-canvas";
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false });
    } catch (e) {
      return null;
    }
    container.classList.add("bead3d");
    container.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
    camera.position.set(0, 0, 4.1);
    const tint = hexColor(spec.hex);
    const levels = (saved && saved.levels) || spec.levels || {};
    const seed = saved ? saved.seed : hashString(`${spec.sentence || ""}|${spec.hex}|${(spec.themes || []).join()}`);
    const rnd = mulberry32(seed);

    const spin = new THREE.Group();
    scene.add(spin);

    // 문양: 밝을수록 하얗게, 아니면 구슬 색에 가깝게
    const bright = lv(levels, "brightness");
    const motifColor = tint.clone().lerp(new THREE.Color(1, 1, 1), 0.5 + bright * 0.25);
    const small = !!opts.small;
    const count = small ? 3000 : 9000;
    const pts = motifPoints(pick.motif.kind, rnd, levels, count);
    const dotSize = 0.42 + lv(levels, "syllable") * 0.4;   // 음절 길이 → 알갱이 크기
    const motif = makeDots(pts, pts.map(() => dotSize * (0.6 + rnd() * 0.8)), pts.map(() => rnd() * 6.28),
      pts.map(() => 0.42 + bright * 0.3 + rnd() * 0.28), motifColor, small ? 90 : 160, 0.15);
    spin.add(motif);
    const ornPts = ornamentPoints(rnd, levels, small ? 700 : 2200);
    const orn = makeDots(ornPts, ornPts.map(() => dotSize * (0.45 + rnd() * 0.5)), ornPts.map(() => rnd() * 6.28),
      ornPts.map(() => 0.5 + rnd() * 0.4), new THREE.Color(1, 0.93, 0.76), small ? 90 : 160, 0.3);
    spin.add(orn);

    const auraKind = pick.aura.kind;
    const auraBase = auraPoints(auraKind, rnd, small ? 60 : 140);
    const aura = makeDots(auraBase, auraBase.map(() => (auraKind === "sparkle" ? 2.6 : 1.8) * (0.5 + rnd())),
      auraBase.map(() => rnd() * 6.28), auraBase.map(() => 0.5 + rnd() * 0.4), tint.clone().lerp(new THREE.Color(1, 1, 1), 0.5),
      small ? 90 : 160, auraKind === "sparkle" || auraKind === "glow" ? 0.9 : 0.3);
    scene.add(aura);

    // 유리: 안쪽 면을 먼저 흐리게, 바깥 면을 나중에 (반사광·가장자리 빛)
    const sphereGeo = new THREE.SphereGeometry(1, 64, 48);
    const glass = (back) => new THREE.Mesh(sphereGeo, new THREE.ShaderMaterial({
      vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, transparent: true, depthWrite: false,
      side: back ? THREE.BackSide : THREE.FrontSide, uniforms: { uTint: { value: tint }, uBack: { value: back ? 1 : 0 } },
    }));
    const backMesh = glass(true), frontMesh = glass(false);
    backMesh.renderOrder = 0; motif.renderOrder = 1; orn.renderOrder = 1; aura.renderOrder = 2; frontMesh.renderOrder = 3;
    scene.add(backMesh, frontMesh);

    // 크기 맞추기
    const resize = () => {
      const w = container.clientWidth || 160, h = container.clientHeight || 160;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      const scale = h * renderer.getPixelRatio() * 0.03;   // 알갱이 지름 ≈ 구슬 높이의 1~2%
      motif.material.uniforms.uScale.value = scale; orn.material.uniforms.uScale.value = scale; aura.material.uniforms.uScale.value = scale;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(container);
    resize();

    // 손가락·마우스로 돌려 보기
    let dragging = false, lastX = 0, lastY = 0, userYaw = 0, userPitch = 0;
    const down = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture?.(e.pointerId); };
    const move = (e) => {
      if (!dragging) return;
      userYaw += (e.clientX - lastX) * 0.01; userPitch += (e.clientY - lastY) * 0.01;
      userPitch = Math.max(-0.9, Math.min(0.9, userPitch));
      lastX = e.clientX; lastY = e.clientY;
    };
    const up = () => { dragging = false; };
    if (!small) {
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
    }

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const speed = 0.35 + lv(levels, "rate") * 1.1;           // 말 속도 → 도는 속도
    const sway = 0.03 + lv(levels, "pitch") * 0.09;           // 음높이 변화 → 일렁임
    const t0 = performance.now();
    let raf = 0, alive = true;
    const frame = (now) => {
      if (!alive) return;
      const t = reduce ? 0 : (now - t0) / 1000;
      // 문양이 앞을 보도록 좌우로 천천히 흔들리며 돈다 (완전히 뒤돌아 거꾸로 보이지 않게)
      spin.rotation.y = Math.sin(t * 0.45 * speed) * 0.55 + userYaw;
      spin.rotation.x = Math.sin(t * 0.3) * 0.08 + userPitch;
      spin.position.y = Math.sin(t * 1.1) * sway * 0.4;
      motif.scale.setScalar(1 + Math.sin(t * 2.2) * sway * 0.15);
      motif.material.uniforms.uTime.value = t; orn.material.uniforms.uTime.value = t; aura.material.uniforms.uTime.value = t;
      moveAura(auraKind, aura.geometry, auraBase, t, speed);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return {
      info,
      look: { motif: pick.motif.kind, label: pick.motif.label, aura: pick.aura.kind, auraLabel: pick.aura.label, seed, levels },
      destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        ro.disconnect();
        for (const o of [motif, orn, aura]) { o.geometry.dispose(); o.material.dispose(); }
        sphereGeo.dispose(); backMesh.material.dispose(); frontMesh.material.dispose();
        renderer.dispose();
        renderer.forceContextLoss?.();
        canvas.remove();
        container.classList.remove("bead3d");
      },
    };
  }

  // 종이 인쇄용: 화면의 구슬과 같은 씨앗으로 같은 문양을 검은 점으로 그린다 (canvas 2D, x·y 는 가운데 기준)
  function drawOnPaper(ctx, cx, cy, radius, spec) {
    const saved = spec.look && spec.look.motif ? spec.look : null;
    const levels = (saved && saved.levels) || spec.levels || {};
    const kind = saved ? saved.motif : choose(spec).motif.kind;
    const rnd = mulberry32(saved ? saved.seed : hashString(`${spec.sentence || ""}|${spec.hex}|${(spec.themes || []).join()}`));
    const COUNT = 9000, ORN = 2200;     // 화면과 같은 수를 뽑아야 같은 문양·같은 테두리가 나온다
    const pts = motifPoints(kind, rnd, levels, COUNT);
    for (let i = 0; i < COUNT * 3; i++) rnd();   // 화면에서 알갱이 크기·깜빡임·밝기에 쓰는 몫
    const orn = ornamentPoints(rnd, levels, ORN);
    ctx.fillStyle = ctx.strokeStyle = "#000";
    const dot = (p) => ctx.fillRect(Math.round(cx + p[0] * radius), Math.round(cy - p[1] * radius), 1, 1);
    pts.forEach((p, i) => { if (i % 2 === 0) dot(p); });
    orn.forEach((p, i) => { if (i % 2 === 0) dot(p); });
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5;                // 유리의 반사광
    ctx.beginPath(); ctx.arc(cx, cy, radius * 0.9, Math.PI * 1.08, Math.PI * 1.42); ctx.stroke();
  }

  window.SomBead = { mount, choose, voiceLine, drawOnPaper };
})();
