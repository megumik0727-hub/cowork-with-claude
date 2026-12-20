{
// ───────── 基本 ─────────
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CH = window.CHAPTERS, Q = window.QUESTIONS, DOM = window.DOMAINS;
const QMAP = Object.fromEntries(Q.map(q => [q.id, q]));
const CHMAP = Object.fromEntries(CH.map(c => [c.id, c]));
const NOTES = window.NOTES || {};
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pct = (c, n) => n ? Math.round(c / n * 100) : 0;
const fmt = n => Number(n).toLocaleString("ja-JP");

// ───────── 保存 ─────────
const LS = "pmp-study-v1";
const blank = () => ({ v: 1, updatedAt: 0, xp: 0, goal: 20, examDate: "", startDate: "", qs: {}, days: {}, hist: [], mocks: [], mopa: [], checks: {}, plan: {}, badges: {}, best10: 0, read: {}, readXp: {}, noteCh: "s1" });
let S = blank();
try { const raw = localStorage.getItem(LS); if (raw) S = Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
let dbRef = null, dbOk = false, dbTimer = null;
function save() {
  S.updatedAt = Date.now();
  try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {}
  if (dbOk && dbRef) { clearTimeout(dbTimer); dbTimer = setTimeout(() => dbRef.set(JSON.parse(JSON.stringify(S))).then(() => setSync("保存済み")).catch(() => setSync("この端末にのみ保存")), 1200); }
}
function setSync(t) { const e = $("#sync"); if (e) e.textContent = t; }
(async () => {
  try {
    if (!window.claude?.use) { setSync("この端末にのみ保存"); return; }
    const [db, user] = await Promise.all([claude.use("db"), claude.use("user")]);
    if (!db || !user) { setSync("この端末にのみ保存"); return; }
    const id = await user.id();
    dbRef = db.doc("data/users/" + id + "/state");
    const snap = await Promise.race([dbRef.get(), new Promise((_, r) => setTimeout(() => r("timeout"), 10000))]);
    if (snap.exists) {
      const r = snap.data();
      if ((r.updatedAt || 0) > (S.updatedAt || 0)) { S = Object.assign(blank(), JSON.parse(JSON.stringify(r))); try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} if (!sess) route(); }
      dbOk = true;
      if ((S.updatedAt || 0) > (r.updatedAt || 0)) save();
    } else if (!snap.metadata?.fromCache) { dbOk = true; if (S.updatedAt) save(); }
    setSync(dbOk ? "アカウントに保存" : "この端末にのみ保存");
  } catch (e) { setSync("この端末にのみ保存"); }
})();

// ───────── 計算問題の自動生成 ─────────
const yen = n => fmt(Math.round(n)) + "万円";
function opts4(correct, wrongs, f) {
  const seen = new Set([f(correct)]), out = [f(correct)];
  for (const w of wrongs) { const s = f(w); if (!seen.has(s) && isFinite(w)) { seen.add(s); out.push(s); } if (out.length === 4) break; }
  const step = Math.max(Math.abs(correct) * 0.13, Math.abs(correct) < 5 ? 1 : 0.5); let k = 1; while (out.length < 4 && k < 200) { const s = f(correct + step * Math.ceil(k / 2) * (k % 2 ? 1 : -1)); if (!seen.has(s)) { seen.add(s); out.push(s); } k++; }
  return out;
}
const GENS = {
  evm: { ch: "s5", d: "PR", t: "PR9 状況の評価（EVM）", name: "アーンド・バリュー", make() {
    const BAC = rnd(20, 120) * 100, PV = Math.round(BAC * rnd(30, 70) / 100 / 10) * 10, EV = Math.round(PV * rnd(80, 115) / 100 / 10) * 10, AC = Math.round(EV * rnd(85, 125) / 100 / 10) * 10;
    const CPI = EV / AC, SPI = EV / PV, f2 = x => x.toFixed(2);
    const kinds = [
      ["CV（コスト差異）", EV - AC, [EV - PV, AC - EV, PV - AC], yen, "CV ＝ EV − AC"],
      ["SV（スケジュール差異）", EV - PV, [EV - AC, PV - EV, AC - PV], yen, "SV ＝ EV − PV"],
      ["CPI", CPI, [AC / EV, EV / PV, PV / AC], f2, "CPI ＝ EV ÷ AC"],
      ["SPI", SPI, [PV / EV, EV / AC, AC / PV], f2, "SPI ＝ EV ÷ PV"],
      ["EAC（現在のコスト効率が今後も続く場合）", BAC / CPI, [BAC * CPI, AC + (BAC - EV), BAC / SPI], yen, "EAC ＝ BAC ÷ CPI"],
      ["ETC（現在のコスト効率が今後も続く場合）", BAC / CPI - AC, [BAC / CPI - EV, BAC - EV, BAC / CPI], yen, "ETC ＝ EAC − AC（EAC ＝ BAC ÷ CPI）"],
      ["VAC（現在のコスト効率が今後も続く場合）", BAC - BAC / CPI, [BAC / CPI - BAC, BAC - AC, EV - AC], yen, "VAC ＝ BAC − EAC（EAC ＝ BAC ÷ CPI）"],
      ["TCPI（BACを目標とする場合）", (BAC - EV) / (BAC - AC), [(BAC - AC) / (BAC - EV), (BAC - EV) / (BAC - PV), CPI], f2, "TCPI ＝（BAC − EV）÷（BAC − AC）"]
    ];
    const [label, v, w, f, formula] = pick(kinds);
    const state = `CPI ＝ ${f2(CPI)}（${CPI >= 1 ? "予算内" : "予算超過"}）、SPI ＝ ${f2(SPI)}（${SPI >= 1 ? "前倒し" : "遅れ"}）。`;
    return { q: `BAC（完成時総予算）＝ ${yen(BAC)}、PV（計画価値）＝ ${yen(PV)}、EV（アーンド・バリュー）＝ ${yen(EV)}、AC（実コスト）＝ ${yen(AC)} である。${label}はいくらか。`, o: opts4(v, w, f), e: `${formula}。答えは ${f(v)}。参考：${state}`, tip: "指数は1が基準、差異は0が基準。どちらも「EVが先頭」と覚える。" };
  }},
  pert: { ch: "s3a", d: "PR", t: "PR8 スケジュール（見積り）", name: "三点見積り", make() {
    const O = rnd(4, 10), M = O + rnd(2, 6), P = M + rnd(4, 14);
    const beta = (O + 4 * M + P) / 6, tri = (O + M + P) / 3, sd = (P - O) / 6, f1 = x => x.toFixed(1) + "日";
    if (Math.random() < 0.65) return { q: `ある活動の所要期間を三点見積りで見積もった。楽観値 O ＝ ${O}日、最頻値 M ＝ ${M}日、悲観値 P ＝ ${P}日である。PERT（ベータ分布）による期待所要期間はどれか。`, o: opts4(beta, [tri, (O + P) / 2, M, beta + sd], f1), e: `PERT（ベータ分布）＝（O ＋ 4M ＋ P）÷ 6 ＝（${O} ＋ ${4 * M} ＋ ${P}）÷ 6 ＝ ${beta.toFixed(1)}日。三角分布なら（O ＋ M ＋ P）÷ 3 ＝ ${tri.toFixed(1)}日。`, tip: "問題文に「PERT」「ベータ」とあれば4Mを使う。「三角分布」「単純平均」なら3で割る。" };
    return { q: `楽観値 O ＝ ${O}日、最頻値 M ＝ ${M}日、悲観値 P ＝ ${P}日の活動について、PERTの標準偏差はどれか。`, o: opts4(sd, [(P - O) / 3, sd * sd, (P - M) / 6, (P + O) / 6], x => x.toFixed(2) + "日"), e: `標準偏差 ＝（P − O）÷ 6 ＝（${P} − ${O}）÷ 6 ＝ ${sd.toFixed(2)}日。期間の範囲は「期待値 ± 標準偏差」で示す。`, tip: "分散 ＝ 標準偏差の2乗。" };
  }},
  float: { ch: "s3a", d: "PR", t: "PR8 スケジュール（フロート）", name: "フロート", make() {
    const dur = rnd(3, 9), ES = rnd(2, 20), TF = pick([0, rnd(1, 8), rnd(1, 8)]), EF = ES + dur, LS = ES + TF, LF = EF + TF;
    return { q: `活動Kの所要期間は${dur}日で、最早開始日（ES）＝ ${ES}、最早終了日（EF）＝ ${EF}、最遅開始日（LS）＝ ${LS}、最遅終了日（LF）＝ ${LF} である。活動Kのトータル・フロートはどれか。`, o: opts4(TF, [LF - ES, Math.abs(LS - EF), dur, TF + dur], x => x + "日"), e: `トータル・フロート ＝ LS − ES ＝ ${LS} − ${ES} ＝ ${TF}日（LF − EF でも同じ）。${TF === 0 ? "フロートが0なので、この活動はクリティカル・パス上にある。" : `完了日を遅らせずに${TF}日まで遅らせられる。`}`, tip: "フロートが0の活動が並ぶ経路がクリティカル・パス。" };
  }},
  cp: { ch: "s3a", d: "PR", t: "PR8 スケジュール（クリティカル・パス）", name: "クリティカル・パス", make() {
    const D = { A: rnd(2, 8), B: rnd(2, 9), C: rnd(2, 9), D: rnd(3, 10), E: rnd(2, 7), F: rnd(3, 12) };
    const paths = [["A", "B", "E"], ["A", "C", "E"], ["D", "F"]].map(p => [p.join("→"), p.reduce((s, k) => s + D[k], 0)]);
    let max = Math.max(...paths.map(p => p[1]));
    if (paths.filter(p => p[1] === max).length > 1) { D.F += 1; paths[2][1] += 1; max = Math.max(...paths.map(p => p[1])); }
    const cp = paths.find(p => p[1] === max), tbl = `A（先行なし・${D.A}日）、B（先行A・${D.B}日）、C（先行A・${D.C}日）、D（先行なし・${D.D}日）、E（先行BとC・${D.E}日）、F（先行D・${D.F}日）`;
    if (Math.random() < 0.5) return { q: `次の活動からなるプロジェクトがある：${tbl}。EとFの終了でプロジェクトは完了する。プロジェクトの最短所要期間はどれか。`, o: opts4(max, [...paths.map(p => p[1]).filter(v => v !== max), Object.values(D).reduce((a, b) => a + b, 0)], x => x + "日"), e: `経路ごとの合計：${paths.map(p => `${p[0]} ＝ ${p[1]}日`).join("、")}。最も長い経路 ${cp[0]} がクリティカル・パスで、所要期間は${max}日。`, tip: "最短所要期間は、最も「長い」経路で決まる。" };
    return { q: `次の活動からなるプロジェクトがある：${tbl}。EとFの終了でプロジェクトは完了する。クリティカル・パスはどれか。`, o: [cp[0] + `（${max}日）`, ...paths.filter(p => p !== cp).map(p => p[0] + `（${p[1]}日）`), "A→B→C→E"].slice(0, 4), e: `経路ごとの合計：${paths.map(p => `${p[0]} ＝ ${p[1]}日`).join("、")}。最も長い ${cp[0]} がクリティカル・パス。`, tip: "クリティカル・パス上の活動が遅れると、完了日が遅れる。" };
  }},
  chan: { ch: "s3b", d: "PE", t: "P8 コミュニケーション", name: "チャネル数", make() {
    const n = rnd(5, 16), k = rnd(2, 6), c = x => x * (x - 1) / 2;
    if (Math.random() < 0.5) return { q: `プロジェクトのステークホルダーは${n}人（PMを含む）である。コミュニケーション・チャネルの数はいくつか。`, o: opts4(c(n), [n * (n - 1), n * n / 2, c(n + 1)], x => fmt(x)), e: `n（n − 1）÷ 2 ＝ ${n} × ${n - 1} ÷ 2 ＝ ${c(n)}。`, tip: "問題文の人数にPMが含まれているかを必ず確認する。" };
    return { q: `ステークホルダーは${n}人（PMを含む）だったが、新たに${k}人が加わった。コミュニケーション・チャネルはいくつ増えたか。`, o: opts4(c(n + k) - c(n), [c(n + k), c(k), k * n], x => fmt(x)), e: `増加後：${n + k} × ${n + k - 1} ÷ 2 ＝ ${c(n + k)}。増加前：${c(n)}。増加分 ＝ ${c(n + k) - c(n)}。`, tip: "「総数」なのか「増加分」なのかを読み違えない。" };
  }},
  emv: { ch: "s3b", d: "BE", t: "B5 リスク（EMV）", name: "期待金額値", make() {
    const p1 = rnd(1, 6) * 10, i1 = rnd(2, 20) * 10, p2 = rnd(1, 5) * 10, i2 = rnd(1, 15) * 10;
    const v = -p1 / 100 * i1 + p2 / 100 * i2, f = x => (x > 0 ? "＋" : x < 0 ? "−" : "") + fmt(Math.abs(Math.round(x * 10) / 10)) + "万円";
    return { q: `ある作業には、確率${p1}%で${i1}万円の損失が生じる脅威と、確率${p2}%で${i2}万円の利益が生じる好機がある。この作業の期待金額値（EMV）の合計はどれか。`, o: opts4(v, [p1 / 100 * i1 + p2 / 100 * i2, -p1 / 100 * i1, -(i1 - i2) * (p1 + p2) / 200, -v], f), e: `脅威：${p1 / 100} ×（−${i1}）＝ ${f(-p1 / 100 * i1)}。好機：${p2 / 100} × ${i2} ＝ ${f(p2 / 100 * i2)}。合計 ＝ ${f(v)}。`, tip: "脅威はマイナス、好機はプラス。" };
  }},
  pta: { ch: "s3a", d: "PR", t: "PR5 調達（FPIF）", name: "総負担点", make() {
    const TC = rnd(50, 150) * 10, TF = Math.round(TC * rnd(8, 12) / 100), TP = TC + TF, CP = Math.round(TP * rnd(110, 125) / 100), share = pick([[70, 30], [80, 20], [60, 40], [75, 25]]);
    const pta = (CP - TP) / (share[0] / 100) + TC;
    return { q: `定額インセンティブ・フィー（FPIF）契約で、目標コスト ${yen(TC)}、目標フィー ${yen(TF)}、最高価格（Ceiling）${yen(CP)}、シェア比率は買い手${share[0]}：売り手${share[1]}である。総負担点（PTA）はどれか。`, o: opts4(pta, [(CP - TP) / (share[1] / 100) + TC, (CP - TP) / (share[0] / 100) + TP, CP - TF, CP], yen), e: `目標価格 ＝ ${yen(TC)} ＋ ${yen(TF)} ＝ ${yen(TP)}。PTA ＝（${yen(CP)} − ${yen(TP)}）÷ ${share[0] / 100} ＋ ${yen(TC)} ＝ ${yen(pta)}。PTAを超えたコストは、売り手がすべて負担する。`, tip: "分母は「買い手」のシェア比率。" };
  }},
  npv: { ch: "s3a", d: "BE", t: "PR6 財務（現在価値）", name: "現在価値", make() {
    const FV = rnd(5, 30) * 100, r = pick([3, 4, 5, 6, 8, 10]), n = rnd(2, 5), pv = FV / Math.pow(1 + r / 100, n);
    return { q: `${n}年後に${yen(FV)}の便益が見込まれる。割引率を年${r}%とすると、この便益の現在価値はいくらか。`, o: opts4(pv, [FV * (1 - r / 100 * n), FV * Math.pow(1 + r / 100, n), FV / (1 + r / 100 * n) * 0.97], yen), e: `PV ＝ FV ÷（1 ＋ r）^n ＝ ${yen(FV)} ÷ ${(1 + r / 100).toFixed(2)}^${n} ＝ ${yen(pv)}。`, tip: "プロジェクトの選定では、NPV（正味現在価値）が大きいほうが有利。" };
  }}
};
function genQ(key) { const g = GENS[key], x = g.make(); return { id: "calc-" + key, gen: key, ch: g.ch, d: g.d, t: g.t, k: "single", s: "計算", q: x.q, o: x.o, a: 0, e: x.e, tip: x.tip }; }

// ───────── 記録・集計 ─────────
const BOX = [0, 1, 3, 7, 14, 30];
function record(q, ok, xpGain = true) {
  const r = S.qs[q.id] || { n: 0, c: 0, box: 0 }, t = today();
  r.n++; if (ok) r.c++; r.ok = ok; r.last = Date.now();
  r.box = ok ? Math.min((r.box || 0) + 1, 5) : 0; r.due = addDays(t, BOX[r.box]);
  S.qs[q.id] = r;
  const d = S.days[t] || { n: 0, c: 0 }; d.n++; if (ok) d.c++; S.days[t] = d;
  S.hist.push([q.id, q.d, ok ? 1 : 0, Date.now()]); if (S.hist.length > 500) S.hist = S.hist.slice(-500);
  if (xpGain) gainXp(ok ? 10 : 3);
  if (!d.g && d.n >= S.goal) { d.g = 1; gainXp(30); toast("今日の目標を達成しました（＋30 XP）"); }
}
const LEVELS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000, 5000, 6200, 7600, 9200];
const TITLES = ["見習いメンバー", "チームメンバー", "サブリーダー", "チームリード", "プロジェクト・コーディネーター", "アソシエイトPM", "プロジェクトマネージャー", "シニアPM", "プログラムマネージャー", "ポートフォリオマネージャー", "PMO長", "PMPの風格", "マスター・オブ・プロジェクト", "伝説のPM", "殿堂入りPM"];
const lvl = xp => { let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1]) i++; return i; };
function gainXp(n) { const before = lvl(S.xp); S.xp += n; const after = lvl(S.xp); if (after > before) toast(`レベル${after + 1}「${TITLES[after]}」に昇格しました`); }
function streak() {
  let t = today(), n = 0; if (!S.days[t]?.n) t = addDays(t, -1);
  while (S.days[t]?.n) { n++; t = addDays(t, -1); }
  return n;
}
function chStats(chId) {
  const qs = Q.filter(q => q.ch === chId); let n = 0, c = 0, m = 0, seen = 0;
  qs.forEach(q => { const r = S.qs[q.id]; if (r) { n += r.n; c += r.c; seen++; if (r.ok) m++; } });
  Object.keys(GENS).filter(k => GENS[k].ch === chId).forEach(k => { const r = S.qs["calc-" + k]; if (r) { n += r.n; c += r.c; } });
  return { total: qs.length, seen, mastered: m, acc: pct(c, n), n, mastery: pct(m, qs.length) };
}
function domRecent(d) { const h = S.hist.filter(x => x[1] === d).slice(-40); return { n: h.length, acc: pct(h.reduce((s, x) => s + x[2], 0), h.length) }; }
function rating(acc, n) {
  if (!n) return ["未測定", "na"];
  if (acc >= 80) return ["Above Target", "at"];
  if (acc >= 70) return ["Target", "t"];
  if (acc >= 55) return ["Below Target", "bt"];
  return ["Needs Improvement", "ni"];
}
function readiness() {
  const acc = Object.keys(DOM).reduce((s, d) => s + domRecent(d).acc * DOM[d].w, 0);
  const cov = pct(Q.filter(q => S.qs[q.id]).length, Q.length);
  return { score: Math.round(acc * 0.7 + cov * 0.3), acc: Math.round(acc), cov };
}
function dueList() { const t = today(); return Object.entries(S.qs).filter(([id, r]) => r.due && r.due <= t && (QMAP[id] || GENS[id.slice(5)])).map(([id]) => id); }
const checkPct = () => { const all = window.CHECKLIST.flatMap(p => p.items); return pct(all.filter(i => S.checks[i[0]]).length, all.length); };
const totalAns = () => Object.values(S.days).reduce((s, d) => s + d.n, 0);

const BADGES = [
  ["first", "はじめの一歩", "最初の1問に解答", () => totalAns() >= 1],
  ["q100", "100問の積み重ね", "累計100問に解答", () => totalAns() >= 100],
  ["q500", "500問の積み重ね", "累計500問に解答", () => totalAns() >= 500],
  ["q1000", "1000本ノック", "累計1000問に解答", () => totalAns() >= 1000],
  ["s3", "3日連続", "3日連続で学習", () => streak() >= 3],
  ["s7", "1週間連続", "7日連続で学習", () => streak() >= 7],
  ["s14", "2週間連続", "14日連続で学習", () => streak() >= 14],
  ["s30", "習慣化の達人", "30日連続で学習", () => streak() >= 30],
  ["allch", "全章に着手", "7つの章すべてで解答", () => CH.every(c => chStats(c.id).seen > 0)],
  ["master", "章をマスター", "いずれかの章で習熟度80%以上", () => CH.some(c => chStats(c.id).mastery >= 80)],
  ["masterall", "全章マスター", "すべての章で習熟度80%以上", () => CH.every(c => chStats(c.id).mastery >= 80)],
  ["calc", "計算マスター", "計算ドリルで20問正解", () => Object.keys(GENS).reduce((s, k) => s + (S.qs["calc-" + k]?.c || 0), 0) >= 20],
  ["perfect", "パーフェクト", "10問以上のセットで全問正解", () => S.best10 >= 1],
  ["mock1", "模試デビュー", "模試を1回完了", () => S.mocks.length >= 1],
  ["mock70", "合格圏へ", "模試で正答率70%以上", () => S.mocks.some(m => m.c / m.n >= 0.7)],
  ["mock80", "Above Target", "模試で正答率80%以上", () => S.mocks.some(m => m.c / m.n >= 0.8)],
  ["mopa", "サンプル試験に挑戦", "MoPAのサンプル試験のスコアを記録", () => S.mopa.length >= 1],
  ["check50", "準備は半分", "受験準備チェックリストを50%完了", () => checkPct() >= 50],
  ["check100", "準備万端", "受験準備チェックリストを100%完了", () => checkPct() >= 100],
  ["read1", "教科書を1章読破", "いずれかの章の解説をすべて読む", () => CH.some(c => { const r = chRead(c.id); return r.n && r.r === r.n; })],
  ["readall", "教科書を全章読破", "すべての章の解説を読む", () => CH.every(c => { const r = chRead(c.id); return r.r === r.n; })],
  ["review0", "復習ゼロ", "30問以上解いて、復習待ちが0件", () => totalAns() >= 30 && dueList().length === 0]
];
function chRead(ch) { const L = NOTES[ch] || []; return { n: L.length, r: L.filter((_, i) => S.read[ch + "-" + i]).length }; }
function checkBadges() { BADGES.forEach(([id, name, , f]) => { if (!S.badges[id] && f()) { S.badges[id] = Date.now(); gainXp(20); toast(`バッジ獲得：「${name}」（＋20 XP）`); } }); }

let toastT;
function toast(t) { const e = $("#toast"); const p = document.createElement("div"); p.textContent = t; e.appendChild(p); setTimeout(() => p.remove(), 4200); }

// ───────── セッション（練習・模試・復習） ─────────
let sess = null, timerI = null;
function present(q) {
  if (q.k === "match") { const rights = shuffle([...new Set(q.o.map(p => p[1]))]); return { rights }; }
  return { order: shuffle(q.o.map((_, i) => i)) };
}
function qOf(it) { return it.gen ? it.g : QMAP[it.id]; }
function mkItem(x) { const q = typeof x === "string" ? (x.startsWith("calc-") ? genQ(x.slice(5)) : QMAP[x]) : x; const it = q.gen ? { id: q.id, gen: q.gen, g: q } : { id: q.id }; it.p = present(q); return it; }
function startSession(mode, ids, title, mins) {
  sess = { mode, title, items: ids.map(mkItem), i: 0, start: Date.now(), mins: mins || 0, done: false, gained: 0 };
  location.hash = mode === "exam" ? "#exam" : "#practice";
  render();
  if (mins) { clearInterval(timerI); timerI = setInterval(tick, 1000); }
}
function tick() {
  if (!sess || sess.done || !sess.mins) { clearInterval(timerI); return; }
  const left = sess.mins * 60 - Math.floor((Date.now() - sess.start) / 1000), e = $("#timer");
  if (e) e.textContent = left > 0 ? `${Math.floor(left / 60)}:${pad(left % 60)}` : "0:00";
  if (left <= 0) finishExam();
}
function grade(q, it) {
  if (q.k === "single") return it.resp === q.a;
  if (q.k === "multi") { const r = (it.resp || []).slice().sort().join(), a = q.a.slice().sort().join(); return r === a; }
  if (q.k === "match") return q.o.every((p, i) => (it.resp || {})[i] === p[1]);
}
function answered(q, it) {
  if (q.k === "single") return it.resp !== undefined;
  if (q.k === "multi") return (it.resp || []).length === q.a.length;
  if (q.k === "match") return q.o.every((_, i) => (it.resp || {})[i]);
}

function poolFor({ ch = "all", dom = "all", pat = "all" }) {
  const st = Q.filter(q => (ch === "all" || q.ch === ch) && (dom === "all" || q.d === dom) && (pat === "all" || q.s === pat || (pat === "計算" && q.s === "計算")));
  const gens = (pat === "all" || pat === "計算") ? Object.keys(GENS).filter(k => (ch === "all" || GENS[k].ch === ch) && (dom === "all" || GENS[k].d === dom)) : [];
  return { st, gens };
}
function orderPool(list, how) {
  const sc = q => { const r = S.qs[q.id]; if (!r) return -1; return r.ok ? 2 + r.c / r.n : r.c / r.n; };
  if (how === "random") return shuffle(list);
  if (how === "weak") return shuffle(list).sort((a, b) => { const ra = S.qs[a.id], rb = S.qs[b.id]; const wa = ra ? (ra.ok ? 1 : 0) + ra.c / ra.n : 3, wb = rb ? (rb.ok ? 1 : 0) + rb.c / rb.n : 3; return wa - wb; });
  return shuffle(list).sort((a, b) => sc(a) - sc(b));
}
function buildPractice(opt) {
  const { st, gens } = poolFor(opt), n = opt.n;
  let ids = [];
  if (opt.pat === "計算") { ids = orderPool(st, opt.how).map(q => q.id).slice(0, Math.ceil(n / 3)); while (ids.length < n && gens.length) ids.push("calc-" + pick(gens)); }
  else { const g = gens.length ? Math.min(Math.round(n * 0.2), n) : 0; ids = orderPool(st, opt.how).slice(0, n - g).map(q => q.id); while (ids.length < n && gens.length) ids.push("calc-" + pick(gens)); }
  return shuffle(ids);
}
function buildExam(n) {
  const ids = [];
  for (const d of Object.keys(DOM)) {
    const want = Math.round(n * DOM[d].w), st = shuffle(Q.filter(q => q.d === d)), gens = Object.keys(GENS).filter(k => GENS[k].d === d);
    const g = Math.min(gens.length ? Math.round(want * 0.12) : 0, want);
    ids.push(...st.slice(0, want - g).map(q => q.id));
    for (let i = 0; i < g; i++) ids.push("calc-" + pick(gens));
  }
  while (ids.length < n) ids.push("calc-" + pick(Object.keys(GENS)));
  return shuffle(ids.slice(0, n));
}

function submitAnswer() {
  const it = sess.items[sess.i], q = qOf(it);
  if (!answered(q, it)) return;
  it.ok = grade(q, it); it.checked = true;
  const before = S.xp; record(q, it.ok); sess.gained += S.xp - before;
  save(); render();
}
function nextQ() {
  if (sess.i < sess.items.length - 1) { sess.i++; render(); window.scrollTo({ top: 0 }); return; }
  sess.done = true;
  const c = sess.items.filter(x => x.ok).length;
  if (sess.items.length >= 10 && c === sess.items.length) S.best10 = (S.best10 || 0) + 1;
  checkBadges(); save(); render(); window.scrollTo({ top: 0 });
}
function finishExam() {
  if (!sess || sess.done) return;
  clearInterval(timerI);
  const dom = { PE: [0, 0], PR: [0, 0], BE: [0, 0] }; let c = 0;
  const before = S.xp;
  sess.items.forEach(it => { const q = qOf(it); dom[q.d][1]++; if (answered(q, it)) { it.ok = grade(q, it); record(q, it.ok, false); } else it.ok = false; if (it.ok) { c++; dom[q.d][0]++; } it.checked = true; });
  gainXp(50 + c * 5);
  sess.gained = S.xp - before;
  S.mocks.push({ ts: Date.now(), n: sess.items.length, c, dom, sec: Math.floor((Date.now() - sess.start) / 1000) }); if (S.mocks.length > 40) S.mocks = S.mocks.slice(-40);
  sess.done = true; sess.i = 0; checkBadges(); save(); render(); window.scrollTo({ top: 0 });
}

// ───────── 画面描画 ─────────
const VIEWS = ["home", "notes", "practice", "exam", "review", "check", "plan", "guide"];
const NAV = [["home", "ホーム"], ["notes", "教科書"], ["practice", "章別練習"], ["exam", "模擬試験"], ["review", "復習"], ["check", "受験準備"], ["plan", "学習計画"], ["guide", "試験の全体像"]];
let view = "home";
function route() { const [h, arg] = location.hash.slice(1).split("/"); view = VIEWS.includes(h) ? h : "home"; if (view === "notes" && arg && CHMAP[arg.split("-")[0]]) S.noteCh = arg.split("-")[0]; render(); if (view === "notes" && arg?.includes("-")) requestAnimationFrame(() => document.getElementById("t-" + arg)?.scrollIntoView()); }
function render() {
  $("#nav").innerHTML = NAV.map(([k, t]) => `<a href="#${k}${k === "notes" && view !== "notes" ? "/" + S.noteCh : ""}" class="${k === view ? "on" : ""}" ${k === view ? 'aria-current="page"' : ""}>${t}${k === "review" && dueList().length ? `<b>${dueList().length}</b>` : ""}</a>`).join("");
  const m = $("#main");
  if ((view === "practice" || view === "exam" || view === "review") && sess && (sess.mode === view || (view === "practice" && sess.mode === "review"))) m.innerHTML = sessView();
  else m.innerHTML = ({ home: homeView, notes: notesView, practice: practiceView, exam: examView, review: reviewView, check: checkView, plan: planView, guide: guideView })[view]();
  const lv = lvl(S.xp); $("#lv").textContent = `Lv.${lv + 1} ${TITLES[lv]}`;
  tick();
}

function bar(p, cls = "") { return `<span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`; }
function homeView() {
  const r = readiness(), st = streak(), t = today(), td = S.days[t] || { n: 0, c: 0 }, lv = lvl(S.xp);
  const nextXp = LEVELS[lv + 1] ?? S.xp, prevXp = LEVELS[lv], due = dueList().length;
  const cd = S.examDate ? diffDays(t, S.examDate) : null;
  const weak = CH.map(c => [c, chStats(c.id)]).sort((a, b) => (a[1].mastery + a[1].acc / 10) - (b[1].mastery + b[1].acc / 10))[0][0];
  const msg = !totalAns() ? "まずは得意な章から10問。最初の1問で、学習の記録が始まります。" : r.score >= 75 ? "合格圏が見えてきました。模擬試験で、時間配分の練習を。" : due ? `復習待ちが${due}問あります。間違えた問題こそ得点源です。` : pick(window.ENCOURAGE);
  const weeks = 12, start = addDays(t, -(weeks * 7 - 1) - new Date().getDay());
  let cells = ""; for (let i = 0; i < weeks * 7 + new Date().getDay() + 1; i++) { const d = addDays(start, i), n = S.days[d]?.n || 0, lvc = n === 0 ? 0 : n < 10 ? 1 : n < 20 ? 2 : 3; cells += `<i class="h${lvc}" title="${d}：${n}問"></i>`; }
  return `
  <section class="hero">
    <div class="field">
      <p class="k">合格準備度</p>
      <p class="big">${r.score}<small>/100</small></p>
      <p class="sub">直近の正答率（配点比で重み付け）${r.acc}% × 0.7 ＋ 問題の網羅率 ${r.cov}% × 0.3。目安は75以上。</p>
      <div class="kpis">
        <div><b>${cd === null ? "—" : cd >= 0 ? cd : "済"}</b><span>${cd === null ? `<a href="#plan">受験日を設定</a>` : "試験まであと（日）"}</span></div>
        <div><b>${st}</b><span>連続学習日数</span></div>
        <div><b>${td.n}<small>/${S.goal}</small></b><span>今日の問題数</span></div>
      </div>
      ${bar(pct(td.n, S.goal), "ink")}
      <p class="msg">${esc(msg)}</p>
      <div class="row"><button class="pri" data-act="quick">今日の10問を解く</button>${due ? `<button data-act="review">復習する（${due}問）</button>` : ""}</div>
    </div>
    <div class="panel">
      <h2>ドメイン別の理解度</h2>
      <p class="note">直近40問の正答率をもとに、本試験の4段階評価に当てはめた目安です（基準はこのアプリ独自のもの）。</p>
      ${Object.entries(DOM).map(([k, d]) => { const x = domRecent(k), [rt, rc] = rating(x.acc, x.n); return `<div class="dom"><div class="dh"><b>${d.name}</b><span>配点${Math.round(d.w * 100)}%</span><em class="rt ${rc}">${rt}</em></div>${bar(x.acc)}<p class="note">${x.n ? `${x.acc}%（直近${x.n}問）` : "まだ解答がありません"}</p></div>`; }).join("")}
      <div class="lvbox"><div class="dh"><b>Lv.${lv + 1} ${TITLES[lv]}</b><span>${fmt(S.xp)} XP</span></div>${bar(nextXp > prevXp ? pct(S.xp - prevXp, nextXp - prevXp) : 100, "ink")}<p class="note">${LEVELS[lv + 1] ? `次のレベルまで ${fmt(nextXp - S.xp)} XP。正解10 XP、不正解3 XP、目標達成30 XP。` : "最高レベルです。"}</p></div>
    </div>
  </section>
  <section class="band">
    <h2>章ごとの習熟度</h2>
    <p class="note">習熟度は「直近の解答が正解だった問題」の割合。最も伸ばしたい章：<b>${esc(weak.no)} ${esc(weak.name)}</b></p>
    <div class="chs">${CH.map(c => { const s = chStats(c.id); return `<div class="ch"><div class="chn"><span class="no">${esc(c.no)}</span><div><b>${esc(c.name)}</b><span class="note">${s.seen}/${s.total}問に解答・正答率${s.n ? s.acc + "%" : "—"}</span></div><strong>${s.mastery}%</strong></div>${bar(s.mastery)}<div class="row"><a class="btn" href="#notes/${c.id}">教科書を読む${(() => { const r = chRead(c.id); return r.n ? `（${r.r}/${r.n}）` : ""; })()}</a><button data-act="ch" data-ch="${c.id}">この章を10問</button></div></div>`; }).join("")}</div>
  </section>
  <section class="band two">
    <div><h2>学習の記録（12週間）</h2><div class="heat">${cells}</div><p class="note">濃いほど多く解いた日。1〜9問・10〜19問・20問以上の3段階。</p>
    <label class="inl">1日の目標 <select id="goal">${[10, 20, 30, 50].map(n => `<option ${S.goal === n ? "selected" : ""}>${n}</option>`).join("")}</select> 問</label></div>
    <div><h2>バッジ（${Object.keys(S.badges).length}/${BADGES.length}）</h2><div class="badges">${BADGES.map(([id, n, d]) => `<div class="bd ${S.badges[id] ? "got" : ""}" title="${esc(d)}"><b>${esc(n)}</b><span>${esc(d)}</span></div>`).join("")}</div></div>
  </section>`;
}

function practiceView() {
  const o = window._popt || (window._popt = { ch: "all", dom: "all", pat: "all", n: 10, how: "new" });
  const p = poolFor(o);
  const sel = (id, v, list) => `<select id="${id}">${list.map(([k, t]) => `<option value="${k}" ${v == k ? "selected" : ""}>${t}</option>`).join("")}</select>`;
  return `<section class="band">
    <h1>章別練習</h1>
    <p class="lead">章とパターンを選んで解きます。1問ごとに正誤と解説が表示されます。計算問題は数値を毎回変えて自動で作るので、何度でも練習できます。</p>
    <div class="form">
      <label>章 ${sel("p-ch", o.ch, [["all", "すべての章"], ...CH.map(c => [c.id, `${c.no} ${c.name}`])])}</label>
      <label>ドメイン ${sel("p-dom", o.dom, [["all", "すべて"], ["PE", "People（人）"], ["PR", "Process（プロセス）"], ["BE", "Business Environment（ビジネス環境）"]])}</label>
      <label>パターン ${sel("p-pat", o.pat, [["all", "すべて"], ["状況判断", "状況判断（本番の主流）"], ["知識確認", "知識確認"], ["複数選択", "複数選択"], ["マッチング", "マッチング"], ["計算", "計算ドリル（自動生成）"]])}</label>
      <label>問題数 ${sel("p-n", o.n, [[5, "5問"], [10, "10問"], [20, "20問"], [30, "30問"]])}</label>
      <label>出題順 ${sel("p-how", o.how, [["new", "未解答を優先"], ["weak", "苦手を優先"], ["random", "ランダム"]])}</label>
    </div>
    <p class="note">対象：固定問題 ${p.st.length}問${p.gens.length ? `＋計算の自動生成 ${p.gens.length}種類` : ""}</p>
    <div class="row"><button class="pri" data-act="startp" ${p.st.length || p.gens.length ? "" : "disabled"}>練習を始める</button><button data-act="calcdrill">計算ドリル10問</button></div>
  </section>
  <section class="band">
    <h2>パターン別の成績</h2>
    <div class="pats">${["状況判断", "知識確認", "複数選択", "マッチング", "計算"].map(s => { let n = 0, c = 0; Q.filter(q => q.s === s).forEach(q => { const r = S.qs[q.id]; if (r) { n += r.n; c += r.c; } }); if (s === "計算") Object.keys(GENS).forEach(k => { const r = S.qs["calc-" + k]; if (r) { n += r.n; c += r.c; } }); return `<div><b>${s}</b>${bar(pct(c, n))}<span class="note">${n ? `${pct(c, n)}%（${n}回）` : "未解答"}</span></div>`; }).join("")}</div>
  </section>`;
}

function optHtml(q, it, locked) {
  const showAns = locked;
  if (q.k === "match") {
    return `<div class="match">${q.o.map((p, i) => { const v = (it.resp || {})[i] || "", good = v === p[1]; return `<div class="mr ${showAns ? (good ? "good" : "bad") : ""}"><span>${esc(p[0])}</span><select data-mi="${i}" ${locked ? "disabled" : ""} aria-label="${esc(p[0])}"><option value="">選択してください</option>${it.p.rights.map(r => `<option ${v === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>${showAns && !good ? `<em>正解：${esc(p[1])}</em>` : ""}</div>`; }).join("")}</div>`;
  }
  const multi = q.k === "multi", type = multi ? "checkbox" : "radio";
  return `<div class="opts">${it.p.order.map((oi, j) => {
    const chosen = multi ? (it.resp || []).includes(oi) : it.resp === oi, correct = multi ? q.a.includes(oi) : q.a === oi;
    const cls = showAns ? (correct ? "good" : chosen ? "bad" : "") : chosen ? "sel" : "";
    return `<label class="opt ${cls}"><input type="${type}" name="o" value="${oi}" ${chosen ? "checked" : ""} ${locked ? "disabled" : ""}><span class="lt">${"ABCDE"[j]}</span><span>${esc(q.o[oi])}</span>${showAns && correct ? '<em>正解</em>' : showAns && chosen ? '<em>あなたの解答</em>' : ""}</label>`;
  }).join("")}</div>`;
}
function qHead(q, i, n) {
  const c = CHMAP[q.ch];
  return `<div class="qh"><span>問 ${i + 1} / ${n}</span><span class="tag">${esc(c.no)} ${esc(c.name.split("：")[0])}</span><span class="tag">${esc(DOM[q.d].name)}</span><span class="tag">${esc(q.t)}</span><span class="tag ink">${esc(q.s)}</span></div>`;
}
function sessView() {
  const s = sess, n = s.items.length;
  if (s.done) return resultView();
  const it = s.items[s.i], q = qOf(it), exam = s.mode === "exam", locked = !exam && it.checked;
  const need = q.k === "multi" ? `（${q.a.length}つ選択）` : q.k === "match" ? "（それぞれ選択）" : "";
  const prog = exam ? s.items.filter(x => answered(qOf(x), x)).length : s.i;
  return `<section class="band quiz">
    <div class="qtop"><b>${esc(s.title)}</b>${exam ? `<span class="timer" id="timer"></span>` : `<span class="note">獲得 ${s.gained} XP</span>`}<button class="ghost" data-act="quit">${exam ? "中断" : "終了"}</button></div>
    ${bar(pct(prog, n), "ink")}
    ${qHead(q, s.i, n)}
    <p class="qt">${esc(q.q)} <span class="need">${need}</span></p>
    ${optHtml(q, it, locked)}
    ${locked ? `<div class="fb ${it.ok ? "ok" : "ng"}"><p class="verdict">${it.ok ? "正解" : "不正解"}</p><p>${esc(q.e)}</p>${q.tip ? `<p class="tip"><b>試験のコツ</b>${esc(q.tip)}</p>` : ""}${it.ok ? "" : noteLink(q)}</div>` : ""}
    <div class="row">
      ${exam ? `<button data-act="prev" ${s.i ? "" : "disabled"}>前の問題</button><button data-act="flag" class="${it.flag ? "on" : ""}">${it.flag ? "フラグを外す" : "フラグを立てる"}</button><button class="pri" data-act="enext">${s.i < n - 1 ? "次の問題" : "見直し画面へ"}</button>`
      : locked ? `<button class="pri" data-act="next">${s.i < n - 1 ? "次の問題" : "結果を見る"}</button>` : `<button class="pri" data-act="submit" ${answered(q, it) ? "" : "disabled"}>解答する</button>`}
    </div>
    ${exam ? `<div class="grid">${s.items.map((x, j) => `<button data-act="go" data-i="${j}" class="${j === s.i ? "cur" : ""} ${answered(qOf(x), x) ? "ans" : ""} ${x.flag ? "fl" : ""}" aria-label="問${j + 1}">${j + 1}</button>`).join("")}</div><p class="note">濃い色＝解答済み、枠が太い＝フラグ。すべて見直したら提出してください。</p><div class="row"><button class="pri" data-act="finish">提出して採点する</button></div>` : ""}
  </section>`;
}
function resultView() {
  const s = sess, n = s.items.length, c = s.items.filter(x => x.ok).length, p = pct(c, n), exam = s.mode === "exam";
  const dom = { PE: [0, 0], PR: [0, 0], BE: [0, 0] }, chs = {};
  s.items.forEach(it => { const q = qOf(it); dom[q.d][1]++; if (it.ok) dom[q.d][0]++; chs[q.ch] = chs[q.ch] || [0, 0]; chs[q.ch][1]++; if (it.ok) chs[q.ch][0]++; });
  const [rt, rc] = rating(p, n);
  const wrong = s.items.map((it, j) => [it, j]).filter(([it]) => !it.ok);
  return `<section class="hero res">
    <div class="field"><p class="k">${esc(s.title)}の結果</p><p class="big">${p}<small>%</small></p><p class="sub">${n}問中${c}問正解・獲得 ${s.gained} XP${exam ? `・所要 ${Math.floor((S.mocks.at(-1)?.sec || 0) / 60)}分` : ""}</p><em class="rt ${rc}">${rt}</em>
      <p class="msg">${p >= 80 ? "見事です。この調子で、弱点の章を潰していきましょう。" : p >= 70 ? "合格圏の水準です。間違えた問題の解説を読み、理由まで説明できるようにしましょう。" : "伸びしろが見えました。間違えた問題は「復習」に自動で入っています。"}</p>
      <div class="row"><button class="pri" data-act="again">もう一度（新しい問題で）</button><button data-act="home">ホームへ</button></div></div>
    <div class="panel"><h2>ドメイン別</h2>${Object.entries(dom).filter(([, v]) => v[1]).map(([k, v]) => { const [t2, c2] = rating(pct(v[0], v[1]), v[1]); return `<div class="dom"><div class="dh"><b>${DOM[k].name}</b><span>${v[0]}/${v[1]}</span><em class="rt ${c2}">${t2}</em></div>${bar(pct(v[0], v[1]))}</div>`; }).join("")}
      <h2>章別</h2>${Object.entries(chs).map(([k, v]) => `<div class="dom"><div class="dh"><b>${esc(CHMAP[k].no)} ${esc(CHMAP[k].name.split("：")[0])}</b><span>${v[0]}/${v[1]}</span>${v[0] < v[1] ? `<a class="sm" href="#notes/${k}">教科書で確認</a>` : ""}</div>${bar(pct(v[0], v[1]))}</div>`).join("")}</div>
  </section>
  ${wrong.length ? `<section class="band"><h2>間違えた問題の解説（${wrong.length}問）</h2>${wrong.map(([it, j]) => { const q = qOf(it); return `<details class="rv"><summary>問${j + 1}　${esc(q.q.slice(0, 70))}…</summary>${optHtml(q, it, true)}<div class="fb ng"><p>${esc(q.e)}</p>${q.tip ? `<p class="tip"><b>試験のコツ</b>${esc(q.tip)}</p>` : ""}${noteLink(q)}</div></details>`; }).join("")}</section>` : ""}`;
}

function examView() {
  const ms = S.mocks.slice().reverse();
  return `<section class="band">
    <h1>模擬試験</h1>
    <p class="lead">本試験と同じドメイン配分（People 33%・Process 41%・Business Environment 26%）で出題します。試験中は正誤を表示せず、提出後にまとめて採点します。本試験のペースは1問あたり約80秒です。</p>
    <div class="modes">
      ${[["ミニ模試", 20, 27, "通勤時間に"], ["ハーフ模試", 60, 80, "本試験の1セット分"], ["ロング模試", 90, 120, "本試験の半分"]].map(([t, n, m, d]) => `<button class="mode" data-act="exam" data-n="${n}" data-m="${m}"><b>${t}</b><span>${n}問・${m}分</span><span class="note">${d}</span></button>`).join("")}
    </div>
    <p class="note">固定問題は${Q.length}問あります。ロング模試では計算問題（自動生成）の比率がやや上がります。</p>
  </section>
  <section class="band">
    <h2>模試の履歴</h2>
    ${ms.length ? `<div class="hist">${ms.map(m => `<div><span>${new Date(m.ts).toLocaleDateString("ja-JP")}</span><b>${pct(m.c, m.n)}%</b><span class="note">${m.c}/${m.n}問・${Math.round(m.sec / 60)}分</span>${bar(pct(m.c, m.n))}<span class="note">${Object.entries(m.dom).map(([k, v]) => `${DOM[k].name} ${pct(v[0], v[1])}%`).join("・")}</span></div>`).join("")}</div>` : `<p class="note">まだ模試の記録はありません。まずはミニ模試から。</p>`}
  </section>
  ${mopaBox()}`;
}
function mopaBox() {
  const M = window.MOPA_EXAM;
  return `<section class="band">
    <h2>MoPAのサンプル試験（206問）のスコア記録</h2>
    <p class="note">教材に含まれる「PMP Course Final Exam」（People ${M.PE}問・Process ${M.PR}問・Business Environment ${M.BE}問）を解いたら、ドメイン別の正解数を記録してください。準備1日目と進捗の評価日に解くと、伸びが比べられます。</p>
    <form id="mopa" class="form">
      <label>実施日 <input type="date" id="mo-d" value="${today()}"></label>
      ${Object.keys(M).map(k => `<label>${DOM[k].name}（/${M[k]}） <input type="number" id="mo-${k}" min="0" max="${M[k]}" inputmode="numeric"></label>`).join("")}
      <button class="pri" type="submit">記録する</button>
    </form>
    ${S.mopa.length ? `<div class="hist">${S.mopa.slice().reverse().map((m, i) => { const c = m.PE + m.PR + m.BE; return `<div><span>${esc(m.date)}</span><b>${pct(c, 206)}%</b><span class="note">${c}/206問</span>${bar(pct(c, 206))}<span class="note">${Object.keys(M).map(k => `${DOM[k].name} ${pct(m[k], M[k])}%（${rating(pct(m[k], M[k]), 1)[0]}）`).join("・")}</span><button class="ghost sm" data-act="delmopa" data-i="${S.mopa.length - 1 - i}">削除</button></div>`; }).join("")}</div>` : ""}
  </section>`;
}

function reviewView() {
  const due = dueList(), wrong = Object.entries(S.qs).filter(([id, r]) => r.ok === false && QMAP[id]);
  const byCh = CH.map(c => [c, wrong.filter(([id]) => QMAP[id].ch === c.id).length]).filter(x => x[1]);
  return `<section class="band">
    <h1>復習</h1>
    <p class="lead">間違えた問題は翌日すぐに、正解した問題は1日後・3日後・7日後・14日後・30日後と、間隔を空けて再出題します（間隔反復）。</p>
    <div class="kpis wide"><div><b>${due.length}</b><span>今日の復習</span></div><div><b>${wrong.length}</b><span>直近で不正解の問題</span></div><div><b>${Object.values(S.qs).filter(r => r.box >= 4).length}</b><span>定着した問題（14日以上の間隔）</span></div></div>
    <div class="row"><button class="pri" data-act="review" ${due.length ? "" : "disabled"}>今日の復習を始める</button><button data-act="wrongset" ${wrong.length ? "" : "disabled"}>不正解の問題だけ解く</button></div>
  </section>
  ${byCh.length ? `<section class="band"><h2>章別の不正解</h2>${byCh.map(([c, n]) => `<div class="dom"><div class="dh"><b>${esc(c.no)} ${esc(c.name)}</b><span>${n}問</span></div>${bar(pct(n, Q.filter(q => q.ch === c.id).length))}</div>`).join("")}</section>` : ""}`;
}

function checkView() {
  const L = window.CHECKLIST, p = checkPct();
  return `<section class="hero slim"><div class="field"><p class="k">受験準備の進み具合</p><p class="big">${p}<small>%</small></p><p class="sub">出願から合格後まで、6つの段階で準備を確認します。「要確認」は教材の記載が古い可能性があるため、PMIの公式サイトで最新情報を確認してください。</p></div>
    <div class="panel">${L.map(ph => { const d = ph.items.filter(i => S.checks[i[0]]).length; return `<div class="dom"><div class="dh"><b>${esc(ph.id)}. ${esc(ph.name)}</b><span>${d}/${ph.items.length}</span></div>${bar(pct(d, ph.items.length))}</div>`; }).join("")}</div></section>
  ${L.map(ph => `<section class="band"><h2>${esc(ph.id)}. ${esc(ph.name)}</h2><div class="cl">${ph.items.map(([id, t, n, tag]) => `<label class="ci ${S.checks[id] ? "done" : ""}"><input type="checkbox" data-ck="${id}" ${S.checks[id] ? "checked" : ""}><span><b>${esc(t)}</b>${tag ? `<em class="tag">${esc(tag)}</em>` : ""}<span class="note">${esc(n)}</span></span></label>`).join("")}</div></section>`).join("")}
  <section class="band"><p class="note">出典：Master of Project Academy「How to fill out PMP Application」「PMP Handbook（2020年4月改訂版）」「Overcome PMP Test Anxiety」「Four Week PMP Test Prep」。受験料、規定、試験の形式は変わることがあるため、申込前に pmi.org で確認してください。<a href="https://www.pmi.org/certifications/project-management-pmp">PMIのPMPページ</a></p></section>`;
}

function planView() {
  const P = window.PLAN, ed = S.examDate, t = today();
  const start = ed ? addDays(ed, -(P.length - 1)) : (S.startDate || t);
  const done = P.filter((_, i) => S.plan[i]).length;
  const late = ed && diffDays(t, start) < 0 ? `受験日まで${diffDays(t, ed)}日しかないため、計画の開始日（${start}）はすでに過ぎています。最初の項目から順に、できるところまで進めてください。` : "";
  return `<section class="band">
    <h1>学習計画（4週間）</h1>
    <p class="lead">教材「Four Week PMP Test Prep」の25日計画を、この教材の章立てに合わせて組み直したものです。受験日を入れると、日付を逆算して表示します。</p>
    <div class="form">
      <label>受験日 <input type="date" id="exam-date" value="${esc(ed)}"></label>
      ${ed ? "" : `<label>開始日 <input type="date" id="start-date" value="${esc(S.startDate || t)}"></label>`}
    </div>
    ${late ? `<p class="warn">${esc(late)}</p>` : ""}
    <p class="note">${done}/${P.length}項目が完了。${bar(pct(done, P.length))}</p>
  </section>
  <section class="band"><div class="plan">${P.map(([day, title, detail, kind], i) => { const d = addDays(start, i), isT = d === t; const act = CHMAP[kind] ? `<button class="sm" data-act="ch" data-ch="${kind}">練習</button>` : kind === "exam" ? `<a class="btn sm" href="#exam">模試へ</a>` : kind === "weak" || kind === "review" ? `<button class="sm" data-act="quick">弱点10問</button>` : ""; return `<div class="pd ${S.plan[i] ? "done" : ""} ${isT ? "today" : ""} ${kind}"><label><input type="checkbox" data-pl="${i}" ${S.plan[i] ? "checked" : ""}><span class="dt">${d.slice(5).replace("-", "/")}${isT ? " 今日" : ""}</span></label><div><b>${esc(day)}：${esc(title)}</b>${detail ? `<span class="note">${esc(detail)}</span>` : ""}</div>${act}</div>`; }).join("")}</div></section>`;
}

function guideView() {
  const E = window.ECO_TASKS;
  return `<section class="hero slim"><div class="field"><p class="k">2026年7月9日以降の新形式</p><p class="big">180<small>問</small> / 240<small>分</small></p><p class="sub">新しい試験内容の概要（ECO 2026）とPMBOKガイド第8版に基づく。合格点は公表されておらず、ドメインごとに4段階で評価される。</p></div>
    <div class="panel"><h2>3つのドメインと配点</h2>${Object.entries(DOM).map(([k, d]) => `<div class="dom"><div class="dh"><b>${d.name}（${d.ja}）</b><span>${Math.round(d.w * 100)}%</span></div>${bar(d.w / 0.41 * 100)}<p class="note">${esc(d.desc)}</p></div>`).join("")}<p class="note">ビジネス環境は8%から26%に大幅増（約4問に1問）。コンプライアンス（サステナビリティを含む）、ガバナンスとエスカレーション、変更管理、外部環境の把握が問われる。</p></div></section>
  <section class="band"><h2>出題の変化：知識の想起から、状況での判断へ</h2>
    <div class="facts"><div><b>60%以上</b><span>アジャイルまたはハイブリッドの状況設定</span></div><div><b>状況判断</b><span>定義を問うのではなく「このPMは何をすべきか」を問う</span></div><div><b>多様な形式</b><span>単一選択に加え、複数選択・マッチング・ホットスポット・穴埋め</span></div><div><b>4段階評価</b><span>Above Target／Target／Below Target／Needs Improvement</span></div></div>
    <h3>解き方の4つのステップ</h3><ol class="steps">${window.STYLE_SHIFT.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join("")}</ol></section>
  <section class="band"><h2>PMPのマインドセット</h2><div class="mind">${window.MINDSET.map(([t, d]) => `<div><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join("")}</div></section>
  <section class="band"><h2>ECO 2026のタスクと、この教材の章</h2><p class="note">タスク名は、教材のサンプル試験（206問）の見出しをもとに訳したもの。右端の章で主に扱っています。</p>
    ${Object.entries(E).map(([k, list]) => `<h3>${DOM[k].name}</h3><div class="scroll"><table class="stack"><thead><tr><th>タスク</th><th>内容</th><th>英語名</th><th>章</th></tr></thead><tbody>${list.map(([c, j, en, ch]) => `<tr><td>${c}</td><td>${esc(j)}</td><td>${esc(en)}</td><td><a href="#practice" data-act="ch" data-ch="${ch}">${esc(CHMAP[ch].no)}</a></td></tr>`).join("")}</tbody></table></div>`).join("")}</section>
  <section class="band"><h2>章立てと教材PDF</h2><div class="scroll"><table class="stack"><thead><tr><th>章</th><th>内容</th><th>ECO</th><th>教材PDF</th><th>問題数</th></tr></thead><tbody>${CH.map(c => `<tr><td>${esc(c.no)}</td><td>${esc(c.name)}</td><td>${esc(c.eco)}</td><td>${esc(c.pdf)}</td><td>${Q.filter(q => q.ch === c.id).length}</td></tr>`).join("")}</tbody></table></div>
    <p class="note">補助資料：009 チートシート、008 マインドセット、053 アジャイル・チートシート、331 倫理・職務規定、333 公式集、332 頻出概念、010 出題形式の変更、011 解答のコツ。</p></section>
  <section class="band"><h2>覚えておく公式</h2><p class="note">2026年版の試験では計算そのものより「指標の意味と次の行動」が問われるが、意味を理解するために公式を押さえておく。</p><div class="scroll"><table class="stack"><thead><tr><th>指標</th><th>式</th><th>メモ</th></tr></thead><tbody>${window.FORMULAS.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join("")}</tbody></table></div></section>`;
}

// ───────── 教科書（章ごとの解説） ─────────
const SEC = Object.fromEntries(CH.map(c => [c.pdf.split(" ")[0], c.pdf.slice(4)]));
const srcTxt = s => { const [f, ...r] = s.split(" "); return `教材「${SEC[f] || f}」スライド ${r.join(" ")}`; };
const ntok = s => String(s || "").match(/[ァ-ヶー・]{3,}|[A-Za-z][A-Za-z0-9&\-]{1,}|[一-龠々]{2,}/g) || [];
const NIDX = {};
function noteHit(q) {
  // 問題文の用語と、解説トピックの用語（見出しの語を重く、珍しい語ほど重く）を照らし合わせて、いちばん近いトピックを選ぶ
  const L = NOTES[q.ch]; if (!L?.length) return -1;
  if (!NIDX[q.ch]) { const kws = L.map(t => { const m = new Map(), add = (w, wt) => m.set(w, Math.max(m.get(w) || 0, wt)); ntok(t.h).forEach(w => add(w, 3)); [t.p, t.ex, ...(t.li || []), ...(t.tb || []).flat()].forEach(x => ntok(x).forEach(w => add(w, 1))); return m; }); const df = new Map(); kws.forEach(m => m.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1))); NIDX[q.ch] = { kws, df }; }
  const I = NIDX[q.ch], qt = new Set(ntok(q.q + (q.e || "") + (q.tip || "")));
  let best = -1, bs = 0;
  I.kws.forEach((m, i) => { let sc = 0; m.forEach((wt, w) => { if (qt.has(w)) sc += wt * Math.log(1 + L.length / I.df.get(w)) * Math.min(w.length, 6); }); if (sc > bs) { bs = sc; best = i; } });
  return best;
}
function noteLink(q) { if (!NOTES[q.ch]) return ""; const i = noteHit(q); return `<p class="tip"><a href="#notes/${i >= 0 ? q.ch + "-" + i : q.ch}">${i >= 0 ? `教科書で確認：「${esc(NOTES[q.ch][i].h)}」` : "この章の教科書を開く"}</a></p>`; }
function tableHtml(tb) { const [h, ...rows] = tb; return `<div class="scroll"><table class="stack nt"><thead><tr>${h.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, j) => j ? `<td>${esc(c)}</td>` : `<td><b>${esc(c)}</b></td>`).join("")}</tr>`).join("")}</tbody></table></div>`; }
function topicHtml(ch, t, i, label) {
  const k = ch + "-" + i, done = !!S.read[k];
  return `<article class="topic ${done ? "done" : ""}" id="t-${k}">
    <div class="th"><h3>${label ? `<span class="tag">${esc(label)}</span>` : `<span class="tn">${i + 1}</span>`}${esc(t.h)}</h3><label class="rd"><input type="checkbox" data-rd="${k}" ${done ? "checked" : ""}><span>読んだ</span></label></div>
    ${t.p ? `<p class="np">${esc(t.p)}</p>` : ""}
    ${t.tb ? tableHtml(t.tb) : ""}
    ${t.li ? `<ul class="pts">${t.li.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${t.ex ? `<p class="ex"><b>試験のポイント</b>${esc(t.ex)}</p>` : ""}
    <p class="src">${esc(srcTxt(t.src))}</p>
  </article>`;
}
let noteQ = "";
function noteSearch(q) {
  const w = q.trim().toLowerCase(); if (!w) return "";
  const hits = []; CH.forEach(c => (NOTES[c.id] || []).forEach((t, i) => { const all = [t.h, t.p, t.ex, ...(t.li || []), ...(t.tb || []).flat()].join(" ").toLowerCase(); if (all.includes(w)) hits.push([c, t, i]); }));
  return hits.length ? `<p class="note">${hits.length}件のトピックが見つかりました。</p>${hits.slice(0, 30).map(([c, t, i]) => topicHtml(c.id, t, i, c.no)).join("")}` : `<p class="note">「${esc(q)}」を含むトピックは見つかりませんでした。別の言葉（例：英語の略語やカタカナ）でも試してください。</p>`;
}
function notesView() {
  const ch = CHMAP[S.noteCh] ? S.noteCh : "s1", c = CHMAP[ch], L = NOTES[ch] || [], r = chRead(ch), st = chStats(ch);
  const allN = CH.reduce((s, x) => s + chRead(x.id).n, 0), allR = CH.reduce((s, x) => s + chRead(x.id).r, 0);
  return `<section class="band">
    <h1>教科書</h1>
    <p class="note">教材PDFの各章の解説を、日本語で要点に整理しました。問題を解く前のインプットと、間違えた後の確認に使ってください。読み終えたトピックに「読んだ」を付けると、5 XPが入り、進み具合が残ります。</p>
    <div class="nsum"><span>全体の読了 ${allR}/${allN}トピック</span>${bar(pct(allR, allN))}</div>
    <label class="nsearch"><span>キーワードで探す</span><input type="search" id="nq" placeholder="例：フロート、RACI、コンティンジェンシー予備" value="${esc(noteQ)}"></label>
    <div id="nres">${noteSearch(noteQ)}</div>
  </section>
  <section class="band ${noteQ.trim() ? "hide" : ""}" id="nbody">
    <div class="ntabs" role="tablist">${CH.map(x => { const rr = chRead(x.id); return `<button role="tab" aria-selected="${x.id === ch}" class="${x.id === ch ? "on" : ""}" data-act="nch" data-ch="${x.id}"><b>${esc(x.no)}</b><span>${rr.r}/${rr.n}</span></button>`; }).join("")}</div>
    <div class="nhead">
      <div><p class="k">第${esc(c.no)}章・${esc(c.eco)}</p><h2>${esc(c.name)}</h2><p class="note">${esc(c.en)}</p></div>
      <div class="nst"><div class="dh"><b>読了</b><span>${r.r}/${r.n}</span></div>${bar(pct(r.r, r.n))}<div class="dh"><b>習熟度</b><span>${st.mastery}%</span></div>${bar(st.mastery)}<div class="row"><button class="pri" data-act="ch" data-ch="${ch}">この章を10問解く</button></div></div>
    </div>
    <ol class="toc">${L.map((t, i) => `<li class="${S.read[ch + "-" + i] ? "done" : ""}"><button class="lk" data-act="jump" data-k="${ch}-${i}">${esc(t.h)}</button></li>`).join("")}</ol>
    ${L.map((t, i) => topicHtml(ch, t, i)).join("")}
    <div class="nend"><p>${r.r === r.n ? "この章はすべて読み終えました。問題で定着を確かめましょう。" : `あと${r.n - r.r}トピックで、この章を読み終えます。`}</p><div class="row"><button class="pri" data-act="ch" data-ch="${ch}">この章を10問解く</button>${(() => { const j = CH.findIndex(x => x.id === ch); return j < CH.length - 1 ? `<button data-act="nch" data-ch="${CH[j + 1].id}">次の章へ（${esc(CH[j + 1].no)}）</button>` : ""; })()}</div></div>
  </section>`;
}

// ───────── 操作 ─────────
document.addEventListener("click", e => {
  const nv = e.target.closest("nav a");
  if (nv) { if (sess && sess.done) sess = null; if (nv.getAttribute("href") === location.hash) { e.preventDefault(); route(); } return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act;
  if (a === "nch") { S.noteCh = b.dataset.ch; save(); history.replaceState(null, "", "#notes/" + b.dataset.ch); render(); $("#nbody")?.scrollIntoView(); return; }
  if (a === "jump") { document.getElementById("t-" + b.dataset.k)?.scrollIntoView({ behavior: "smooth" }); return; }
  if (a === "ch") { e.preventDefault(); startSession("practice", buildPractice({ ch: b.dataset.ch, dom: "all", pat: "all", n: 10, how: "new" }), `${CHMAP[b.dataset.ch].no} ${CHMAP[b.dataset.ch].name.split("：")[0]}`); }
  else if (a === "quick") { const w = CH.map(c => [c.id, chStats(c.id)]).sort((x, y) => (x[1].mastery + x[1].acc / 10) - (y[1].mastery + y[1].acc / 10)); const ids = [...buildPractice({ ch: w[0][0], dom: "all", pat: "all", n: 5, how: "new" }), ...buildPractice({ ch: "all", dom: "all", pat: "all", n: 5, how: "weak" })]; startSession("practice", [...new Set(ids)], "今日の10問"); }
  else if (a === "startp") { const o = window._popt; startSession("practice", buildPractice(o), o.ch === "all" ? "練習" : `${CHMAP[o.ch].no} ${CHMAP[o.ch].name.split("：")[0]}`); }
  else if (a === "calcdrill") startSession("practice", buildPractice({ ch: "all", dom: "all", pat: "計算", n: 10, how: "random" }), "計算ドリル");
  else if (a === "review") { const d = shuffle(dueList()).slice(0, 30); if (d.length) startSession("review", d, "今日の復習"); }
  else if (a === "wrongset") startSession("review", shuffle(Object.entries(S.qs).filter(([id, r]) => r.ok === false && QMAP[id]).map(([id]) => id)).slice(0, 20), "不正解の問題");
  else if (a === "exam") startSession("exam", buildExam(+b.dataset.n), `${b.querySelector("b").textContent}`, +b.dataset.m);
  else if (a === "submit") submitAnswer();
  else if (a === "next") nextQ();
  else if (a === "prev") { sess.i--; render(); }
  else if (a === "enext") { if (sess.i < sess.items.length - 1) sess.i++; else $(".grid")?.scrollIntoView({ behavior: "smooth" }); render(); }
  else if (a === "go") { sess.i = +b.dataset.i; render(); window.scrollTo({ top: 0 }); }
  else if (a === "flag") { const it = sess.items[sess.i]; it.flag = !it.flag; render(); }
  else if (a === "finish") { const un = sess.items.filter(x => !answered(qOf(x), x)).length; if (un && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = `未解答が${un}問あります。もう一度押すと提出します`; return; } finishExam(); }
  else if (a === "quit") { if (sess.mode === "exam" && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = "もう一度押すと中断（記録されません）"; return; } clearInterval(timerI); const m = sess.mode; sess = null; location.hash = m === "exam" ? "#exam" : "#home"; render(); }
  else if (a === "again") { const m = sess.mode, t = sess.title, n = sess.items.length, mins = sess.mins; sess = null; if (m === "exam") startSession("exam", buildExam(n), t, mins); else if (m === "review") { location.hash = "#review"; render(); } else { const chId = CH.find(c => t.startsWith(c.no + " "))?.id; startSession("practice", t === "計算ドリル" ? buildPractice({ ch: "all", dom: "all", pat: "計算", n, how: "random" }) : buildPractice(chId ? { ch: chId, dom: "all", pat: "all", n, how: "new" } : (window._popt || { ch: "all", dom: "all", pat: "all", n, how: "weak" })), t); } }
  else if (a === "home") { sess = null; location.hash = "#home"; render(); }
  else if (a === "delmopa") { S.mopa.splice(+b.dataset.i, 1); save(); render(); }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (sess && !sess.done && t.closest(".quiz")) {
    const it = sess.items[sess.i], q = qOf(it); if (it.checked && sess.mode !== "exam") return;
    if (t.dataset.mi !== undefined) { it.resp = Object.assign({}, it.resp, { [t.dataset.mi]: t.value }); }
    else if (q.k === "multi") { it.resp = [...document.querySelectorAll('.opts input:checked')].map(x => +x.value); }
    else if (t.name === "o") it.resp = +t.value;
    const y = window.scrollY; render(); window.scrollTo({ top: y }); return;
  }
  if (t.id?.startsWith("p-")) { const k = t.id.slice(2); window._popt[k] = k === "n" ? +t.value : t.value; render(); }
  else if (t.id === "goal") { S.goal = +t.value; save(); render(); }
  else if (t.id === "exam-date") { S.examDate = t.value; save(); render(); }
  else if (t.id === "start-date") { S.startDate = t.value; save(); render(); }
  else if (t.dataset.ck) { S.checks[t.dataset.ck] = t.checked; if (!t.checked) delete S.checks[t.dataset.ck]; else gainXp(5); checkBadges(); save(); render(); }
  else if (t.dataset.rd) { const k = t.dataset.rd; if (t.checked) { if (!S.readXp[k]) { S.readXp[k] = 1; gainXp(5); } S.read[k] = Date.now(); } else delete S.read[k]; checkBadges(); save(); const y = window.scrollY; render(); window.scrollTo({ top: y }); }
  else if (t.dataset.pl !== undefined) { if (t.checked) { S.plan[t.dataset.pl] = 1; gainXp(10); } else delete S.plan[t.dataset.pl]; save(); render(); }
});
document.addEventListener("input", e => {
  if (e.target.id !== "nq") return;
  noteQ = e.target.value; $("#nres").innerHTML = noteSearch(noteQ); $("#nbody")?.classList.toggle("hide", !!noteQ.trim());
});
document.addEventListener("submit", e => {
  if (e.target.id !== "mopa") return; e.preventDefault();
  const M = window.MOPA_EXAM, r = { date: $("#mo-d").value || today() };
  for (const k of Object.keys(M)) { const v = Math.max(0, Math.min(M[k], parseInt($("#mo-" + k).value, 10) || 0)); r[k] = v; }
  S.mopa.push(r); gainXp(50); checkBadges(); save(); render(); toast("サンプル試験のスコアを記録しました（＋50 XP）");
});
addEventListener("hashchange", () => { if (sess && sess.done) sess = null; route(); });

// 再読み込み（新しい版の公開など）でも、解いている途中のセッションを戻す
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ sess, popt: window._popt || null }));
function start(d) { if (d?.sess) { sess = d.sess; if (sess.mins && !sess.done) timerI = setInterval(tick, 1000); } if (d?.popt) window._popt = d.popt; checkBadges(); route(); }
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
