const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

type Props = {
	onKey: (ch: string) => void;
	onBackspace: () => void;
};

const key =
	"h-12 min-w-0 flex-1 rounded-lg border-2 border-line bg-btn font-mono text-lg font-semibold text-fg shadow-pop-sm touch-manipulation active:translate-y-0.5 active:bg-accent active:text-white active:shadow-none";

/** 端末のキーボードは盤面を隠すため、画面下に自前のキーボードを出す */
export function Keyboard({ onKey, onBackspace }: Props) {
	return (
		<div className="flex flex-col gap-1.5 select-none">
			{ROWS.map((row, i) => (
				<div key={row} className="flex justify-center gap-1">
					{[...row].map((ch) => (
						<button
							key={ch}
							type="button"
							className={key}
							onClick={() => onKey(ch)}
						>
							{ch}
						</button>
					))}
					{i === 2 && (
						<button
							type="button"
							aria-label="1文字消す"
							className={`${key} flex-[1.6]`}
							onClick={onBackspace}
						>
							⌫
						</button>
					)}
				</div>
			))}
		</div>
	);
}
