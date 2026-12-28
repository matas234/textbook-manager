mod highlights;
mod sections;

use std::{
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};

use anyhow::Context;
use axum::{
    Json, Router,
    extract::{self, Request, State},
    http::{HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, post, put},
};
use axum_extra::extract::{
    CookieJar,
    cookie::{Cookie, SameSite},
};
use serde::Deserialize;
use tokio::{sync::Mutex, time};
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::{
    database::Database,
    library::{self, Book, BookId},
    passcode::{self, PasscodeCheck},
    position::{self, Position, SaveOutcome},
    session, web,
};

const SESSION_COOKIE: &str = "session";
const WRONG_PASSCODE_DELAY: Duration = Duration::from_secs(1);

#[derive(Clone)]
pub struct AppState {
    database: Database,
    library_folder: Arc<Path>,
    /// Held during a sign-in, so passcodes can only be guessed one at a time.
    sign_in_turn: Arc<Mutex<()>>,
}

impl AppState {
    pub fn new(database: Database, library_folder: PathBuf) -> Self {
        Self {
            database,
            library_folder: library_folder.into(),
            sign_in_turn: Arc::default(),
        }
    }
}

/// An unexpected failure. Logged here, sent to the browser without details.
struct InternalError(anyhow::Error);

impl<E: Into<anyhow::Error>> From<E> for InternalError {
    fn from(error: E) -> Self {
        Self(error.into())
    }
}

impl IntoResponse for InternalError {
    fn into_response(self) -> Response {
        tracing::error!("request failed: {:#}", self.0);
        StatusCode::INTERNAL_SERVER_ERROR.into_response()
    }
}

pub fn router(state: AppState) -> Router {
    let signed_in_routes = Router::new()
        .route("/api/books", get(list_books))
        .route("/api/books/{id}/file", get(book_file))
        .route("/api/books/{id}/position", put(save_position))
        .route(
            "/api/books/{id}/sections",
            get(sections::list)
                .post(sections::save_first_outline)
                .put(sections::replace_outline),
        )
        .route(
            "/api/books/{id}/sections/{section_id}/mark",
            put(sections::set_mark),
        )
        .route(
            "/api/books/{id}/sections/{section_id}/note",
            put(sections::set_note),
        )
        .route(
            "/api/books/{id}/exercises/{exercise_id}/mark",
            put(sections::set_exercise_mark),
        )
        .route(
            "/api/books/{id}/highlights",
            get(highlights::list).post(highlights::create),
        )
        .route("/api/highlights/{id}", delete(highlights::delete))
        .route("/api/highlights/{id}/color", put(highlights::set_color))
        .route("/api/highlights/{id}/note", put(highlights::set_note))
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            require_session,
        ));
    Router::new()
        .route("/api/session", post(sign_in))
        .merge(signed_in_routes)
        .fallback(get(web::serve))
        .with_state(state)
}

async fn require_session(
    State(state): State<AppState>,
    cookies: CookieJar,
    request: Request,
    next: Next,
) -> Result<Response, InternalError> {
    let Some(cookie) = cookies.get(SESSION_COOKIE) else {
        return Ok(StatusCode::UNAUTHORIZED.into_response());
    };
    let token = cookie.value().to_owned();
    let signed_in = state
        .database
        .run(move |connection| session::exists(connection, &token))
        .await?;
    if !signed_in {
        return Ok(StatusCode::UNAUTHORIZED.into_response());
    }
    Ok(next.run(request).await)
}

#[derive(Deserialize)]
struct SignInRequest {
    passcode: String,
}

async fn sign_in(
    State(state): State<AppState>,
    cookies: CookieJar,
    Json(request): Json<SignInRequest>,
) -> Result<Response, InternalError> {
    // A task of its own, so hanging up does not skip the wrong passcode delay.
    let token = tokio::spawn(create_session(state, request.passcode))
        .await
        .context("sign-in panicked")??;
    let Some(token) = token else {
        return Ok(StatusCode::UNAUTHORIZED.into_response());
    };
    let cookie = Cookie::build((SESSION_COOKIE, token))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Strict)
        .permanent();
    Ok((StatusCode::NO_CONTENT, cookies.add(cookie)).into_response())
}

async fn create_session(
    state: AppState,
    passcode: String,
) -> anyhow::Result<Option<String>> {
    let _turn = state.sign_in_turn.lock().await;
    let token = state
        .database
        .run(
            move |connection| match passcode::check(connection, &passcode)? {
                PasscodeCheck::Correct => session::create(connection).map(Some),
                PasscodeCheck::Wrong => Ok(None),
            },
        )
        .await?;
    if token.is_none() {
        time::sleep(WRONG_PASSCODE_DELAY).await;
    }
    Ok(token)
}

/// Scans first, so a book copied into the folder shows up on the next page load.
async fn list_books(
    State(state): State<AppState>,
) -> Result<Json<Vec<Book>>, InternalError> {
    let books = state
        .database
        .run(move |connection| {
            library::scan(connection, &state.library_folder)?;
            library::list_books(connection)
        })
        .await?;
    Ok(Json(books))
}

async fn book_file(
    State(state): State<AppState>,
    extract::Path(book_id): extract::Path<BookId>,
    request: Request,
) -> Result<Response, InternalError> {
    let path = state
        .database
        .run(move |connection| {
            library::find_book_file(connection, &state.library_folder, &book_id)
        })
        .await?;
    let Some(path) = path else {
        return Ok(StatusCode::NOT_FOUND.into_response());
    };
    let mut response = ServeFile::new(path).oneshot(request).await?.into_response();
    if response.status().is_success() {
        // The URL contains the content hash, so its content never changes.
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, max-age=31536000, immutable"),
        );
    }
    Ok(response)
}

async fn save_position(
    State(state): State<AppState>,
    extract::Path(book_id): extract::Path<BookId>,
    Json(position): Json<Position>,
) -> Result<StatusCode, InternalError> {
    let outcome = state
        .database
        .run(move |connection| position::save(connection, &book_id, position))
        .await?;
    Ok(match outcome {
        SaveOutcome::Saved => StatusCode::NO_CONTENT,
        SaveOutcome::InvalidPosition => StatusCode::BAD_REQUEST,
        SaveOutcome::UnknownBook => StatusCode::NOT_FOUND,
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use axum::{body::Body, http::request};
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tempfile::TempDir;

    use super::*;

    struct TestServer {
        router: Router,
        _library_folder: TempDir,
    }

    impl TestServer {
        async fn start() -> Self {
            let library_folder = tempfile::tempdir().unwrap();
            fs::write(library_folder.path().join("Calculus.pdf"), "0123456789")
                .unwrap();
            let database = Database::open_in_memory().unwrap();
            database
                .run(|connection| passcode::set(connection, "open sesame"))
                .await
                .unwrap();
            let state = AppState::new(database, library_folder.path().to_path_buf());
            Self {
                router: router(state),
                _library_folder: library_folder,
            }
        }

        async fn send(&self, request: request::Builder, body: Body) -> Response {
            self.router
                .clone()
                .oneshot(request.body(body).unwrap())
                .await
                .unwrap()
        }

        async fn sign_in(&self, passcode: &str) -> Response {
            let request = Request::post("/api/session")
                .header(header::CONTENT_TYPE, "application/json");
            let body = json!({ "passcode": passcode }).to_string();
            self.send(request, Body::from(body)).await
        }

        async fn session_cookie(&self) -> String {
            let response = self.sign_in("open sesame").await;
            assert_eq!(response.status(), StatusCode::NO_CONTENT);
            let cookie = response.headers()[header::SET_COOKIE].to_str().unwrap();
            cookie.split(';').next().unwrap().to_owned()
        }
    }

    async fn first_book(server: &TestServer, cookie: &str) -> Value {
        let request = Request::get("/api/books").header(header::COOKIE, cookie);
        let response = server.send(request, Body::empty()).await;
        let books: Value = serde_json::from_str(&body_text(response).await).unwrap();
        books[0].clone()
    }

    async fn send_json(
        server: &TestServer,
        cookie: &str,
        request: request::Builder,
        body: Value,
    ) -> (StatusCode, Value) {
        let request = request
            .header(header::COOKIE, cookie)
            .header(header::CONTENT_TYPE, "application/json");
        let response = server.send(request, Body::from(body.to_string())).await;
        let status = response.status();
        let body = serde_json::from_str(&body_text(response).await);
        (status, body.unwrap_or(Value::Null))
    }

    #[tokio::test]
    async fn marking_a_section_moves_the_progress() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;
        let book = first_book(&server, &cookie).await;
        let sections_url =
            format!("/api/books/{}/sections", book["id"].as_str().unwrap());

        let outline = json!({
            "pageCount": 4,
            "sections": [
                { "id": null, "title": "One", "depth": 0, "page": 1, "pageFraction": 0.0 },
                { "id": null, "title": "Two", "depth": 0, "page": 4, "pageFraction": 0.0 }
            ]
        });
        let request = Request::post(&sections_url);
        let (status, list) = send_json(&server, &cookie, request, outline).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(list["progress"], json!({ "done": 0.0, "skipped": 0.0 }));

        let mark_url = format!("{sections_url}/{}/mark", list["sections"][0]["id"]);
        let mark = json!({ "mark": "done" });
        let (_, list) = send_json(&server, &cookie, Request::put(mark_url), mark).await;
        assert_eq!(list["sections"][0]["mark"], "done");
        let progress = json!({ "done": 0.75, "skipped": 0.0 });
        assert_eq!(list["progress"], progress);
        assert_eq!(first_book(&server, &cookie).await["progress"], progress);
    }

    #[tokio::test]
    async fn unknown_exercises_are_not_found() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;
        let book = first_book(&server, &cookie).await;
        let book_id = book["id"].as_str().unwrap();
        let request = Request::put(format!("/api/books/{book_id}/exercises/1/mark"));
        let mark = json!({ "mark": "done" });
        let (status, _) = send_json(&server, &cookie, request, mark).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn highlights_are_created_annotated_and_deleted() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;
        let book = first_book(&server, &cookie).await;
        let highlights_url =
            format!("/api/books/{}/highlights", book["id"].as_str().unwrap());

        let page_box =
            json!({ "page": 1, "left": 0.1, "top": 0.2, "width": 0.3, "height": 0.4 });
        let new_highlight =
            json!({ "color": "green", "shape": { "kind": "area", "box": page_box } });
        let request = Request::post(&highlights_url);
        let (status, highlight) =
            send_json(&server, &cookie, request, new_highlight).await;
        assert_eq!(status, StatusCode::CREATED);

        let highlight_url = format!("/api/highlights/{}", highlight["id"]);
        let request = Request::put(format!("{highlight_url}/note"));
        let note = json!({ "note": "$x$" });
        let (status, _) = send_json(&server, &cookie, request, note).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        let request = Request::get(&highlights_url);
        let (_, list) = send_json(&server, &cookie, request, Value::Null).await;
        assert_eq!(list[0]["note"], "$x$");
        assert_eq!(list[0]["shape"]["box"], page_box);

        let request = Request::delete(&highlight_url);
        let (status, _) = send_json(&server, &cookie, request, Value::Null).await;
        assert_eq!(status, StatusCode::NO_CONTENT);
    }

    async fn save_position(
        server: &TestServer,
        cookie: &str,
        book_id: &str,
        position: Value,
    ) -> StatusCode {
        let request = Request::put(format!("/api/books/{book_id}/position"))
            .header(header::COOKIE, cookie)
            .header(header::CONTENT_TYPE, "application/json");
        let body = Body::from(position.to_string());
        server.send(request, body).await.status()
    }

    #[tokio::test]
    async fn latest_position_wins() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;
        let book = first_book(&server, &cookie).await;
        let book_id = book["id"].as_str().unwrap();

        for position in [
            json!({ "page": 7, "pageFraction": 0.5 }),
            json!({ "page": 3, "pageFraction": 0.25 }),
        ] {
            let status = save_position(&server, &cookie, book_id, position).await;
            assert_eq!(status, StatusCode::NO_CONTENT);
        }

        let book = first_book(&server, &cookie).await;
        assert_eq!(book["position"], json!({ "page": 3, "pageFraction": 0.25 }));
    }

    #[tokio::test]
    async fn impossible_positions_are_rejected() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;
        let book = first_book(&server, &cookie).await;
        let book_id = book["id"].as_str().unwrap();

        let below_the_page = json!({ "page": 1, "pageFraction": 1.5 });
        let status = save_position(&server, &cookie, book_id, below_the_page).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);

        let page_zero = json!({ "page": 0, "pageFraction": 0.0 });
        let status = save_position(&server, &cookie, book_id, page_zero).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

        let position = json!({ "page": 1, "pageFraction": 0.0 });
        let status = save_position(&server, &cookie, "abc", position).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }

    async fn body_text(response: Response) -> String {
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        String::from_utf8(bytes.to_vec()).unwrap()
    }

    #[tokio::test]
    async fn books_need_a_valid_session() {
        let server = TestServer::start().await;
        for path in [
            "/api/books",
            "/api/books/abc/file",
            "/api/books/abc/sections",
            "/api/books/abc/highlights",
        ] {
            let without_cookie = server.send(Request::get(path), Body::empty()).await;
            assert_eq!(without_cookie.status(), StatusCode::UNAUTHORIZED, "{path}");

            let request = Request::get(path).header(header::COOKIE, "session=forged");
            let with_forged_cookie = server.send(request, Body::empty()).await;
            assert_eq!(
                with_forged_cookie.status(),
                StatusCode::UNAUTHORIZED,
                "{path}"
            );
        }
    }

    #[tokio::test]
    async fn wrong_passcode_gets_no_cookie() {
        let server = TestServer::start().await;
        let response = server.sign_in("open says me").await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
        assert!(!response.headers().contains_key(header::SET_COOKIE));
    }

    #[tokio::test]
    async fn signed_in_device_lists_and_downloads_books() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;

        let request = Request::get("/api/books").header(header::COOKIE, &cookie);
        let response = server.send(request, Body::empty()).await;
        let books: Value = serde_json::from_str(&body_text(response).await).unwrap();
        let book_id = books[0]["id"].as_str().unwrap();
        assert_eq!(
            books,
            json!([{
                "id": book_id,
                "title": "Calculus",
                "size": 10,
                "position": null,
                "progress": null,
                "exerciseCounts": null
            }])
        );

        let request = Request::get(format!("/api/books/{book_id}/file"))
            .header(header::COOKIE, &cookie);
        let response = server.send(request, Body::empty()).await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CONTENT_TYPE], "application/pdf");
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, max-age=31536000, immutable"
        );
        assert_eq!(body_text(response).await, "0123456789");

        let request = Request::get(format!("/api/books/{book_id}/file"))
            .header(header::COOKIE, &cookie)
            .header(header::RANGE, "bytes=2-4");
        let response = server.send(request, Body::empty()).await;
        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(body_text(response).await, "234");
    }

    #[tokio::test]
    async fn unknown_book_is_not_found() {
        let server = TestServer::start().await;
        let cookie = server.session_cookie().await;
        let request =
            Request::get("/api/books/abc/file").header(header::COOKIE, cookie);
        let response = server.send(request, Body::empty()).await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn unknown_api_addresses_are_not_pages() {
        let server = TestServer::start().await;
        let request = Request::get("/api/unknown");
        let response = server.send(request, Body::empty()).await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }
}
