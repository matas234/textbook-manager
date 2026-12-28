import katex from 'katex';
import 'katex/dist/katex.min.css';
import MarkdownIt from 'markdown-it';
import { addMath } from './markdown-math';

const markdown = new MarkdownIt({ html: false, linkify: true });
addMath(markdown, (formula, displayMode) =>
	katex.renderToString(formula, { displayMode, throwOnError: false })
);
markdown.core.ruler.push('open_links_in_new_tab', (state) => {
	const inlineTokens = state.tokens.flatMap((token) => token.children ?? []);
	for (const token of inlineTokens) {
		if (token.type !== 'link_open') continue;
		token.attrSet('target', '_blank');
		token.attrSet('rel', 'noopener noreferrer');
	}
});

/** The result is safe to insert: HTML in the note is shown as text. */
export function renderMarkdown(text: string): string {
	return markdown.render(text);
}
