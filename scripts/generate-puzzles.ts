// 英検各級のクロスワードを生成し src/data/<級>.csv に追加する。
//
// 1. 単語プール: claude -p (haiku) に「単語 + 日本語ヒント + 英語ヒント」を作らせ scripts/pool/<級>.json に貯める
//    （座標は LLM が苦手なので任せない）
// 2. 盤面配置: プールから単語を選び、交差するようにローカルで貼り付けて盤面にする
// 3. 検証: 書き出し後に src/csv.ts の parsePuzzles で全問を再検証する
//
// 使い方: bun scripts/generate-puzzles.ts [追加問題数=30] [級ID...] [--layout-only]
//   --layout-only: LLM を呼ばず、既存プールだけで配置する
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { cellOf, parsePuzzles } from "../src/csv";
import type { Dir } from "../src/types";

const run = promisify(execFile);

const args = process.argv.slice(2);
const LAYOUT_ONLY = args.includes("--layout-only");
const positional = args.filter((a) => !a.startsWith("--"));
const COUNT = Number(positional[0] ?? 30);
const ONLY = positional.slice(1);

/** 盤面の最大サイズ。スマホ縦で 1 マス 40px 以上を保てる横幅に合わせる */
const MAX_COLS = 8;
const MAX_ROWS = 9;
const MIN_WORDS = 6;
const MAX_WORDS = 8;
const ATTEMPTS = 400;
const BATCH = 80;
const MAX_FAILS = 8;
/** 1 問あたり必要な未使用単語の目安（プール目標 = 問題数 × これ） */
const WORDS_PER_PUZZLE = 5;

const GRADES: Record<string, { label: string; desc: string }> = {
	grade5: { label: "5級", desc: "英検5級(中学初級。身近な名詞・動詞・形容詞)" },
	grade4: { label: "4級", desc: "英検4級(中学中級。日常生活の基本語彙)" },
	grade3: { label: "3級", desc: "英検3級(中学卒業程度の語彙)" },
	gradepre2: { label: "準2級", desc: "英検準2級(高校中級の語彙)" },
	gradepre2plus: {
		label: "準2級プラス",
		desc: "英検準2級プラス(準2級と2級の中間の語彙)",
	},
	grade2: {
		label: "2級",
		desc: "英検2級(高校卒業程度。社会・環境・技術の語彙)",
	},
	gradepre1: {
		label: "準1級",
		desc: "英検準1級(大学中級。時事・科学・経済の語彙)",
	},
	grade1: { label: "1級", desc: "英検1級(大学上級。高度な語彙)" },
};

const THEMES = [
	"学校",
	"家族",
	"旅行",
	"食べ物",
	"スポーツ",
	"天気",
	"買い物",
	"健康",
	"仕事",
	"科学",
	"環境",
	"歴史",
	"音楽",
	"動物",
	"技術",
	"経済",
	"芸術",
	"趣味",
	"交通",
	"感情",
	"自然",
	"文化",
	"医療",
	"教育",
];

/** clue = 日本語ヒント（和英）、clue_en = 英語ヒント（英英） */
type Word = { word: string; clue: string; clue_en?: string };
type Placed = {
	word: string;
	clue: string;
	clue_en?: string;
	row: number;
	col: number;
	dir: Dir;
};

const shuffle = <T>(arr: T[]): T[] => [...arr].sort(() => Math.random() - 0.5);
export const esc = (s: string) =>
	/[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;

// ---------- 単語プール ----------

/** 英語ヒントに答え（またはその語幹）が含まれていないか */
export function leaks(word: string, clueEn: string): boolean {
	const stem = word.length > 4 ? word.slice(0, -2) : word;
	return clueEn.toLowerCase().includes(stem.toLowerCase());
}

function extractWords(out: string): Word[] {
	const m = out.match(/\[[\s\S]*\]/);
	if (!m) throw new Error("JSON配列なし");
	const arr: unknown = JSON.parse(m[0]);
	if (!Array.isArray(arr)) throw new Error("配列ではない");
	const words: Word[] = [];
	for (const x of arr) {
		const w = typeof x?.word === "string" ? x.word.trim().toLowerCase() : "";
		const c = typeof x?.clue === "string" ? x.clue.trim() : "";
		const en = typeof x?.clue_en === "string" ? x.clue_en.trim() : "";
		// 盤面に載る 3〜8 文字の英小文字のみ。英語ヒントに答えが含まれるものは捨てる
		if (/^[a-z]{3,8}$/.test(w) && c && en && !leaks(w, en))
			words.push({ word: w, clue: c, clue_en: en });
	}
	return words;
}

async function generateWords(grade: string, known: Word[]): Promise<Word[]> {
	const themes = shuffle(THEMES).slice(0, 5).join("、");
	const examples = shuffle(known)
		.slice(0, 8)
		.map((x) => x.word)
		.join(", ");
	const prompt = `${GRADES[grade]?.desc}の英単語と日本語ヒント・英語ヒントの組を${BATCH}個作成せよ。
- 英単語は小文字のアルファベット3〜8文字のみ。固有名詞・複合語・ハイフン・略語は不可
- 日本語ヒントは英和辞典の見出しのような素直な訳語（例: book→「本」、angry→「怒った」、memory→「記憶」）。説明文にしない。英単語そのものは含めない
- 訳語がカタカナの外来語しかない語だけは、答えが丸わかりになるので短い説明にする（例: coffee→「焙煎した豆の飲み物」）
- 話題の例: ${themes}（これ以外も混ぜて多様に）
- clue_en は英英辞典風の短い英語の説明（10語以内）。その級の学習者が読める易しい英語にする。答えの単語やその派生語は含めない
- 既存単語と被らないこと。既存例: ${examples || "なし"}
- 出力は JSON 配列のみ。説明・コードフェンス不要。形式: [{"word":"apple","clue":"りんご","clue_en":"a round red or green fruit"}]`;
	const { stdout } = await run(
		"claude",
		["-p", prompt, "--model", "haiku", "--tools", ""],
		{
			maxBuffer: 10 * 1024 * 1024,
			timeout: 300_000,
		},
	);
	return extractWords(stdout);
}

function loadPool(grade: string): Word[] {
	const file = new URL(`./pool/${grade}.json`, import.meta.url);
	return existsSync(file)
		? (JSON.parse(readFileSync(file, "utf8")) as Word[])
		: [];
}

function savePool(grade: string, pool: Word[]) {
	writeFileSync(
		new URL(`./pool/${grade}.json`, import.meta.url),
		`${JSON.stringify(pool, null, "\t")}\n`,
	);
}

async function fillPool(grade: string, need: number): Promise<Word[]> {
	const pool = loadPool(grade);
	const seen = new Set(pool.map((x) => x.word));
	let fails = 0;
	while (!LAYOUT_ONLY && pool.length < need && fails < MAX_FAILS) {
		try {
			const got = await generateWords(grade, pool);
			let added = 0;
			for (const x of got) {
				if (seen.has(x.word)) continue;
				seen.add(x.word);
				pool.push(x);
				added++;
			}
			savePool(grade, pool);
			console.log(
				`${grade}: 単語 +${added} (生成${got.length}) → ${pool.length}/${need}`,
			);
			if (added === 0) fails++;
		} catch (e) {
			fails++;
			console.error(
				`${grade}: 単語生成失敗 ${fails}/${MAX_FAILS}: ${String(e).slice(0, 200)}`,
			);
		}
	}
	return pool;
}

// ---------- 盤面配置 ----------

/**
 * 配置を検証して交差数を返す。不正なら null。
 * - 交差マスの文字が一致する
 * - 盤面が MAX_COLS x MAX_ROWS に収まる
 * - 2 文字以上の連続は、宣言された単語と完全に一致する（意図しない隣接を禁止）
 */
export function evaluate(entries: Placed[]): number | null {
	const grid = new Map<string, string>();
	let crossings = 0;
	for (const e of entries) {
		for (let i = 0; i < e.word.length; i++) {
			const { row, col } = cellOf(e, i);
			const k = `${row},${col}`;
			const cur = grid.get(k);
			if (cur !== undefined) {
				if (cur !== e.word[i]) return null;
				crossings++;
			}
			grid.set(k, e.word[i] as string);
		}
	}
	const pts = [...grid.keys()].map(
		(k) => k.split(",").map(Number) as [number, number],
	);
	const rs = pts.map((p) => p[0]);
	const cs = pts.map((p) => p[1]);
	const r0 = Math.min(...rs);
	const c0 = Math.min(...cs);
	const rows = Math.max(...rs) - r0 + 1;
	const cols = Math.max(...cs) - c0 + 1;
	if (rows > MAX_ROWS || cols > MAX_COLS) return null;

	const declared = new Set(
		entries.map((e) => `${e.dir}:${e.row}:${e.col}:${e.word.length}`),
	);
	const has = (r: number, c: number) => grid.has(`${r},${c}`);
	// 各単語は連続マスの全体でなければならない。
	// 別の単語が同じ列/行で重なる（例: TIRED と RED）と、連続マスは宣言済みでも片方が埋もれる
	for (const e of entries) {
		const before = cellOf(e, -1);
		const after = cellOf(e, e.word.length);
		if (has(before.row, before.col) || has(after.row, after.col)) return null;
	}
	// start は負の座標があり得るため、番兵に -1 を使わず null で「連続中でない」を表す
	for (let r = r0; r < r0 + rows; r++) {
		let start: number | null = null;
		for (let c = c0; c <= c0 + cols; c++) {
			if (has(r, c) && start === null) start = c;
			if (!has(r, c) && start !== null) {
				if (c - start >= 2 && !declared.has(`A:${r}:${start}:${c - start}`))
					return null;
				start = null;
			}
		}
	}
	for (let c = c0; c < c0 + cols; c++) {
		let start: number | null = null;
		for (let r = r0; r <= r0 + rows; r++) {
			if (has(r, c) && start === null) start = r;
			if (!has(r, c) && start !== null) {
				if (r - start >= 2 && !declared.has(`D:${start}:${c}:${r - start}`))
					return null;
				start = null;
			}
		}
	}
	return crossings;
}

/** 既存の配置に word を交差させる全候補 */
function candidates(placed: Placed[], w: Word): Placed[] {
	const out: Placed[] = [];
	for (const p of placed) {
		for (let pi = 0; pi < p.word.length; pi++) {
			for (let wi = 0; wi < w.word.length; wi++) {
				if (p.word[pi] !== w.word[wi]) continue;
				const at = cellOf(p, pi);
				const dir: Dir = p.dir === "A" ? "D" : "A";
				out.push(
					dir === "A"
						? { ...w, row: at.row, col: at.col - wi, dir }
						: { ...w, row: at.row - wi, col: at.col, dir },
				);
			}
		}
	}
	return out;
}

/** 1 問ぶんの配置を貪欲法で試す。pool は使用回数の少ない順に渡す */
function layoutOnce(
	pool: Word[],
): { entries: Placed[]; crossings: number } | null {
	const seed = pool[
		Math.floor(Math.random() * Math.min(12, pool.length))
	] as Word;
	const placed: Placed[] = [{ ...seed, row: 0, col: 0, dir: "A" }];
	let crossings = 0;
	for (const w of shuffle(pool)) {
		if (placed.length >= MAX_WORDS) break;
		if (placed.some((p) => p.word === w.word)) continue;
		let best: Placed | null = null;
		let bestX = 0;
		for (const cand of shuffle(candidates(placed, w))) {
			const x = evaluate([...placed, cand]);
			if (x === null) continue;
			// x は盤面全体の交差数。増分が大きい（＝コンパクト）配置を優先する
			if (x > bestX || best === null) {
				best = cand;
				bestX = x;
			}
		}
		if (best) {
			placed.push(best);
			crossings = bestX;
		}
	}
	return placed.length >= MIN_WORDS ? { entries: placed, crossings } : null;
}

function layoutPuzzle(pool: Word[]): Placed[] | null {
	let best: { entries: Placed[]; crossings: number } | null = null;
	for (let i = 0; i < ATTEMPTS; i++) {
		const r = layoutOnce(pool);
		if (!r) continue;
		if (
			!best ||
			r.entries.length > best.entries.length ||
			(r.entries.length === best.entries.length && r.crossings > best.crossings)
		) {
			best = r;
		}
	}
	return best?.entries ?? null;
}

// ---------- CSV 出力 ----------

async function fill(grade: string): Promise<number> {
	const file = new URL(`../src/data/${grade}.csv`, import.meta.url);
	const header = "id,word,clue,clue_en,row,col,dir\n";
	let text = existsSync(file) ? readFileSync(file, "utf8") : header;
	if (!text.endsWith("\n")) text += "\n";

	const existing = existsSync(file) ? parsePuzzles(text) : [];
	const uses = new Map<string, number>();
	for (const p of existing) {
		for (const e of p.entries)
			uses.set(e.word.toLowerCase(), (uses.get(e.word.toLowerCase()) ?? 0) + 1);
	}

	const pool = await fillPool(grade, COUNT * WORDS_PER_PUZZLE);
	if (pool.length < MAX_WORDS) {
		console.error(`${grade}: プールが少なすぎる (${pool.length})`);
		return 0;
	}

	let added = 0;
	let next = existing.length + 1;
	let misses = 0;
	while (added < COUNT && misses < 20) {
		// 使用回数の少ない単語を優先（同数内はランダム）
		const sorted = shuffle(pool).sort(
			(a, b) => (uses.get(a.word) ?? 0) - (uses.get(b.word) ?? 0),
		);
		const entries = layoutPuzzle(sorted.slice(0, 40));
		if (!entries) {
			misses++;
			continue;
		}
		const r0 = Math.min(...entries.map((e) => e.row));
		const c0 = Math.min(...entries.map((e) => e.col));
		const id = `${grade}-${String(next++).padStart(3, "0")}`;
		for (const e of entries.sort((a, b) => a.row - b.row || a.col - b.col)) {
			text += `${id},${e.word.toUpperCase()},${esc(e.clue)},${esc(e.clue_en ?? "")},${e.row - r0},${e.col - c0},${e.dir}\n`;
			uses.set(e.word, (uses.get(e.word) ?? 0) + 1);
		}
		added++;
	}

	// 書き出す前に全問を再検証（失敗したらファイルは更新しない）
	parsePuzzles(text);
	writeFileSync(file, text);
	console.log(`${grade}: 問題 +${added} → ${existing.length + added}`);
	return added;
}

if (import.meta.main) {
	const targets = Object.keys(GRADES).filter(
		(g) => ONLY.length === 0 || ONLY.includes(g),
	);
	const results = await Promise.all(
		targets.map(async (g) => [g, await fill(g)] as const),
	);
	process.exit(results.every(([, n]) => n >= COUNT) ? 0 : 1);
}
