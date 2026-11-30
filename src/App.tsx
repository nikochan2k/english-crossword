import { useState } from "react";
import { parsePuzzles } from "./csv";
import { Game } from "./Game";
import { LEVELS } from "./levels";
import type { Level, Puzzle } from "./types";
import { btnLevel, levelColors, panel } from "./ui";

type Screen =
	| { name: "menu" }
	| { name: "game"; level: Level; puzzles: Puzzle[]; index: number };

export function App() {
	const [screen, setScreen] = useState<Screen>({ name: "menu" });
	const [loading, setLoading] = useState(false);

	const start = async (level: Level) => {
		if (loading) return;
		setLoading(true);
		try {
			const puzzles = parsePuzzles(await level.load());
			if (puzzles.length === 0) return;
			setScreen({ name: "game", level, puzzles, index: 0 });
		} catch (e) {
			console.error(e);
			alert("クロスワードデータの読み込みに失敗しました");
		} finally {
			setLoading(false);
		}
	};

	return (
		<main className="mx-auto flex h-dvh max-w-md flex-col gap-2 p-3">
			{screen.name === "menu" && (
				<>
					<h1 className="mt-1 text-[1.6rem] font-black tracking-wide text-fg [text-shadow:3px_3px_0_var(--color-accent)]">
						English Crossword
					</h1>
					<section className={panel}>
						<p>英検の級を選んでスタート。ヒントを見て英単語を埋めよう。</p>
						<div className="my-3 grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2.5">
							{LEVELS.map((level, i) => (
								<button
									key={level.id}
									type="button"
									className={`${btnLevel} ${levelColors[i % levelColors.length]}`}
									disabled={loading}
									onClick={() => start(level)}
								>
									英検{level.name}
								</button>
							))}
						</div>
					</section>
				</>
			)}

			{screen.name === "game" && (
				<Game
					// 問題ごとに状態をリセット
					key={screen.puzzles[screen.index]?.id}
					puzzle={screen.puzzles[screen.index] as Puzzle}
					onQuit={() => setScreen({ name: "menu" })}
					onNext={() =>
						setScreen({
							...screen,
							index: (screen.index + 1) % screen.puzzles.length,
						})
					}
				/>
			)}
		</main>
	);
}
