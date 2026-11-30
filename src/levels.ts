import type { Level } from "./types";

// 新しい級を足すときは data/ に CSV を置き、ここに追加する
// import() は押下時に別チャンクとして読み込まれる（バンドルには含まれない）
export const LEVELS: Level[] = [
	{
		id: "grade5",
		name: "5級",
		load: () =>
			import("./data/grade5.csv", { with: { type: "text" } }).then(
				(m) => m.default,
			),
	},
];
