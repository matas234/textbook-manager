/// A note with only spaces in it counts as deleted.
pub fn none_if_blank(note: String) -> Option<String> {
    (!note.trim().is_empty()).then_some(note)
}
