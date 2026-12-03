import type { Level, Puzzle } from "./types";
import { btnSmall, panel } from "./ui";

type Props = {
	level: Level;
	/** 表示用のモード名 */
	mode: string;
	puzzles: Puzzle[];
	cleared: Set<string>;
	onBack: () => void;
	onPick: (index: number) => void;
};

/** 級を選んだあとの問題一覧。クリア済みの問題と進み具合を表示する */
export function Progress({
	level,
	mode,
	puzzles,
	cleared,
	onBack,
	onPick,
}: Props) {
	const count = puzzles.filter((p) => cleared.has(p.id)).length;
	const rate = Math.round((count / puzzles.length) * 100);
	// 最初の未クリア問題を「次」として目立たせる
	const next = puzzles.findIndex((p) => !cleared.has(p.id));

	return (
		<section className="flex min-h-0 flex-1 flex-col gap-2">
			<div className="flex items-center justify-between">
				<button type="button" className={btnSmall} onClick={onBack}>
					もどる
				</button>
				<h2 className="text-center text-lg font-black leading-tight">
					英検{level.name}
					<span className="block text-xs text-muted">{mode}</span>
				</h2>
				<span className="w-[4.5rem]" />
			</div>

			<div className={panel}>
				<div className="mb-2 flex items-baseline justify-between font-bold">
					<span>クリア</span>
					<span>
						<span className="text-2xl text-accent">{count}</span> /{" "}
						{puzzles.length} 問
					</span>
				</div>
				<div className="h-4 overflow-hidden rounded-full border-2 border-line bg-bg">
					<div
						className="h-full bg-ok transition-all"
						style={{ width: `${rate}%` }}
					/>
				</div>
				{next >= 0 ? (
					<button
						type="button"
						className={`${btnSmall} mt-3 w-full !py-2 !text-base`}
						onClick={() => onPick(next)}
					>
						{count === 0 ? "はじめる" : "つづきから"}（第{next + 1}問）
					</button>
				) : (
					<p className="mt-3 text-center font-bold">全問クリア！🎉</p>
				)}
			</div>

			<div className="min-h-0 flex-1 overflow-y-auto pb-1">
				<div className="grid grid-cols-5 gap-2 p-1">
					{puzzles.map((p, i) => {
						const done = cleared.has(p.id);
						const bg = done
							? "bg-[#c9f5de]"
							: i === next
								? "bg-[#ffe3f0]"
								: "bg-panel";
						return (
							<button
								key={p.id}
								type="button"
								onClick={() => onPick(i)}
								aria-label={`第${i + 1}問${done ? "（クリア済み）" : ""}`}
								className={`relative flex aspect-square items-center justify-center rounded-xl border-2 border-line font-bold shadow-pop-sm touch-manipulation active:translate-y-0.5 active:shadow-none ${bg}`}
							>
								{i + 1}
								{done && (
									<span className="absolute right-0.5 top-0 text-xs text-ok">
										✓
									</span>
								)}
							</button>
						);
					})}
				</div>
			</div>
		</section>
	);
}
