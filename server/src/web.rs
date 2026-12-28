use axum::{
    body::Body,
    http::{HeaderMap, StatusCode, Uri, header},
    response::{IntoResponse, Response},
};
use rust_embed::{EmbeddedFile, RustEmbed};

/// The built app. Debug builds read it from disk on each request.
#[derive(RustEmbed)]
#[folder = "../web/build"]
#[cfg_attr(debug_assertions, allow_missing = true)]
struct WebFiles;

/// The browser code reads the address itself, so this file serves every page.
const PAGE_FILE: &str = "200.html";
const FOLDERS_WITHOUT_PAGES: [&str; 3] = ["api/", "_app/", "pdfjs/"];
/// SvelteKit puts a content hash in the names of these files.
const HASHED_FILES_FOLDER: &str = "_app/immutable/";

pub async fn serve(uri: Uri, request_headers: HeaderMap) -> Response {
    let path = uri.path().trim_start_matches('/');
    if let Some(file) = WebFiles::get(path) {
        return respond(file, cache_control(path), &request_headers);
    }
    if FOLDERS_WITHOUT_PAGES
        .iter()
        .any(|folder| path.starts_with(folder))
    {
        return StatusCode::NOT_FOUND.into_response();
    }
    match WebFiles::get(PAGE_FILE) {
        Some(page) => respond(page, cache_control(PAGE_FILE), &request_headers),
        None => (StatusCode::NOT_FOUND, "Run `npm run build` in web/ first.")
            .into_response(),
    }
}

fn cache_control(path: &str) -> &'static str {
    if path.starts_with(HASHED_FILES_FOLDER) {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    }
}

fn respond(
    file: EmbeddedFile,
    cache_control: &'static str,
    request_headers: &HeaderMap,
) -> Response {
    let etag = etag(&file);
    let cache_headers = [
        (header::CACHE_CONTROL, cache_control.to_owned()),
        (header::ETAG, etag.clone()),
    ];
    let cached_etag = request_headers.get(header::IF_NONE_MATCH);
    if cached_etag.is_some_and(|cached| cached.as_bytes() == etag.as_bytes()) {
        return (StatusCode::NOT_MODIFIED, cache_headers).into_response();
    }
    let content_type = [(header::CONTENT_TYPE, file.metadata.mimetype().to_owned())];
    (cache_headers, content_type, Body::from(file.data)).into_response()
}

fn etag(file: &EmbeddedFile) -> String {
    let hash = blake3::Hash::from_bytes(file.metadata.sha256_hash());
    format!("\"{}\"", hash.to_hex())
}
