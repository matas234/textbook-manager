import type { PDFPageProxy } from 'pdfjs-dist';
import type { TextPiece } from './page-text';

type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;
type TextItem = Extract<TextContent['items'][number], { str: string }>;

/** In the order of the elements in the text layer. */
export function listTextItems({ items }: TextContent): TextItem[] {
	return items.filter((item): item is TextItem => 'str' in item);
}

export function toPieces(items: TextItem[]): TextPiece[] {
	return items.map(({ str, hasEOL }) => ({ text: str, endsLine: hasEOL }));
}
