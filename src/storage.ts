// 級ごとにクリア済みの問題 ID を localStorage に保存する
const key = (levelId: string) => `english-crossword:cleared:${levelId}`;

export function loadCleared(levelId: string): Set<string> {
	try {
		const raw = localStorage.getItem(key(levelId));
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

export function saveCleared(levelId: string, puzzleId: string): Set<string> {
	const cleared = loadCleared(levelId);
	cleared.add(puzzleId);
	try {
		localStorage.setItem(key(levelId), JSON.stringify([...cleared]));
	} catch {
		// 保存できない環境（プライベートモード等）では進捗を残さない
	}
	return cleared;
}
