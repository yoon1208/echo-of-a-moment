// 찰나의 울림 — 브라우저판 연결 (서버 없이, 2026-12-09)
// app.js·my.js 가 부르는 /api/* 를 가로채, 이 브라우저 안의 파이썬(Pyodide, som/browser.py)이 대신 답한다.
// 화면 파일(web/)과 분석·노래 코드(som/)는 서버판과 같은 것을 tools/build_browser.py 가 복사해 온다.
// 목소리는 이 기기 밖으로 나가지 않는다. 다시 듣기 링크(QR)에는 악보·구슬 모양만 담긴다 (목소리 없음).
"use strict";
(function () {
  window.SOM_STATIC = true;
  const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";
  const realFetch = window.fetch.bind(window);
  const LINK_HOURS = 24;     // 다시 듣기 링크(QR)는 24시간 뒤 닫힘 (서버판 [share] link_hours 와 같게)
  const tracks = new Map();   // id → { ev, song, wav(Blob), look }
  let ready = null;
  let ambient = null;

  const say = (text) => { const el = document.getElementById("conn") || document.getElementById("status"); if (el && text != null) el.textContent = text; };

  function loadScript(src) {
    return new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = () => fail(new Error(`불러오지 못함: ${src}`));
      document.head.appendChild(s);
    });
  }

  function boot() {
    if (ready) return ready;
    ready = (async () => {
      say("소리 엔진을 준비하는 중… (처음 한 번은 조금 걸려요)");
      await loadScript(`${PYODIDE}pyodide.js`);
      const py = await window.loadPyodide({ indexURL: PYODIDE });
      await py.loadPackage("numpy");
      const files = await (await realFetch("py/files.json")).json();
      for (const f of files) {
        const text = await (await realFetch(`py/${f}`)).text();
        const path = `/home/pyodide/${f}`;
        py.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
        py.FS.writeFile(path, text);
      }
      py.runPython("import sys; sys.path.insert(0, '/home/pyodide')");
      const mod = py.pyimport("som.browser");
      const settings = await (await realFetch("py/config/settings.toml")).text();
      const config = JSON.parse(mod.setup(settings));
      say("");
      return { py, mod, config };
    })();
    ready.catch((e) => { console.error(e); say("소리 엔진을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고침해 주세요."); });
    return ready;
  }

  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  // 파이썬이 가상 파일에 쓴 결과를 읽어 오고 지운다 (큰 bytes 를 직접 넘기지 않는다)
  const readOut = (py, path) => { const u8 = py.FS.readFile(path); py.FS.unlink(path); return u8; };

  // 색 주머니: 이 기기에서 한 바퀴 동안 모든 색을 한 번씩 (서버 som/bead.py ColorBag 과 같은 규칙)
  function bagAllowed(names) {
    const bag = JSON.parse(localStorage.getItem("som.bag") || '{"used":[],"last":null}');
    let left = names.filter((n) => !bag.used.includes(n));
    if (!left.length) left = names.filter((n) => n !== bag.last);
    return left.length ? left : names;
  }
  function bagTake(names, name) {
    const bag = JSON.parse(localStorage.getItem("som.bag") || '{"used":[],"last":null}');
    if (bag.used.length >= names.length || bag.used.includes(name)) bag.used = [];
    bag.used.push(name); bag.last = name;
    localStorage.setItem("som.bag", JSON.stringify(bag));
  }

  // 다시 듣기 링크: JSON → deflate → base64url (주소 # 뒤에 — 서버로 보내지지 않는다)
  async function pack(obj) {
    const data = new TextEncoder().encode(JSON.stringify(obj));
    const zipped = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    let bin = "";
    for (const b of zipped) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  async function unpack(text) {
    const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
    const u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const out = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    return JSON.parse(out);
  }

  async function record(req, url) {
    const { mod, config } = await boot();
    const names = config.colors.map((c) => c.name);
    const { py } = await boot();
    py.FS.writeFile("/tmp/rec.wav", new Uint8Array(await req.arrayBuffer()));   // 목소리: 이 브라우저 안의 가상 파일
    const q = url.searchParams;
    const out = JSON.parse(mod.record("/tmp/rec.wav", q.get("category") || "", q.get("prompt") || "", q.get("lang") || "ko", JSON.stringify(bagAllowed(names))));
    try { py.FS.unlink("/tmp/rec.wav"); } catch (_) { /* 이미 없음 */ }   // 분석이 끝나면 목소리는 지운다
    if (out.error) return json({ error: out.error }, 422);
    bagTake(names, out.bead.name);
    const number = Number(localStorage.getItem("som.count") || 0) + 1;
    localStorage.setItem("som.count", String(number));
    const id = `B${Date.now().toString(36)}`;
    const song = out.song;
    delete out.song;
    const ev = { ...out, track_id: id, number };
    const wavBytes = readOut(py, mod.song_wav(JSON.stringify(song), "/tmp/song.wav"));
    tracks.set(id, { ev, song, wav: new Blob([wavBytes], { type: "audio/wav" }), look: null, date: new Date().toISOString().slice(0, 10) });
    return json(ev);
  }

  async function share(id) {
    const { mod } = await boot();
    const t = tracks.get(id);
    if (!t) return json({ error: "노래를 찾을 수 없어요." }, 404);
    const ev = t.ev, bead = ev.bead || {};
    const data = await pack({
      v: 1, x: Date.now() + LINK_HOURS * 3600e3, n: ev.number, d: t.date, b: bead.name, h: bead.hex, s: t.song, l: t.look,
      w: ev.word, c: ev.reply, t: bead.themes || [], e: ev.mood?.labels || [], i: ev.mood?.instrument || "",
      r: (bead.rows || []).map((r) => [r.label, r.word, r.level]), lv: bead.levels || {},
    });
    const url = `${new URL("my.html", location.href).href}#${data}`;
    return json({ url, svg: mod.qr_svg(url) });
  }

  async function myPage() {   // my.html: 링크 # 에 담긴 악보·구슬로 개인 페이지를 다시 만든다
    const { py, mod } = await boot();
    const m = await unpack(location.hash.slice(1));
    if (m.x && Date.now() > m.x) return json({ error: "expired" }, 410);
    const wavBytes = readOut(py, mod.song_wav(JSON.stringify(m.s), "/tmp/song.wav"));
    const songUrl = URL.createObjectURL(new Blob([wavBytes], { type: "audio/wav" }));
    return json({
      number: m.n, date: m.d, bead_name: m.b, bead_hex: m.h, meaning: mod.bead_meaning(m.b), instrument: m.i,
      voice: (m.r || []).map(([label, word, level]) => ({ label, word, level })), sentence: null, word: m.w, cheer: m.c,
      look: m.l, themes: m.t, emotions: m.e, levels: m.lv, song_url: songUrl, song_download: songUrl, loop_songs: 0,
    });
  }

  window.fetch = async (input, init = {}) => {
    const req = new Request(input, init);
    const url = new URL(req.url, location.href);
    const p = url.pathname.replace(/^.*?\/api\//, "/api/");
    if (url.origin !== location.origin || !p.startsWith("/api/")) return realFetch(input, init);
    try {
      if (p === "/api/config") return json((await boot()).config);
      if (p === "/api/ambient.wav") {
        const { py, mod } = await boot();
        ambient = ambient || new Blob([readOut(py, mod.ambient_wav("/tmp/ambient.wav"))], { type: "audio/wav" });
        return new Response(ambient, { headers: { "Content-Type": "audio/wav" } });
      }
      if (p === "/api/remote/record") return await record(req, url);
      if (p.startsWith("/api/tracks/") && p.endsWith(".wav")) {
        const t = tracks.get(p.slice("/api/tracks/".length, -".wav".length));
        return t ? new Response(t.wav, { headers: { "Content-Type": "audio/wav" } }) : json({ error: "not found" }, 404);
      }
      if (p.startsWith("/api/share/")) return await share(p.slice("/api/share/".length));
      if (p === "/api/my/look") {
        const body = await req.json();
        const t = tracks.get(body.track_id);
        if (t) t.look = body.look || null;
        return json({ saved: Boolean(t) });
      }
      if (p.startsWith("/api/my/")) return await myPage();
      return json({ ok: true });   // 전시장 전용 (아두이노 선율·프린터 등) — 브라우저판에는 없음
    } catch (e) {
      console.error("[som] 브라우저판 오류", e);
      return json({ error: "처리하지 못했어요. 새로 고침 후 다시 해 주세요." }, 500);
    }
  };

  boot();   // 화면이 뜨는 동안 미리 준비
})();
