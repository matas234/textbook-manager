import MarkdownIt from 'markdown-it';
import { expect, test } from 'vitest';
import { renderMarkdown } from './markdown';
import { addMath } from './markdown-math';

const markdown = new MarkdownIt();
addMath(markdown, (formula, displayMode) =>
	displayMode ? `[display:${formula.trim()}]` : `[${formula}]`
);

test('finds formulas in text', () => {
	expect(markdown.render('Let $x_1 * y$ and $\\$2$.')).toBe(
		'<p>Let [x_1 * y] and [\\$2].</p>\n'
	);
	expect(markdown.render('So $$a$$ holds')).toBe('<p>So [display:a] holds</p>\n');
});

test('leaves prices and code alone', () => {
	expect(markdown.render('From $5 to $10')).toBe('<p>From $5 to $10</p>\n');
	expect(markdown.render('`$x$`')).toBe('<p><code>$x$</code></p>\n');
	expect(markdown.render('$$ never closed')).toBe('<p>$$ never closed</p>\n');
});

test('keeps a formula on several lines together', () => {
	const note = 'Then\n$$\na\n\n- b\n$$\nend';
	expect(markdown.render(note)).toBe('<p>Then</p>\n[display:a\n\n- b]<p>end</p>\n');
});

test('draws formulas and shows HTML as text', () => {
	expect(renderMarkdown('$x^2$')).toContain('class="katex"');
	expect(renderMarkdown('$\\broken$')).toContain('\\broken');
	expect(renderMarkdown('<img src=x onerror=alert(1)>')).toContain('&lt;img');
	expect(renderMarkdown('[a](javascript:alert(1))')).not.toContain('href');
});
