use serde::Serialize;
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::{accounts::ActiveProfile, review};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingMove {
    pub uci: String,
    pub san: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrainingPuzzle {
    pub id: String,
    pub game_id: i64,
    pub white: String,
    pub black: String,
    pub ply: usize,
    pub fen: String,
    pub played_san: String,
    pub classification: String,
    pub solution: Vec<TrainingMove>,
}

#[derive(FromRow)]
struct ReviewedGame {
    id: i64,
    white: String,
    black: String,
    starting_fen: String,
    review_json: String,
}

fn is_training_classification(classification: Option<&str>) -> bool {
    matches!(classification, Some("miss" | "mistake" | "blunder"))
}

#[tauri::command]
pub async fn training_puzzles(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
) -> Result<Vec<TrainingPuzzle>, String> {
    let owner_key = active.key()?;
    let games = sqlx::query_as::<_, ReviewedGame>(
        "SELECT g.id, g.white, g.black, g.starting_fen, r.review_json FROM games g JOIN game_reviews r ON r.game_id = g.id WHERE g.owner_key = ? ORDER BY g.game_date DESC, g.imported_at DESC, g.id DESC",
    )
    .bind(owner_key)
    .fetch_all(pool.inner())
    .await
    .map_err(|error| error.to_string())?;

    let mut puzzles = Vec::new();
    for game in games {
        let review: review::Review = serde_json::from_str(&game.review_json)
            .map_err(|error| format!("Revisione {} non valida: {error}", game.id))?;
        for point in review.points.into_iter().filter(|point| {
            point.ply > 0
                && point.ply <= 600
                && is_training_classification(point.classification.as_deref())
                && !point.best_line.is_empty()
        }) {
            let fen = if point.ply == 1 {
                game.starting_fen.clone()
            } else {
                let before_ply = point.ply as i64 - 1;
                let Some(fen) = sqlx::query_scalar::<_, String>(
                    "SELECT fen_after FROM game_moves WHERE game_id = ? AND ply = ?",
                )
                .bind(game.id)
                .bind(before_ply)
                .fetch_optional(pool.inner())
                .await
                .map_err(|error| error.to_string())?
                else {
                    continue;
                };
                fen
            };

            let mut position_fen = fen.clone();
            let mut solution = Vec::new();
            for san in point.best_line.iter().take(6) {
                let Some(uci) = review::san_to_uci(&position_fen, san) else {
                    break;
                };
                let played =
                    crate::chess::position::play_uci_move(position_fen.clone(), uci.clone())?;
                position_fen = played.position.fen;
                solution.push(TrainingMove {
                    uci,
                    san: played.san,
                });
            }
            if solution.is_empty() {
                continue;
            }
            puzzles.push(TrainingPuzzle {
                id: format!("{}-{}", game.id, point.ply),
                game_id: game.id,
                white: game.white.clone(),
                black: game.black.clone(),
                ply: point.ply,
                fen,
                played_san: point.san.unwrap_or_default(),
                classification: point.classification.unwrap_or_default(),
                solution,
            });
            if puzzles.len() == 100 {
                return Ok(puzzles);
            }
        }
    }
    Ok(puzzles)
}

#[cfg(test)]
mod tests {
    use super::is_training_classification;

    #[test]
    fn only_training_relevant_review_labels_generate_puzzles() {
        assert!(is_training_classification(Some("miss")));
        assert!(is_training_classification(Some("mistake")));
        assert!(is_training_classification(Some("blunder")));
        assert!(!is_training_classification(Some("inaccuracy")));
        assert!(!is_training_classification(None));
    }
}
