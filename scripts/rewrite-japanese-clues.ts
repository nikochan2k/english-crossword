// 和英モード用の日本語ヒント (clue) を、説明文ではなく素直な訳語に書き直す。
//
// - src/data/<級>.csv の全単語について、英語ヒント (clue_en) の意味に合う訳語を claude -p に作らせる
// - 結果は CSV と scripts/pool/<級>.json の両方に反映する
//
// 使い方: bun scripts/rewrite-japanese-clues.ts [級ID...]
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { parsePuzzles } from "../src/csv";
import { esc } from "./generate-puzzles";

const run = promisify(execFile);

const GRADES = [
	"grade5",
	"grade4",
	"grade3",
	"gradepre2",
	"gradepre2plus",
	"grade2",
	"gradepre1",
	"grade1",
];
const BATCH = 60;
const MAX_ROUNDS = 4;

type PoolWord = { word: string; clue: string; clue_en?: string };

async function ask(
	items: { word: string; en: string; ja: string }[],
): Promise<Map<string, string>> {
	const list = items.map((x) => `${x.word} | ${x.en} | 旧: ${x.ja}`).join("\n");
	const prompt = `次の英単語それぞれに、和英クロスワード用の日本語ヒントを付けよ。
- 英和辞典の見出しのような素直な訳語にする（例: book→「本」、angry→「怒った」、memory→「記憶」、rest→「休む」）
- 説明文・言い換えにしない。「〜する道具」「〜の色」のような遠回しな表現は不可
- 意味は「|」の後の英語説明に合わせる。品詞も合わせる（動詞は「〜する」、形容詞は「〜な」「〜い」など）
- 訳語が複数あるなら代表的なものを1〜2個まで「、」区切り。12文字以内
- 訳語がカタカナの外来語しかない語（coffee、banana など）だけは、答えが丸わかりになるので短い説明にする（例: coffee→「焙煎した豆の飲み物」）
- 英字は含めない
- 出力は JSON 配列のみ。説明・コードフェンス不要。形式: [{"word":"book","clue":"本"}]

${list}`;
	const { stdout } = await run(
		"claude",
		["-p", prompt, "--model", "sonnet", "--tools", ""],
		{ maxBuffer: 10 * 1024 * 1024, timeout: 300_000 },
	);
	const m = stdout.match(/\[[\s\S]*\]/);
	if (!m) throw new Error("JSON配列なし");
	const arr: unknown = JSON.parse(m[0]);
	const out = new Map<string, string>();
	if (!Array.isArray(arr)) return out;
	for (const x of arr) {
		const w = typeof x?.word === "string" ? x.word.trim().toLowerCase() : "";
		const ja = typeof x?.clue === "string" ? x.clue.trim() : "";
		if (w && ja && !/[a-zA-Z]/.test(ja)) out.set(w, ja);
	}
	return out;
}

async function rewrite(grade: string) {
	const csvFile = new URL(`../src/data/${grade}.csv`, import.meta.url);
	const poolFile = new URL(`./pool/${grade}.json`, import.meta.url);
	const puzzles = parsePuzzles(readFileSync(csvFile, "utf8"));
	const pool: PoolWord[] = existsSync(poolFile)
		? JSON.parse(readFileSync(poolFile, "utf8"))
		: [];

	const todo = new Map<string, { en: string; ja: string }>();
	for (const p of pool) todo.set(p.word, { en: p.clue_en ?? "", ja: p.clue });
	for (const p of puzzles)
		for (const e of p.entries)
			todo.set(e.word.toLowerCase(), { en: e.clueEn, ja: e.clue });

	const ja = new Map<string, string>();
	for (let round = 0; round < MAX_ROUNDS && todo.size > 0; round++) {
		const items = [...todo].map(([word, v]) => ({ word, ...v }));
		const batches = Array.from(
			{ length: Math.ceil(items.length / BATCH) },
			(_, i) => items.slice(i * BATCH, (i + 1) * BATCH),
		);
		const results = await Promise.allSettled(batches.map(ask));
		for (const r of results) {
			if (r.status === "rejected") {
				console.error(`${grade}: 失敗 ${String(r.reason).slice(0, 200)}`);
				continue;
			}
			for (const [w, c] of r.value)
				if (todo.has(w)) {
					ja.set(w, c);
					todo.delete(w);
				}
		}
		console.log(`${grade}: round ${round + 1} 残り ${todo.size}`);
	}

	for (const p of pool) p.clue = ja.get(p.word) ?? p.clue;
	writeFileSync(poolFile, `${JSON.stringify(pool, null, "\t")}\n`);

	let text = "id,word,clue,clue_en,row,col,dir\n";
	for (const p of puzzles)
		for (const e of p.entries) {
			const clue = ja.get(e.word.toLowerCase()) ?? e.clue;
			text += `${p.id},${e.word},${esc(clue)},${esc(e.clueEn)},${e.row},${e.col},${e.dir}\n`;
		}
	parsePuzzles(text);
	writeFileSync(csvFile, text);
	if (todo.size > 0)
		console.error(`${grade}: 未更新 ${[...todo.keys()].join(", ")}`);
}

if (import.meta.main) {
	const only = process.argv.slice(2);
	await Promise.all(
		GRADES.filter((g) => only.length === 0 || only.includes(g)).map(rewrite),
	);
}
