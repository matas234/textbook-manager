import {
	replaceOutline,
	saveFirstOutline,
	setExerciseMark,
	setSectionMark,
	setSectionNote,
	type Mark,
	type Outline,
	type SectionList
} from '../api';
import { buildTree } from './section-tree';

/** The sections of the open book. Every change shows what the server answered. */
export class Sections {
	readonly #bookId: string;
	#list = $state.raw<SectionList>({
		sections: [],
		progress: null,
		exerciseCounts: null
	});
	readonly all = $derived(this.#list.sections);
	readonly progress = $derived(this.#list.progress);
	readonly exerciseCounts = $derived(this.#list.exerciseCounts);
	readonly tree = $derived(buildTree(this.all));

	constructor(bookId: string, list: SectionList) {
		this.#bookId = bookId;
		this.#list = list;
	}

	async saveFirstOutline(outline: Outline): Promise<void> {
		this.#list = await saveFirstOutline(this.#bookId, outline);
	}

	async replace(outline: Outline): Promise<void> {
		this.#list = await replaceOutline(this.#bookId, outline);
	}

	async setMark(sectionId: number, mark: Mark | null): Promise<void> {
		this.#list = await setSectionMark(this.#bookId, sectionId, mark);
	}

	async setExerciseMark(exerciseId: number, mark: Mark | null): Promise<void> {
		this.#list = await setExerciseMark(this.#bookId, exerciseId, mark);
	}

	async setNote(sectionId: number, note: string): Promise<void> {
		this.#list = await setSectionNote(this.#bookId, sectionId, note);
	}
}
