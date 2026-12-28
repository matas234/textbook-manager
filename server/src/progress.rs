use serde::Serialize;

use crate::section::Mark;

/// Shares of a book's pages, from 0 to 1.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Progress {
    pub done: f64,
    pub skipped: f64,
}

/// What counts of a section when measuring progress.
#[derive(Debug, Clone, Copy)]
pub struct SectionStart {
    pub depth: u32,
    /// In pages from the start of the book.
    pub offset: f64,
    pub mark: Option<Mark>,
}

/// Measures the innermost sections by their length in pages. Text between a chapter's
/// heading and its first section belongs to that section. None without sections.
pub fn measure(sections: &[SectionStart], page_count: u32) -> Option<Progress> {
    let (mut done, mut skipped, mut total) = (0.0, 0.0, 0.0);
    let mut marks_by_depth: Vec<Option<Mark>> = Vec::new();
    let mut pending_start = None;
    let next_sections = sections.iter().skip(1).map(Some).chain([None]);
    for (section, next) in sections.iter().zip(next_sections) {
        marks_by_depth.truncate(section.depth.try_into().unwrap_or(usize::MAX));
        let mark = section
            .mark
            .or_else(|| marks_by_depth.last().copied().flatten());
        marks_by_depth.push(mark);

        let start = *pending_start.get_or_insert(section.offset);
        if next.is_some_and(|next| next.depth > section.depth) {
            continue;
        }
        pending_start = None;
        let end = next.map_or(f64::from(page_count), |next| next.offset);
        let length = (end - start).max(0.0);
        total += length;
        match mark {
            Some(Mark::Done) => done += length,
            Some(Mark::Skipped) => skipped += length,
            None => {}
        }
    }
    (total > 0.0).then(|| Progress {
        done: done / total,
        skipped: skipped / total,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn section(depth: u32, offset: f64, mark: Option<Mark>) -> SectionStart {
        SectionStart {
            depth,
            offset,
            mark,
        }
    }

    #[test]
    fn sections_count_by_page_length() {
        let sections = [
            section(0, 0.0, Some(Mark::Done)),
            section(0, 6.0, Some(Mark::Skipped)),
            section(0, 9.0, None),
        ];
        let expected = Progress {
            done: 0.6,
            skipped: 0.3,
        };
        assert_eq!(measure(&sections, 10), Some(expected));
    }

    #[test]
    fn chapter_mark_applies_to_unmarked_sections_at_any_depth() {
        let sections = [
            section(0, 0.0, Some(Mark::Done)),
            section(1, 0.0, Some(Mark::Skipped)),
            section(1, 2.0, None),
            section(2, 2.0, None),
            section(0, 8.0, None),
        ];
        let expected = Progress {
            done: 0.6,
            skipped: 0.2,
        };
        assert_eq!(measure(&sections, 10), Some(expected));
    }

    #[test]
    fn marking_every_innermost_section_completes_the_book() {
        let sections = [
            section(0, 0.0, None),
            section(1, 1.5, Some(Mark::Done)),
            section(1, 3.0, Some(Mark::Done)),
        ];
        let expected = Progress {
            done: 1.0,
            skipped: 0.0,
        };
        assert_eq!(measure(&sections, 4), Some(expected));
    }

    #[test]
    fn book_without_sections_has_no_progress() {
        assert_eq!(measure(&[], 10), None);
    }
}
