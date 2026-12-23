use serde::Serialize;
use sqlx::SqlitePool;
use tauri::State;

use crate::{accounts::ActiveProfile, review::Review};

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorStats {
    pub moves: usize,
    pub scored: usize,
    pub accuracy_sum: f64,
    pub loss_sum: i64,
    pub mistakes: usize,
    pub blunders: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStats {
    pub id: i64,
    pub white: String,
    pub black: String,
    pub date: Option<String>,
    pub opening: Option<String>,
    pub white_stats: ColorStats,
    pub black_stats: ColorStats,
}

fn estimated_accuracy(loss: i32) -> f64 {
    100.0 * (-f64::from(loss.max(0)) / 100.0).exp()
}

fn is_white_move(ply: usize, white_first: bool) -> bool {
    (ply % 2 == 1) == white_first
}

#[tauri::command]
pub async fn statistics(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
) -> Result<Vec<GameStats>, String> {
    let rows: Vec<(i64, String, String, Option<String>, Option<String>, String, String)> =
        sqlx::query_as("SELECT g.id, g.white, g.black, g.game_date, g.opening, g.starting_fen, r.review_json FROM games g JOIN game_reviews r ON r.game_id = g.id WHERE g.owner_key = ? ORDER BY g.game_date DESC, g.id DESC")
            .bind(active.key()?).fetch_all(pool.inner()).await.map_err(|e| e.to_string())?;
    rows.into_iter()
        .map(|(id, white, black, date, opening, fen, json)| {
            let review: Review = serde_json::from_str(&json)
                .map_err(|e| format!("Revisione {id} non valida: {e}"))?;
            let white_first = fen.split_whitespace().nth(1) == Some("w");
            let mut white_stats = ColorStats::default();
            let mut black_stats = ColorStats::default();
            for point in review.points.iter().filter(|p| p.ply > 0) {
                let white_move = is_white_move(point.ply, white_first);
                let stats = if white_move {
                    &mut white_stats
                } else {
                    &mut black_stats
                };
                stats.moves += 1;
                if let Some(loss) = point.loss {
                    stats.scored += 1;
                    stats.loss_sum += i64::from(loss);
                    // A local, documented approximation based on centipawn loss.
                    stats.accuracy_sum += estimated_accuracy(loss);
                }
                match point.classification.as_deref() {
                    Some("mistake") => stats.mistakes += 1,
                    Some("blunder") => stats.blunders += 1,
                    _ => {}
                }
            }
            Ok(GameStats {
                id,
                white,
                black,
                date,
                opening,
                white_stats,
                black_stats,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{estimated_accuracy, is_white_move};

    #[test]
    fn accuracy_decreases_with_loss() {
        assert_eq!(estimated_accuracy(0), 100.0);
        assert!(estimated_accuracy(100) < estimated_accuracy(50));
    }

    #[test]
    fn respects_black_to_move_starting_positions() {
        assert!(is_white_move(1, true));
        assert!(!is_white_move(1, false));
        assert!(is_white_move(2, false));
    }
}
