import { useEffect, useMemo, useRef, useState } from "react";
import { Board } from "./Board";
import { cellOf } from "./csv";
import { Keyboard } from "./Keyboard";
import type { Dir, Entry, Hint, Mode, Puzzle } from "./types";
import { btnSmall, panel } from "./ui";

type Props = {
	puzzle: Puzzle;
	/** ヒントの言語 */
	mode: Mode;
	/** クリアした瞬間に一度だけ呼ばれる */
	onClear: (puzzleId: string) => void;
	onQuit: () => void;
	onNext: () => void;
};

type Pos = { row: number; col: number };

const cells = (e: Entry): Pos[] =>
	Array.from({ length: e.word.length }, (_, i) => cellOf(e, i));

const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

/** 英単語を読み上げる。前の読み上げの後ろに並ぶ */
const speak = (word: string) => {
	if (!canSpeak) return;
	const u = new SpeechSynthesisUtterance(word.toLowerCase());
	u.lang = "en-US";
	u.rate = 0.8;
	speechSynthesis.speak(u);
};

export function Game({ puzzle, mode, onClear, onQuit, onNext }: Props) {
	const [letters, setLetters] = useState(() =>
		puzzle.solution.map((line) => line.map(() => "")),
	);
	const first = puzzle.entries[0] as Entry;
	const [sel, setSel] = useState<Pos>({ row: first.row, col: first.col });
	const [dir, setDir] = useState<Dir>(first.dir);
	/** 一度でも答えを見たか聞いたらクリア扱いにしない */
	const [peeked, setPeeked] = useState(false);
	/** 単語ごとに使ったヒント（答えは聞くより優先） */
	const [hints, setHints] = useState<Map<Entry, Hint>>(() => new Map());
	const addHint = (e: Entry, h: Hint) =>
		setHints((prev) =>
			prev.get(e) === "answer" ? prev : new Map(prev).set(e, h),
		);

	const entryAt = (p: Pos, d: Dir) =>
		puzzle.entries.find(
			(e) =>
				e.dir === d && cells(e).some((c) => c.row === p.row && c.col === p.col),
		);
	const active = entryAt(sel, dir);

	const done = useMemo(
		() =>
			new Set(
				puzzle.entries.filter((e) =>
					cells(e).every((p, i) => letters[p.row]?.[p.col] === e.word[i]),
				),
			),
		[puzzle, letters],
	);
	const cleared = done.size === puzzle.entries.length;

	// 新しく正解した単語を読み上げる（交差で2語同時に揃えば順に読む）
	const prevDone = useRef(done);
	useEffect(() => {
		for (const e of done) if (!prevDone.current.has(e)) speak(e.word);
		prevDone.current = done;
	}, [done]);

	// 英英モードでは選んだ単語の英語ヒントを読み上げる（答えではないのでヒント扱いにしない）
	useEffect(() => {
		if (mode !== "en" || !active?.clueEn || !canSpeak) return;
		speechSynthesis.cancel();
		speak(active.clueEn);
	}, [mode, active]);

	// 親が毎回新しい関数を渡しても effect が再実行されないよう ref に逃がす
	const onClearRef = useRef(onClear);
	onClearRef.current = onClear;
	// 確定後は入力できないので、クリアは一度しか起きない
	useEffect(() => {
		if (cleared && !peeked) onClearRef.current(puzzle.id);
	}, [cleared, peeked, puzzle.id]);

	/** 選択中の単語を英語で読み上げる（答えを見たのと同じ扱い） */
	const listen = () => {
		if (!active || !canSpeak) return;
		// 正解済みの単語を聞き直すのはヒント扱いにしない
		if (!done.has(active)) {
			addHint(active, "listen");
			setPeeked(true);
		}
		speechSynthesis.cancel();
		speak(active.word);
	};

	/** 選択中の単語だけ正解を入れる */
	const reveal = () => {
		if (!active) return;
		setPeeked(true);
		addHint(active, "answer");
		const list = cells(active);
		setLetters((prev) =>
			prev.map((line, r) =>
				line.map((v, c) => {
					const i = list.findIndex((p) => p.row === r && p.col === c);
					return i < 0 ? v : (active.word[i] as string);
				}),
			),
		);
	};

	const tap = (row: number, col: number) => {
		const p = { row, col };
		if (sel.row === row && sel.col === col) {
			// 同じマスを再タップで縦横切替（両方向に単語があるときだけ）
			const other: Dir = dir === "A" ? "D" : "A";
			if (entryAt(p, other)) setDir(other);
			return;
		}
		setSel(p);
		if (!entryAt(p, dir)) setDir(dir === "A" ? "D" : "A");
	};

	/** 正解済みの単語に含まれるマス（交差マスも含む）は書き換え不可 */
	const locked = (p: Pos) =>
		[...done].some((e) =>
			cells(e).some((c) => c.row === p.row && c.col === p.col),
		);

	const move = (step: 1 | -1) => {
		if (!active) return;
		const list = cells(active);
		const i = list.findIndex((p) => p.row === sel.row && p.col === sel.col);
		const next = list[i + step];
		if (next) setSel(next);
	};

	const write = (p: Pos, ch: string) => {
		if (cleared || locked(p)) return;
		setLetters((prev) =>
			prev.map((line, r) =>
				line.map((v, c) => (r === p.row && c === p.col ? ch : v)),
			),
		);
	};

	const onKey = (ch: string) => {
		if (!active) return;
		const list = cells(active);
		const i = list.findIndex((p) => p.row === sel.row && p.col === sel.col);
		// 正解済みのマスに同じ文字を打ったら、なぞっただけとみなして進むのみ
		const cur = list[i];
		if (cur && locked(cur) && letters[cur.row]?.[cur.col] === ch) {
			setSel(list[i + 1] ?? cur);
			return;
		}
		// 違う文字なら正解済みのマスは飛ばして、次の書けるマスに入力する
		const j = list.findIndex((p, k) => k >= i && !locked(p));
		const target = list[j];
		if (!target) return;
		write(target, ch);
		setSel(list[j + 1] ?? target);
	};

	const onBackspace = () => {
		if (letters[sel.row]?.[sel.col] && !locked(sel)) {
			write(sel, "");
		} else {
			move(-1);
		}
	};

	/** ヒントバーの ◀ ▶ で前後の単語へ */
	const jump = (step: 1 | -1) => {
		const list = puzzle.entries;
		const i = active ? list.indexOf(active) : 0;
		const e = list[(i + step + list.length) % list.length] as Entry;
		setSel({ row: e.row, col: e.col });
		setDir(e.dir);
	};

	return (
		<section className="flex min-h-0 flex-1 flex-col gap-2">
			<div className="flex items-center justify-between">
				<button type="button" className={btnSmall} onClick={onQuit}>
					やめる
				</button>
				<span className="text-sm font-bold text-muted">
					{done.size} / {puzzle.entries.length} 単語
				</span>
				<div className="flex gap-1.5">
					<button
						type="button"
						className={btnSmall}
						onClick={listen}
						disabled={!canSpeak || !active}
					>
						🔊 聞く
					</button>
					<button
						type="button"
						className={btnSmall}
						onClick={reveal}
						disabled={cleared || !active || done.has(active)}
					>
						👀 答え
					</button>
				</div>
			</div>

			<Board
				puzzle={puzzle}
				letters={letters}
				sel={sel}
				dir={dir}
				done={done}
				hints={hints}
				onTap={tap}
			/>

			<div className={`${panel} flex items-center gap-2 !p-2`}>
				<button
					type="button"
					className={btnSmall}
					onClick={() => jump(-1)}
					aria-label="前のヒント"
				>
					◀
				</button>
				<p className="min-w-0 flex-1 text-center font-bold">
					{active ? (
						<>
							<span className="mr-1 text-ja">
								{active.no}
								{active.dir === "A" ? "→" : "↓"}
							</span>
							{/* 英語ヒントが未設定の単語は日本語ヒントで代用 */}
							{(mode === "en" && active.clueEn) || active.clue}
							<span className="ml-1 text-xs text-muted">
								{mode === "en"
									? `(${active.word.length} letters)`
									: `(${active.word.length}文字)`}
							</span>
						</>
					) : (
						"マスをタップ"
					)}
				</p>
				<button
					type="button"
					className={btnSmall}
					onClick={() => jump(1)}
					aria-label="次のヒント"
				>
					▶
				</button>
			</div>

			{cleared ? (
				<div className={`${panel} text-center`}>
					{peeked ? (
						<>
							<h2 className="mb-1 text-xl font-bold">ぜんぶ埋まった！</h2>
							<p className="mb-2 text-sm text-muted">
								ヒントを使ったのでクリアにはならないよ
							</p>
						</>
					) : (
						<h2 className="mb-2 text-xl font-bold">クリア！🎉</h2>
					)}
					<button type="button" className={btnSmall} onClick={onNext}>
						次の問題へ
					</button>
				</div>
			) : (
				<div className="mt-auto">
					<Keyboard onKey={onKey} onBackspace={onBackspace} />
				</div>
			)}
		</section>
	);
}
