use axum::{
    Json,
    extract::{Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use super::{AppState, InternalError};
use crate::{
    exercise::{self, ExerciseId},
    library::BookId,
    section::{
        self, Mark, Outline, SaveOutlineOutcome, SectionId, SectionList, UpdateOutcome,
    },
};

pub async fn list(
    State(state): State<AppState>,
    Path(book_id): Path<BookId>,
) -> Result<Json<SectionList>, InternalError> {
    let list = state
        .database
        .run(move |connection| section::list(connection, &book_id))
        .await?;
    Ok(Json(list))
}

pub async fn save_first_outline(
    State(state): State<AppState>,
    Path(book_id): Path<BookId>,
    Json(outline): Json<Outline>,
) -> Result<Response, InternalError> {
    let (outcome, list) = state
        .database
        .run(move |connection| {
            let outcome = section::save_first_outline(connection, &book_id, &outline)?;
            Ok((outcome, section::list(connection, &book_id)?))
        })
        .await?;
    Ok(outline_response(&outcome, list))
}

pub async fn replace_outline(
    State(state): State<AppState>,
    Path(book_id): Path<BookId>,
    Json(outline): Json<Outline>,
) -> Result<Response, InternalError> {
    let (outcome, list) = state
        .database
        .run(move |connection| {
            let outcome = section::replace_outline(connection, &book_id, &outline)?;
            Ok((outcome, section::list(connection, &book_id)?))
        })
        .await?;
    Ok(outline_response(&outcome, list))
}

fn outline_response(outcome: &SaveOutlineOutcome, list: SectionList) -> Response {
    match outcome {
        SaveOutlineOutcome::Saved => Json(list).into_response(),
        SaveOutlineOutcome::InvalidOutline => StatusCode::BAD_REQUEST.into_response(),
        SaveOutlineOutcome::UnknownBook => StatusCode::NOT_FOUND.into_response(),
        SaveOutlineOutcome::UnknownSection
        | SaveOutlineOutcome::WouldDeleteNotes { .. } => {
            StatusCode::CONFLICT.into_response()
        }
    }
}

#[derive(Deserialize)]
pub struct MarkRequest {
    mark: Option<Mark>,
}

pub async fn set_mark(
    State(state): State<AppState>,
    Path((book_id, section_id)): Path<(BookId, SectionId)>,
    Json(request): Json<MarkRequest>,
) -> Result<Response, InternalError> {
    let (outcome, list) = state
        .database
        .run(move |connection| {
            let outcome =
                section::set_mark(connection, &book_id, section_id, request.mark)?;
            Ok((outcome, section::list(connection, &book_id)?))
        })
        .await?;
    Ok(update_response(&outcome, list))
}

pub async fn set_exercise_mark(
    State(state): State<AppState>,
    Path((book_id, exercise_id)): Path<(BookId, ExerciseId)>,
    Json(request): Json<MarkRequest>,
) -> Result<Response, InternalError> {
    let (outcome, list) = state
        .database
        .run(move |connection| {
            let outcome =
                exercise::set_mark(connection, &book_id, exercise_id, request.mark)?;
            Ok((outcome, section::list(connection, &book_id)?))
        })
        .await?;
    Ok(update_response(&outcome, list))
}

#[derive(Deserialize)]
pub struct NoteRequest {
    pub note: String,
}

pub async fn set_note(
    State(state): State<AppState>,
    Path((book_id, section_id)): Path<(BookId, SectionId)>,
    Json(request): Json<NoteRequest>,
) -> Result<Response, InternalError> {
    let (outcome, list) = state
        .database
        .run(move |connection| {
            let outcome =
                section::set_note(connection, &book_id, section_id, request.note)?;
            Ok((outcome, section::list(connection, &book_id)?))
        })
        .await?;
    Ok(update_response(&outcome, list))
}

fn update_response(outcome: &UpdateOutcome, list: SectionList) -> Response {
    match outcome {
        UpdateOutcome::Updated => Json(list).into_response(),
        UpdateOutcome::Unknown => StatusCode::NOT_FOUND.into_response(),
    }
}
