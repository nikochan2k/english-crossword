export type Dir = "A" | "D";

/** ヒントの言語。ja = 和英（日本語ヒント）、en = 英英（英語ヒント） */
export type Mode = "ja" | "en";

/** 単語に使ったヒント */
export type Hint = "listen" | "answer";

export type Entry = {
	/** 盤面上の番号（横・縦で開始マスが同じなら共通） */
	no: number;
	word: string;
	/** 日本語のヒント（和英モード） */
	clue: string;
	/** 英語のヒント（英英モード）。未設定なら空文字 */
	clueEn: string;
	row: number;
	col: number;
	dir: Dir;
};

export type Puzzle = {
	id: string;
	rows: number;
	cols: number;
	entries: Entry[];
	/** 正解の文字。黒マスは null */
	solution: (string | null)[][];
};

export type Level = {
	id: string;
	name: string;
	/** CSV 本文を動的に読み込む */
	load: () => Promise<string>;
};
