import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';

/** Browsers refuse keepalive for more than 64 KiB. A character takes up to 3 bytes. */
const MAX_KEEPALIVE_LENGTH = 20_000;

export interface Position {
	/** Counted from 1. */
	page: number;
	/** How far down the page, from 0 at its top to 1 at its bottom. */
	pageFraction: number;
}

export interface Book {
	id: string;
	title: string;
	size: number;
	position: Position | null;
	/** Null until the book has sections. */
	progress: Progress | null;
	/** Null without exercises. */
	exerciseCounts: ExerciseCounts | null;
}

/** Shares of a book's pages, from 0 to 1. */
export interface Progress {
	done: number;
	skipped: number;
}

export interface ExerciseCounts {
	done: number;
	skipped: number;
	total: number;
}

export type Mark = 'done' | 'skipped';

/** What can be edited of a section. New sections have no id yet. */
export interface SectionDraft extends Position {
	id: number | null;
	title: string;
	/** 0 for a chapter, 1 for its sections, and so on. */
	depth: number;
}

export interface Section extends SectionDraft {
	id: number;
	mark: Mark | null;
	note: string | null;
	/** In reading order. */
	exercises: Exercise[];
}

export interface Exercise extends Position {
	id: number;
	title: string;
	mark: Mark | null;
}

export interface SectionList {
	/** In reading order. */
	sections: Section[];
	progress: Progress | null;
	/** Null without exercises. */
	exerciseCounts: ExerciseCounts | null;
}

export interface Outline {
	pageCount: number;
	sections: SectionDraft[];
}

export const COLORS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;
export type Color = (typeof COLORS)[number];

/** A box on a page, in fractions of the page's width and height. */
export interface PageBox {
	page: number;
	left: number;
	top: number;
	width: number;
	height: number;
}

export type Shape =
	/** One box per line of text. */
	{ kind: 'text'; text: string; boxes: PageBox[] } | { kind: 'area'; box: PageBox };

export interface Highlight {
	id: number;
	color: Color;
	shape: Shape;
	note: string | null;
}

export type SignInOutcome = 'signed-in' | 'wrong-passcode';

export async function signIn(passcode: string): Promise<SignInOutcome> {
	const response = await fetch('/api/session', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ passcode })
	});
	if (response.status === 401) return 'wrong-passcode';
	requireSuccess(response);
	return 'signed-in';
}

export function loadBooks(fetchInLoad: typeof fetch): Promise<Book[]> {
	return load(fetchInLoad, '/api/books');
}

export function loadSections(
	fetchInLoad: typeof fetch,
	bookId: string
): Promise<SectionList> {
	return load(fetchInLoad, `/api/books/${bookId}/sections`);
}

export function loadHighlights(
	fetchInLoad: typeof fetch,
	bookId: string
): Promise<Highlight[]> {
	return load(fetchInLoad, `/api/books/${bookId}/highlights`);
}

/** For `load` functions: sends a signed-out device to the sign-in page. */
async function load<Body>(fetchInLoad: typeof fetch, url: string): Promise<Body> {
	const response = await fetchInLoad(url);
	if (response.status === 401) redirect(307, resolve('/sign-in'));
	requireSuccess(response);
	return (await response.json()) as Body;
}

export async function savePosition(bookId: string, position: Position): Promise<void> {
	await send('PUT', `/api/books/${bookId}/position`, position);
}

/** Does nothing when the book already has sections. */
export async function saveFirstOutline(
	bookId: string,
	outline: Outline
): Promise<SectionList> {
	const response = await send('POST', `/api/books/${bookId}/sections`, outline);
	return (await response.json()) as SectionList;
}

export async function replaceOutline(
	bookId: string,
	outline: Outline
): Promise<SectionList> {
	const response = await send('PUT', `/api/books/${bookId}/sections`, outline);
	return (await response.json()) as SectionList;
}

export async function setSectionMark(
	bookId: string,
	sectionId: number,
	mark: Mark | null
): Promise<SectionList> {
	const url = `/api/books/${bookId}/sections/${sectionId}/mark`;
	const response = await send('PUT', url, { mark });
	return (await response.json()) as SectionList;
}

export async function setExerciseMark(
	bookId: string,
	exerciseId: number,
	mark: Mark | null
): Promise<SectionList> {
	const url = `/api/books/${bookId}/exercises/${exerciseId}/mark`;
	const response = await send('PUT', url, { mark });
	return (await response.json()) as SectionList;
}

export async function setSectionNote(
	bookId: string,
	sectionId: number,
	note: string
): Promise<SectionList> {
	const url = `/api/books/${bookId}/sections/${sectionId}/note`;
	const response = await send('PUT', url, { note });
	return (await response.json()) as SectionList;
}

export async function createHighlight(
	bookId: string,
	color: Color,
	shape: Shape
): Promise<Highlight> {
	const url = `/api/books/${bookId}/highlights`;
	const response = await send('POST', url, { color, shape });
	return (await response.json()) as Highlight;
}

export async function setHighlightColor(id: number, color: Color): Promise<void> {
	await send('PUT', `/api/highlights/${id}/color`, { color });
}

export async function setHighlightNote(id: number, note: string): Promise<void> {
	await send('PUT', `/api/highlights/${id}/note`, { note });
}

export async function deleteHighlight(id: number): Promise<void> {
	await send('DELETE', `/api/highlights/${id}`);
}

async function send(
	method: 'POST' | 'PUT' | 'DELETE',
	url: string,
	content?: object
): Promise<Response> {
	const body = content && JSON.stringify(content);
	const response = await fetch(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body,
		// Lets the request finish when the page is being closed.
		keepalive: (body?.length ?? 0) < MAX_KEEPALIVE_LENGTH
	});
	requireSuccess(response);
	return response;
}

export function bookFileUrl(bookId: string): string {
	return `/api/books/${bookId}/file`;
}

function requireSuccess(response: Response): void {
	if (!response.ok) throw new Error(`${response.url} answered ${response.status}`);
}
