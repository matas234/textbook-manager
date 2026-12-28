export function isFindShortcut(event: KeyboardEvent): boolean {
	return event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'f';
}
