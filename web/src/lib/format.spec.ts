import { expect, test } from 'vitest';
import { formatShare, formatSize } from './format';

test('shows sizes in megabytes', () => {
	expect(formatSize(2_459_786)).toBe('2.5 MB');
	expect(formatSize(52_000_000)).toBe('52.0 MB');
});

test('shows 100% only when everything is complete', () => {
	expect(formatShare(0.999)).toBe('99%');
	expect(formatShare(0.6 + 0.3)).toBe('90%');
	expect(formatShare(0.7 + 0.1 + 0.2)).toBe('100%');
});
