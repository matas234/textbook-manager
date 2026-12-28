import {
	createHighlight,
	deleteHighlight,
	setHighlightColor,
	setHighlightNote,
	type Color,
	type Highlight,
	type Shape
} from '../api';

/** The highlights of the open book. */
export class Highlights {
	readonly #bookId: string;
	readonly #changed: (highlights: Highlight[]) => void;
	#all = $state.raw<Highlight[]>([]);

	constructor(
		bookId: string,
		highlights: Highlight[],
		changed: (highlights: Highlight[]) => void
	) {
		this.#bookId = bookId;
		this.#all = highlights;
		this.#changed = changed;
	}

	get all(): Highlight[] {
		return this.#all;
	}

	async create(color: Color, shape: Shape): Promise<void> {
		const highlight = await createHighlight(this.#bookId, color, shape);
		this.#show([...this.#all, highlight]);
	}

	async setColor(id: number, color: Color): Promise<void> {
		await setHighlightColor(id, color);
		this.#change(id, { color });
	}

	async setNote(id: number, note: string): Promise<void> {
		// A note can still be open in the editor when its highlight is deleted.
		if (!this.#all.some((highlight) => highlight.id === id)) return;
		await setHighlightNote(id, note);
		this.#change(id, { note: note.trim() === '' ? null : note });
	}

	async delete(id: number): Promise<void> {
		await deleteHighlight(id);
		this.#show(this.#all.filter((highlight) => highlight.id !== id));
	}

	#change(id: number, change: Partial<Highlight>): void {
		this.#show(
			this.#all.map((highlight) =>
				highlight.id === id ? { ...highlight, ...change } : highlight
			)
		);
	}

	#show(highlights: Highlight[]): void {
		this.#all = highlights;
		this.#changed(highlights);
	}
}
