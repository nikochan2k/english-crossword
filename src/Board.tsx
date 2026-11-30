import type { CSSProperties } from "react";
import { cellOf } from "./csv";
import type { Dir, Entry, Hint, Puzzle } from "./types";

type Props = {
	puzzle: Puzzle;
	/** 入力済みの文字（空は ""） */
	letters: string[][];
	sel: { row: number; col: number };
	dir: Dir;
	/** 正解で確定した単語 */
	done: Set<Entry>;
	/** 単語ごとに使ったヒント */
	hints: Map<Entry, Hint>;
	onTap: (row: number, col: number) => void;
};

/**
 * 指で押せる大きさを確保する。
 * マスは最小 40px・最大 52px。盤面が画面幅を超える場合は横スクロール。
 */
const CELL = "clamp(40px, calc((100vw - 24px) / var(--cols)), 52px)";

/** 正解済みマスの背景。ヒントなし=緑、聞いた=黄、答えを見た=灰色 */
const DONE_BG = {
	none: "bg-[#c9f5de]",
	listen: "bg-[#fff0a8]",
	answer: "bg-[#e2e0ea] text-muted",
} as const;

export function Board({
	puzzle,
	letters,
	sel,
	dir,
	done,
	hints,
	onTap,
}: Props) {
	const number = new Map<string, number>();
	for (const e of puzzle.entries) number.set(`${e.row}:${e.col}`, e.no);

	const active = puzzle.entries.find(
		(e) =>
			Array.from({ length: e.word.length }, (_, i) => cellOf(e, i)).some(
				(p) => p.row === sel.row && p.col === sel.col,
			) && e.dir === dir,
	);
	const inActive = (r: number, c: number) =>
		active
			? Array.from({ length: active.word.length }, (_, i) =>
					cellOf(active, i),
				).some((p) => p.row === r && p.col === c)
			: false;
	/**
	 * 正解済みマスの見た目。交差マスは一番ヒントの少ない単語に合わせる
	 * （ヒントなしで解いた単語は最後まで緑のまま見せたい）
	 */
	const doneStyle = (r: number, c: number) => {
		const rank = { none: 0, listen: 1, answer: 2 } as const;
		let best: keyof typeof rank | undefined;
		for (const e of done) {
			const hit = Array.from({ length: e.word.length }, (_, i) =>
				cellOf(e, i),
			).some((p) => p.row === r && p.col === c);
			if (!hit) continue;
			const h = hints.get(e) ?? "none";
			if (best === undefined || rank[h] < rank[best]) best = h;
		}
		return best && DONE_BG[best];
	};

	return (
		<div className="overflow-x-auto pb-1">
			<div
				className="mx-auto grid w-max gap-0.5"
				style={
					{
						"--cols": puzzle.cols,
						gridTemplateColumns: `repeat(${puzzle.cols}, ${CELL})`,
						gridAutoRows: CELL,
					} as CSSProperties
				}
			>
				{puzzle.solution.flatMap((line, r) =>
					line.map((ans, c) => {
						const key = `${r}:${c}`;
						if (ans === null) return <div key={key} aria-hidden="true" />;
						const isSel = sel.row === r && sel.col === c;
						const bg = isSel
							? "bg-accent text-white"
							: (doneStyle(r, c) ??
								(inActive(r, c) ? "bg-[#ffe3f0]" : "bg-panel"));
						return (
							<button
								key={key}
								type="button"
								aria-label={`${r + 1}行${c + 1}列`}
								onClick={() => onTap(r, c)}
								className={`relative flex items-center justify-center rounded-md border-2 border-line font-mono text-2xl font-semibold uppercase touch-manipulation ${bg}`}
							>
								{number.has(key) && (
									<span className="absolute left-0.5 top-0 text-[10px] font-bold leading-none text-muted">
										{number.get(key)}
									</span>
								)}
								{letters[r]?.[c]}
							</button>
						);
					}),
				)}
			</div>
		</div>
	);
}
