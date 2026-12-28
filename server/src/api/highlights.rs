use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use super::{AppState, InternalError, sections::NoteRequest};
use crate::{
    highlight::{
        self, ChangeOutcome, Color, CreateOutcome, Highlight, HighlightId, Shape,
    },
    library::BookId,
};

pub async fn list(
    State(state): State<AppState>,
    Path(book_id): Path<BookId>,
) -> Result<Json<Vec<Highlight>>, InternalError> {
    let highlights = state
        .database
        .run(move |connection| highlight::list(connection, &book_id))
        .await?;
    Ok(Json(highlights))
}

#[derive(Deserialize)]
pub struct CreateRequest {
    color: Color,
    shape: Shape,
}

pub async fn create(
    State(state): State<AppState>,
    Path(book_id): Path<BookId>,
    Json(request): Json<CreateRequest>,
) -> Result<Response, InternalError> {
    let outcome = state
        .database
        .run(move |connection| {
            highlight::create(connection, &book_id, request.color, request.shape)
        })
        .await?;
    Ok(match outcome {
        CreateOutcome::Created(highlight) => {
            (StatusCode::CREATED, Json(highlight)).into_response()
        }
        CreateOutcome::InvalidShape => StatusCode::BAD_REQUEST.into_response(),
        CreateOutcome::UnknownBook => StatusCode::NOT_FOUND.into_response(),
    })
}

#[derive(Deserialize)]
pub struct ColorRequest {
    color: Color,
}

pub async fn set_color(
    State(state): State<AppState>,
    Path(id): Path<HighlightId>,
    Json(request): Json<ColorRequest>,
) -> Result<StatusCode, InternalError> {
    let outcome = state
        .database
        .run(move |connection| highlight::set_color(connection, id, request.color))
        .await?;
    Ok(change_status(&outcome))
}

pub async fn set_note(
    State(state): State<AppState>,
    Path(id): Path<HighlightId>,
    Json(request): Json<NoteRequest>,
) -> Result<StatusCode, InternalError> {
    let outcome = state
        .database
        .run(move |connection| highlight::set_note(connection, id, request.note))
        .await?;
    Ok(change_status(&outcome))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<HighlightId>,
) -> Result<StatusCode, InternalError> {
    let outcome = state
        .database
        .run(move |connection| highlight::delete(connection, id))
        .await?;
    Ok(change_status(&outcome))
}

fn change_status(outcome: &ChangeOutcome) -> StatusCode {
    match outcome {
        ChangeOutcome::Changed => StatusCode::NO_CONTENT,
        ChangeOutcome::UnknownHighlight => StatusCode::NOT_FOUND,
    }
}
