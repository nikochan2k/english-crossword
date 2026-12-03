// 英英モード用の英語ヒント (clue_en) を既存データに後付けする。
//
// - src/data/<級>.csv で clue_en が空の単語を集め、claude -p (haiku) に英語ヒントを作らせる
// - 結果は scripts/pool/<級>.json にも保存し、以降の問題生成で再利用する
// - CSV は clue_en 列を含む新ヘッダ (id,word,clue,clue_en,row,col,dir) で書き直す
//
// 使い方: bun scripts/add-english-clues.ts [級ID...]
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { parsePuzzles } from "../src/csv";
import { esc, leaks } from "./generate-puzzles";

const run = promisify(execFile);

const GRADES: Record<string, string> = {
	grade5: "英検5級(中学初級)",
	grade4: "英検4級(中学中級)",
	grade3: "英検3級(中学卒業程度)",
	gradepre2: "英検準2級(高校中級)",
	gradepre2plus: "英検準2級プラス(準2級と2級の中間)",
	grade2: "英検2級(高校卒業程度)",
	gradepre1: "英検準1級(大学中級)",
	grade1: "英検1級(大学上級)",
};
const BATCH = 60;
const MAX_ROUNDS = 4;

type PoolWord = { word: string; clue: string; clue_en?: string };

async function ask(
	grade: string,
	items: { word: string; clue: string }[],
): Promise<Map<string, string>> {
	const list = items.map((x) => `${x.word} (${x.clue})`).join("\n");
	const prompt = `次の英単語それぞれに、クロスワード用の英語ヒント(英英辞典風の短い説明)を付けよ。
- 対象は${GRADES[grade]}の学習者。その級で読める易しい英語にする
- 10語以内。文頭は小文字、末尾にピリオド不要
- 括弧内の日本語ヒントと同じ意味・品詞で説明する
- 答えの単語そのもの・派生語・同じ語幹の語は絶対に含めない
- 出力は JSON 配列のみ。説明・コードフェンス不要。形式: [{"word":"apple","clue_en":"a round red or green fruit"}]

${list}`;
	const { stdout } = await run(
		"claude",
		["-p", prompt, "--model", "haiku", "--tools", ""],
		{ maxBuffer: 10 * 1024 * 1024, timeout: 300_000 },
	);
	const m = stdout.match(/\[[\s\S]*\]/);
	if (!m) throw new Error("JSON配列なし");
	const arr: unknown = JSON.parse(m[0]);
	const out = new Map<string, string>();
	if (!Array.isArray(arr)) return out;
	for (const x of arr) {
		const w = typeof x?.word === "string" ? x.word.trim().toLowerCase() : "";
		const en = typeof x?.clue_en === "string" ? x.clue_en.trim() : "";
		if (w && en && !leaks(w, en)) out.set(w, en);
	}
	return out;
}

async function fill(grade: string) {
	const csvFile = new URL(`../src/data/${grade}.csv`, import.meta.url);
	const poolFile = new URL(`./pool/${grade}.json`, import.meta.url);
	const puzzles = parsePuzzles(readFileSync(csvFile, "utf8"));
	const pool: PoolWord[] = existsSync(poolFile)
		? JSON.parse(readFileSync(poolFile, "utf8"))
		: [];

	// 単語 → 英語ヒント（CSV にあるもの > プールにあるもの）
	const en = new Map<string, string>();
	for (const p of pool) if (p.clue_en) en.set(p.word, p.clue_en);
	for (const p of puzzles)
		for (const e of p.entries)
			if (e.clueEn) en.set(e.word.toLowerCase(), e.clueEn);

	// 未設定の単語（日本語ヒントは CSV のものを渡す）
	const todo = new Map<string, string>();
	for (const p of puzzles)
		for (const e of p.entries) {
			const w = e.word.toLowerCase();
			if (!en.has(w)) todo.set(w, e.clue);
		}
	for (const p of pool)
		if (!en.has(p.word) && !todo.has(p.word)) todo.set(p.word, p.clue);

	for (let round = 0; round < MAX_ROUNDS && todo.size > 0; round++) {
		const items = [...todo].map(([word, clue]) => ({ word, clue }));
		const batches = Array.from(
			{ length: Math.ceil(items.length / BATCH) },
			(_, i) => items.slice(i * BATCH, (i + 1) * BATCH),
		);
		const results = await Promise.allSettled(batches.map((b) => ask(grade, b)));
		for (const r of results) {
			if (r.status === "rejected") {
				console.error(`${grade}: 失敗 ${String(r.reason).slice(0, 200)}`);
				continue;
			}
			for (const [w, c] of r.value)
				if (todo.has(w)) {
					en.set(w, c);
					todo.delete(w);
				}
		}
		console.log(`${grade}: round ${round + 1} 残り ${todo.size}`);
	}

	// プール更新
	for (const p of pool) {
		const c = en.get(p.word);
		if (c) p.clue_en = c;
	}
	writeFileSync(poolFile, `${JSON.stringify(pool, null, "\t")}\n`);

	// CSV 書き直し（行の並びは parsePuzzles の並びと同じく行優先）
	let text = "id,word,clue,clue_en,row,col,dir\n";
	for (const p of puzzles)
		for (const e of p.entries)
			text += `${p.id},${e.word},${esc(e.clue)},${esc(en.get(e.word.toLowerCase()) ?? "")},${e.row},${e.col},${e.dir}\n`;
	parsePuzzles(text);
	writeFileSync(csvFile, text);
	if (todo.size > 0)
		console.error(`${grade}: 未設定 ${[...todo.keys()].join(", ")}`);
}

if (import.meta.main) {
	const only = process.argv.slice(2);
	const targets = Object.keys(GRADES).filter(
		(g) => only.length === 0 || only.includes(g),
	);
	await Promise.all(targets.map(fill));
}
