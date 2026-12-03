import { useState } from "react";
import { parsePuzzles } from "./csv";
import { Game } from "./Game";
import { LEVELS } from "./levels";
import { Progress } from "./Progress";
import { loadCleared, saveCleared } from "./storage";
import type { Level, Mode, Puzzle } from "./types";
import { btnLevel, btnSmall, levelColors, panel } from "./ui";

const MODES: { id: Mode; name: string; desc: string; color: string }[] = [
	{
		id: "ja",
		name: "和英モード",
		desc: "日本語のヒントから英単語を答える",
		color: "bg-[#ffd166]",
	},
	{
		id: "en",
		name: "英英モード",
		desc: "英語のヒントから英単語を答える",
		color: "bg-[#a5d8ff]",
	},
];

type Screen =
	| { name: "mode" }
	| { name: "menu" }
	| { name: "level"; level: Level; puzzles: Puzzle[] }
	| { name: "game"; level: Level; puzzles: Puzzle[]; index: number };

const title =
	"mt-1 text-[1.6rem] font-black tracking-wide text-fg [text-shadow:3px_3px_0_var(--color-accent)]";

export function App() {
	const [screen, setScreen] = useState<Screen>({ name: "mode" });
	const [mode, setMode] = useState<Mode>("ja");
	const [loading, setLoading] = useState(false);
	const [cleared, setCleared] = useState<Set<string>>(new Set());

	const open = async (level: Level) => {
		if (loading) return;
		setLoading(true);
		try {
			const puzzles = parsePuzzles(await level.load());
			if (puzzles.length === 0) return;
			setCleared(loadCleared(mode, level.id));
			setScreen({ name: "level", level, puzzles });
		} catch (e) {
			console.error(e);
			alert("クロスワードデータの読み込みに失敗しました");
		} finally {
			setLoading(false);
		}
	};

	return (
		<main className="mx-auto flex h-dvh max-w-md flex-col gap-2 p-3">
			{screen.name === "mode" && (
				<>
					<h1 className={title}>English Crossword</h1>
					<section className={panel}>
						<p>モードを選んでね。</p>
						<div className="my-3 grid gap-2.5">
							{MODES.map((m) => (
								<button
									key={m.id}
									type="button"
									className={`${btnLevel} ${m.color} !h-auto flex-col gap-1 py-4`}
									onClick={() => {
										setMode(m.id);
										setScreen({ name: "menu" });
									}}
								>
									{m.name}
									<span className="text-sm font-bold">{m.desc}</span>
								</button>
							))}
						</div>
					</section>
				</>
			)}

			{screen.name === "menu" && (
				<>
					<h1 className={title}>English Crossword</h1>
					<section className={panel}>
						<div className="mb-2 flex items-center justify-between gap-2">
							<span className="font-black">
								{MODES.find((m) => m.id === mode)?.name}
							</span>
							<button
								type="button"
								className={btnSmall}
								onClick={() => setScreen({ name: "mode" })}
							>
								モード変更
							</button>
						</div>
						<p>英検の級を選んでスタート。ヒントを見て英単語を埋めよう。</p>
						<div className="my-3 grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2.5">
							{LEVELS.map((level, i) => (
								<button
									key={level.id}
									type="button"
									className={`${btnLevel} ${levelColors[i % levelColors.length]}`}
									disabled={loading}
									onClick={() => open(level)}
								>
									英検{level.name}
								</button>
							))}
						</div>
					</section>
				</>
			)}

			{screen.name === "level" && (
				<Progress
					level={screen.level}
					mode={MODES.find((m) => m.id === mode)?.name ?? ""}
					puzzles={screen.puzzles}
					cleared={cleared}
					onBack={() => setScreen({ name: "menu" })}
					onPick={(index) => setScreen({ ...screen, name: "game", index })}
				/>
			)}

			{screen.name === "game" && (
				<Game
					// 問題ごとに状態をリセット
					key={screen.puzzles[screen.index]?.id}
					puzzle={screen.puzzles[screen.index] as Puzzle}
					mode={mode}
					onClear={(id) => setCleared(saveCleared(mode, screen.level.id, id))}
					onQuit={() =>
						setScreen({
							name: "level",
							level: screen.level,
							puzzles: screen.puzzles,
						})
					}
					onNext={() =>
						screen.index + 1 < screen.puzzles.length
							? setScreen({ ...screen, index: screen.index + 1 })
							: setScreen({
									name: "level",
									level: screen.level,
									puzzles: screen.puzzles,
								})
					}
				/>
			)}
		</main>
	);
}
