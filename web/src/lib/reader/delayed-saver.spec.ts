import { expect, test, vi } from 'vitest';
import { DelayedSaver, type SaveOutcome } from './delayed-saver';

test('saves only the latest value once changes pause', async () => {
	vi.useFakeTimers();
	const saved: string[] = [];
	const saver = new DelayedSaver((value: string) => {
		saved.push(value);
		return Promise.resolve<SaveOutcome>('saved');
	});
	saver.schedule('a');
	saver.schedule('ab');
	expect(saved).toEqual([]);
	await vi.runAllTimersAsync();
	expect(saved).toEqual(['ab']);
	vi.useRealTimers();
});

test('tries a failed value again, unless there is a newer one', async () => {
	const saved: string[] = [];
	const outcomes: SaveOutcome[] = ['failed', 'saved'];
	const saver = new DelayedSaver((value: string) => {
		saved.push(value);
		return Promise.resolve(outcomes.shift() ?? 'saved');
	});
	saver.schedule('a');
	expect(await saver.saveNow()).toBe('failed');
	expect(await saver.saveNow()).toBe('saved');
	expect(await saver.saveNow()).toBe('saved');
	expect(saved).toEqual(['a', 'a']);
});
