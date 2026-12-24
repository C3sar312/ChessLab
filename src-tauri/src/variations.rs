use serde::{Deserialize, Serialize};
use shakmaty::{EnPassantMode, Position, fen::Fen, san::San, uci::UciMove};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::{accounts::ActiveProfile, chess::position::parse_position};

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VariationMove {
    pub ply: i64,
    pub uci: String,
    pub san: String,
    pub fen_after: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameVariation {
    pub id: i64,
    pub start_ply: i64,
    pub moves: Vec<VariationMove>,
    pub annotation: String,
}

#[derive(FromRow)]
struct VariationRow {
    id: i64,
    start_ply: i64,
    moves_json: String,
    annotation: String,
}

fn validate_moves(
    starting_fen: &str,
    start_ply: i64,
    moves: Vec<String>,
) -> Result<Vec<VariationMove>, String> {
    let mut position = parse_position(starting_fen)?;
    let mut validated_moves = Vec::with_capacity(moves.len());
    for (index, uci) in moves.into_iter().enumerate() {
        let uci_move = uci
            .parse::<UciMove>()
            .map_err(|error| format!("Mossa UCI non valida: {error}"))?;
        let chess_move = uci_move
            .to_move(&position)
            .map_err(|error| format!("Mossa non legale: {error}"))?;
        let san = San::from_move(&position, chess_move).to_string();
        position.play_unchecked(chess_move);
        validated_moves.push(VariationMove {
            ply: start_ply + index as i64 + 1,
            uci,
            san,
            fen_after: Fen::from_position(&position, EnPassantMode::Legal).to_string(),
        });
    }
    Ok(validated_moves)
}

#[tauri::command]
pub async fn list_variations(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    game_id: i64,
) -> Result<Vec<GameVariation>, String> {
    let owner_key = active.key()?;
    let rows = sqlx::query_as::<_, VariationRow>(
        "SELECT v.id, v.start_ply, v.moves_json, v.annotation FROM game_variations v JOIN games g ON g.id = v.game_id WHERE v.game_id = ? AND v.owner_key = ? AND g.owner_key = ? ORDER BY v.start_ply, v.id",
    )
    .bind(game_id)
    .bind(&owner_key)
    .bind(&owner_key)
    .fetch_all(pool.inner())
    .await
    .map_err(|error| error.to_string())?;
    rows.into_iter()
        .map(|row| {
            Ok(GameVariation {
                id: row.id,
                start_ply: row.start_ply,
                moves: serde_json::from_str(&row.moves_json).map_err(|error| error.to_string())?,
                annotation: row.annotation,
            })
        })
        .collect()
}

#[tauri::command]
pub async fn save_variation(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    game_id: i64,
    start_ply: i64,
    moves: Vec<String>,
    annotation: String,
) -> Result<GameVariation, String> {
    if start_ply < 0 || moves.is_empty() || moves.len() > 600 {
        return Err(
            "La variante deve iniziare da una semimossa valida e contenere da 1 a 600 mosse."
                .into(),
        );
    }
    if annotation.chars().count() > 2000 {
        return Err("L'annotazione non può superare 2000 caratteri.".into());
    }

    let owner_key = active.key()?;
    let starting_fen = sqlx::query_scalar::<_, String>(
        "SELECT starting_fen FROM games WHERE id = ? AND owner_key = ?",
    )
    .bind(game_id)
    .bind(&owner_key)
    .fetch_optional(pool.inner())
    .await
    .map_err(|error| error.to_string())?
    .ok_or_else(|| "Partita non trovata.".to_string())?;
    let fen = if start_ply == 0 {
        starting_fen
    } else {
        sqlx::query_scalar::<_, String>(
            "SELECT fen_after FROM game_moves WHERE game_id = ? AND ply = ?",
        )
        .bind(game_id)
        .bind(start_ply)
        .fetch_optional(pool.inner())
        .await
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "La posizione di partenza non esiste nella partita.".to_string())?
    };

    let validated_moves = validate_moves(&fen, start_ply, moves)?;
    let moves_json = serde_json::to_string(&validated_moves).map_err(|error| error.to_string())?;
    let id = sqlx::query_scalar::<_, i64>(
        "INSERT INTO game_variations (game_id, owner_key, start_ply, moves_json, annotation) VALUES (?, ?, ?, ?, ?) ON CONFLICT (game_id, owner_key, start_ply, moves_json) DO UPDATE SET annotation = excluded.annotation RETURNING id",
    )
    .bind(game_id)
    .bind(owner_key)
    .bind(start_ply)
    .bind(moves_json)
    .bind(&annotation)
    .fetch_one(pool.inner())
    .await
    .map_err(|error| error.to_string())?;

    Ok(GameVariation {
        id,
        start_ply,
        moves: validated_moves,
        annotation,
    })
}

#[tauri::command]
pub async fn update_variation_annotation(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    variation_id: i64,
    annotation: String,
) -> Result<(), String> {
    if annotation.chars().count() > 2000 {
        return Err("L'annotazione non può superare 2000 caratteri.".into());
    }
    let owner_key = active.key()?;
    let result = sqlx::query(
        "UPDATE game_variations SET annotation = ? WHERE id = ? AND owner_key = ? AND EXISTS (SELECT 1 FROM games WHERE games.id = game_variations.game_id AND games.owner_key = ?)",
    )
    .bind(annotation)
    .bind(variation_id)
    .bind(&owner_key)
    .bind(&owner_key)
    .execute(pool.inner())
    .await
    .map_err(|error| error.to_string())?;
    if result.rows_affected() != 1 {
        return Err("Variante non trovata.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legal_uci_moves_are_saved_with_san_and_resulting_positions() {
        let starting_fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        let moves = validate_moves(starting_fen, 0, vec!["e2e4".into(), "e7e5".into()]).unwrap();
        assert_eq!(
            moves.iter().map(|m| m.san.as_str()).collect::<Vec<_>>(),
            vec!["e4", "e5"]
        );
        assert_eq!(moves[0].ply, 1);
        assert!(moves[0].fen_after.contains("4P3"));
        assert!(validate_moves(starting_fen, 0, vec!["e7e4".into()]).is_err());
    }
}
