const PAGE_COUNT = 12;
const WIDTH = 500;
const HEIGHT = 700;

/**
 * Builds a 12-page book. Page N says "Page N of <title>", then two more lines and a
 * red picture. Page 1 links to the
 * middle of page 5 and to example.com. The outline is Start > Details, then End.
 */
export function buildTestPdf(title: string): string {
	const objects: string[] = [];
	const add = (body: string): number => objects.push(body);
	const pageId = (page: number) => 7 + (page - 1) * 2;

	add('<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>');
	const kids = Array.from({ length: PAGE_COUNT }, (_, i) => `${pageId(i + 1)} 0 R`);
	add(`<< /Type /Pages /Count ${PAGE_COUNT} /Kids [${kids.join(' ')}] >>`);
	add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
	const chapters = 7 + PAGE_COUNT * 2;
	add(`<< /First ${chapters} 0 R /Last ${chapters + 2} 0 R /Count 2 >>`);
	add(link('72 450 300 480', `/Dest [${pageId(5)} 0 R /XYZ 0 350 null]`));
	add(link('72 400 300 430', '/A << /S /URI /URI (https://example.com/) >>'));
	for (let page = 1; page <= PAGE_COUNT; page++) {
		const annotations = page === 1 ? '/Annots [5 0 R 6 0 R]' : '';
		add(
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}]
			/Resources << /Font << /F1 3 0 R >> >> ${annotations}
			/Contents ${pageId(page) + 1} 0 R >>`
		);
		const text = `BT /F1 20 Tf 72 600 Td (Page ${page} of ${title}) Tj
			0 -26 Td (Short line) Tj 0 -26 Td (The last line is longer) Tj ET
			q 80 0 0 80 380 560 cm
			BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID ff0000> EI Q`;
		add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
	}
	const parent = '/Parent 4 0 R';
	const details = chapters + 1;
	add(
		`<< /Title (Start) ${parent} /Dest [${pageId(1)} 0 R /Fit] /Count -1
		/Next ${chapters + 2} 0 R /First ${details} 0 R /Last ${details} 0 R >>`
	);
	add(`<< /Title (Details) /Parent ${chapters} 0 R /Dest [${pageId(3)} 0 R /Fit] >>`);
	add(
		`<< /Title (End) ${parent} /Prev ${chapters} 0 R
		/Dest [${pageId(10)} 0 R /FitH 700] >>`
	);
	return joinObjects(objects);
}

function link(rect: string, target: string): string {
	return `<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] ${target} >>`;
}

function joinObjects(objects: string[]): string {
	let pdf = '%PDF-1.7\n';
	const offsets = objects.map((body, index) => {
		const offset = pdf.length;
		pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
		return offset;
	});
	const entries = offsets.map(
		(offset) => `${String(offset).padStart(10, '0')} 00000 n \n`
	);
	const size = objects.length + 1;
	return `${pdf}xref\n0 ${size}\n0000000000 65535 f \n${entries.join('')}trailer
<< /Size ${size} /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}
