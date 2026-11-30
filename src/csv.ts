import type { Dir, Entry, Puzzle } from "./types";

/** ダブルクォート対応の簡易 CSV パーサ */
function parseRows(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let quoted = false;

	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"') {
				if (text[i + 1] === '"') {
					cell += '"';
					i++;
				} else {
					quoted = false;
				}
			} else {
				cell += c;
			}
		} else if (c === '"') {
			quoted = true;
		} else if (c === ",") {
			row.push(cell);
			cell = "";
		} else if (c === "\n" || c === "\r") {
			if (c === "\r" && text[i + 1] === "\n") i++;
			row.push(cell);
			cell = "";
			rows.push(row);
			row = [];
		} else {
			cell += c;
		}
	}
	if (cell || row.length > 0) {
		row.push(cell);
		rows.push(row);
	}
	return rows;
}

type RawEntry = Omit<Entry, "no">;

/** 単語の i 文字目のマス座標 */
export function cellOf(e: Pick<Entry, "row" | "col" | "dir">, i: number) {
	return e.dir === "A"
		? { row: e.row, col: e.col + i }
		: { row: e.row + i, col: e.col };
}

function buildPuzzle(id: string, raws: RawEntry[]): Puzzle {
	const rows =
		Math.max(...raws.map((e) => cellOf(e, e.word.length - 1).row)) + 1;
	const cols =
		Math.max(...raws.map((e) => cellOf(e, e.word.length - 1).col)) + 1;
	const solution: (string | null)[][] = Array.from({ length: rows }, () =>
		Array.from({ length: cols }, () => null),
	);

	// 交差マスで文字が食い違わないか
	for (const e of raws) {
		for (let i = 0; i < e.word.length; i++) {
			const { row, col } = cellOf(e, i);
			const ch = e.word[i] as string;
			const cur = solution[row]?.[col];
			if (cur && cur !== ch) {
				throw new Error(`${id}: ${e.word} が (${row},${col}) で衝突`);
			}
			(solution[row] as (string | null)[])[col] = ch;
		}
	}

	// 宣言されていない 2 文字以上の連続（意図しない隣接）がないか
	const declared = new Set(
		raws.map((e) => `${e.dir}:${e.row}:${e.col}:${e.word.length}`),
	);
	const scan = (dir: Dir) => {
		const outer = dir === "A" ? rows : cols;
		const inner = dir === "A" ? cols : rows;
		for (let o = 0; o < outer; o++) {
			let start = -1;
			for (let n = 0; n <= inner; n++) {
				const r = dir === "A" ? o : n;
				const c = dir === "A" ? n : o;
				const filled = n < inner && solution[r]?.[c] != null;
				if (filled && start < 0) start = n;
				if (!filled && start >= 0) {
					const len = n - start;
					const key =
						dir === "A" ? `A:${o}:${start}:${len}` : `D:${start}:${o}:${len}`;
					if (len >= 2 && !declared.has(key)) {
						throw new Error(`${id}: 未定義の連続マス ${key}`);
					}
					start = -1;
				}
			}
		}
	};
	scan("A");
	scan("D");

	// 番号付け: 行優先で、単語の開始マスに 1 から振る
	const nos = new Map<string, number>();
	const sorted = [...raws].sort((a, b) => a.row - b.row || a.col - b.col);
	for (const e of sorted) {
		const k = `${e.row}:${e.col}`;
		if (!nos.has(k)) nos.set(k, nos.size + 1);
	}
	const entries = sorted.map((e) => ({
		...e,
		no: nos.get(`${e.row}:${e.col}`) as number,
	}));
	return { id, rows, cols, entries, solution };
}

/** 1行目はヘッダ。列: id,word,clue,row,col,dir（A=横 / D=縦） */
export function parsePuzzles(text: string): Puzzle[] {
	const groups = new Map<string, RawEntry[]>();
	for (const [id, word, clue, row, col, dir] of parseRows(text).slice(1)) {
		if (!id?.trim() || !word?.trim()) continue;
		if (dir !== "A" && dir !== "D")
			throw new Error(`${id}: dir が不正 (${dir})`);
		const list = groups.get(id.trim()) ?? [];
		list.push({
			word: word.trim().toUpperCase(),
			clue: (clue ?? "").trim(),
			row: Number(row),
			col: Number(col),
			dir,
		});
		groups.set(id.trim(), list);
	}
	return [...groups].map(([id, raws]) => buildPuzzle(id, raws));
}
