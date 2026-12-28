const SAVE_DELAY_MS = 1000;

export type SaveOutcome = 'saved' | 'failed';

/** Saves the latest value once changes pause. Keeps a value that failed to save. */
export class DelayedSaver<Value> {
	readonly #save: (value: Value) => Promise<SaveOutcome>;
	#unsaved: { value: Value } | null = null;
	#lastSave: Promise<SaveOutcome> = Promise.resolve('saved');
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(save: (value: Value) => Promise<SaveOutcome>) {
		this.#save = save;
	}

	schedule(value: Value): void {
		this.#unsaved = { value };
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.saveNow(), SAVE_DELAY_MS);
	}

	/** Resolves with the outcome for the latest value, also if it is being saved. */
	saveNow(): Promise<SaveOutcome> {
		clearTimeout(this.#timer);
		if (this.#unsaved) this.#lastSave = this.#saveValue(this.#unsaved);
		return this.#lastSave;
	}

	async #saveValue(unsaved: { value: Value }): Promise<SaveOutcome> {
		this.#unsaved = null;
		const outcome = await this.#save(unsaved.value);
		if (outcome === 'failed') this.#unsaved ??= unsaved;
		return outcome;
	}
}
