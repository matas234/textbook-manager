import type { MarkdownIt } from 'markdown-it';

type RenderFormula = (formula: string, displayMode: boolean) => string;

const DISPLAY_MARK = '$$';
/** A price like $5 is no formula, so no space may follow or precede the marks. */
const INLINE_FORMULA = /\$(?!\s)((?:\\.|[^\\$])+?)(?<!\s)\$(?!\d)/y;
const INLINE_DISPLAY_FORMULA = /\$\$((?:\\.|[^\\$])+?)\$\$/y;

/** Adds `$x$` inside text and `$$x$$` for formulas on lines of their own. */
export function addMath(markdown: MarkdownIt, renderFormula: RenderFormula): void {
	markdown.inline.ruler.after('escape', 'math_inline', (state, silent) => {
		const isDisplay = state.src.startsWith(DISPLAY_MARK, state.pos);
		const pattern = isDisplay ? INLINE_DISPLAY_FORMULA : INLINE_FORMULA;
		pattern.lastIndex = state.pos;
		const match = pattern.exec(state.src);
		if (!match || pattern.lastIndex > state.posMax) return false;
		if (!silent) {
			const type = isDisplay ? 'math_display' : 'math_inline';
			state.push(type, 'math', 0).content = match[1];
		}
		state.pos = pattern.lastIndex;
		return true;
	});
	markdown.block.ruler.before(
		'fence',
		'math_block',
		(state, startLine, endLine, silent) => {
			const lineAt = (line: number) =>
				state.src
					.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line])
					.trim();
			if (!lineAt(startLine).startsWith(DISPLAY_MARK)) return false;
			const formula = [lineAt(startLine).slice(DISPLAY_MARK.length)];
			let line = startLine;
			while (!formula[formula.length - 1].includes(DISPLAY_MARK)) {
				line++;
				if (line >= endLine) return false;
				formula.push(lineAt(line));
			}
			if (!formula[formula.length - 1].endsWith(DISPLAY_MARK)) return false;
			if (silent) return true;
			const token = state.push('math_display', 'math', 0);
			token.block = true;
			token.content = formula.join('\n').slice(0, -DISPLAY_MARK.length);
			state.line = line + 1;
			return true;
		},
		{ alt: ['paragraph', 'blockquote', 'list'] }
	);
	markdown.renderer.rules.math_inline = (tokens, index) =>
		renderFormula(tokens[index].content, false);
	markdown.renderer.rules.math_display = (tokens, index) =>
		renderFormula(tokens[index].content, true);
}
