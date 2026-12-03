import type { Mode } from "./types";

// モード・級ごとにクリア済みの問題 ID を localStorage に保存する
// 和英は英英モード追加前からのキーをそのまま使い、既存の進捗を引き継ぐ
const key = (mode: Mode, levelId: string) =>
	mode === "ja"
		? `english-crossword:cleared:${levelId}`
		: `english-crossword:cleared:${mode}:${levelId}`;

export function loadCleared(mode: Mode, levelId: string): Set<string> {
	try {
		const raw = localStorage.getItem(key(mode, levelId));
		const ids: unknown = raw ? JSON.parse(raw) : [];
		return new Set(
			Array.isArray(ids)
				? ids.filter((v): v is string => typeof v === "string")
				: [],
		);
	} catch {
		return new Set();
	}
}

export function saveCleared(
	mode: Mode,
	levelId: string,
	puzzleId: string,
): Set<string> {
	const cleared = loadCleared(mode, levelId);
	cleared.add(puzzleId);
	try {
		localStorage.setItem(key(mode, levelId), JSON.stringify([...cleared]));
	} catch {
		// 保存できない環境（プライベートモード等）では進捗を残さない
	}
	return cleared;
}
