use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::accounts::ActiveProfile;
use crate::chess::pgn::parse_games;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub imported: usize,
    pub duplicates: usize,
    pub game_ids: Vec<i64>,
}

#[tauri::command]
pub async fn import_pgn(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    source_name: String,
    pgn: String,
) -> Result<ImportResult, String> {
    let owner_key = active.key()?;
    if pgn.len() > 20 * 1024 * 1024 {
        return Err("Il file PGN supera il limite di 20 MB.".into());
    }
    let parsed_games = parse_games(&pgn)?;
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
    let mut game_ids = Vec::new();
    let mut duplicates = 0;
    let mut imported = 0;

    for game in &parsed_games {
        let tags_json = serde_json::to_string(&game.tags).map_err(|error| error.to_string())?;
        let sans = game
            .moves
            .iter()
            .map(|chess_move| chess_move.san.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        let canonical = format!("{}\n{}\n{}", tags_json, game.starting_fen, sans);
        let hash_input = if owner_key == "guest" {
            canonical
        } else {
            format!("{owner_key}\n{canonical}")
        };
        let source_hash = format!("{:x}", Sha256::digest(hash_input.as_bytes()));
        let exists = sqlx::query_scalar::<_, i64>("SELECT id FROM games WHERE source_hash = ?")
            .bind(&source_hash)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(|error| error.to_string())?;
        if let Some(id) = exists {
            duplicates += 1;
            game_ids.push(id);
            continue;
        }

        let game_pgn = if parsed_games.len() == 1 {
            pgn.clone()
        } else {
            let mut out = String::new();
            for (k, v) in &game.tags {
                out.push_str(&format!("[{k} \"{}\"]\n", v.replace('"', "\\\"")));
            }
            out.push('\n');
            for (i, m) in game.moves.iter().enumerate() {
                if i % 2 == 0 {
                    out.push_str(&format!("{}. ", i / 2 + 1));
                }
                out.push_str(&m.san);
                out.push(' ');
            }
            out.push_str(game.tags.get("Result").map(String::as_str).unwrap_or("*"));
            out
        };
        let result = sqlx::query(
            "INSERT INTO games (source_hash, source_name, event, site, game_date, round, white, black, result, starting_fen, pgn, owner_key, opening) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(source_hash)
        .bind(&source_name)
        .bind(game.tags.get("Event").map(String::as_str))
        .bind(game.tags.get("Site").map(String::as_str))
        .bind(game.tags.get("Date").map(String::as_str))
        .bind(game.tags.get("Round").map(String::as_str))
        .bind(game.tags.get("White").map(String::as_str).unwrap_or("White"))
        .bind(game.tags.get("Black").map(String::as_str).unwrap_or("Black"))
        .bind(game.tags.get("Result").map(String::as_str).unwrap_or("*"))
        .bind(&game.starting_fen)
        .bind(&game_pgn)
        .bind(&owner_key)
        .bind(game.tags.get("Opening").map(String::as_str))
        .execute(&mut *transaction)
        .await
        .map_err(|error| error.to_string())?;
        let game_id = result.last_insert_rowid();
        for moves in game.moves.chunks(200) {
            let mut insert = sqlx::QueryBuilder::<sqlx::Sqlite>::new(
                "INSERT INTO game_moves (game_id, ply, san, fen_after) ",
            );
            insert.push_values(moves, |mut row, chess_move| {
                row.push_bind(game_id)
                    .push_bind(chess_move.ply as i64)
                    .push_bind(&chess_move.san)
                    .push_bind(&chess_move.fen_after);
            });
            insert
                .build()
                .execute(&mut *transaction)
                .await
                .map_err(|error| error.to_string())?;
        }
        game_ids.push(game_id);
        imported += 1;
    }

    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())?;
    Ok(ImportResult {
        imported,
        duplicates,
        game_ids,
    })
}

#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct GameSummary {
    pub id: i64,
    pub event: Option<String>,
    pub game_date: Option<String>,
    pub white: String,
    pub black: String,
    pub result: String,
    pub move_count: i64,
}

#[tauri::command]
pub async fn list_games(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
) -> Result<Vec<GameSummary>, String> {
    sqlx::query_as::<_, GameSummary>(
        "SELECT g.id, g.event, g.game_date, g.white, g.black, g.result, COUNT(m.ply) AS move_count FROM games g LEFT JOIN game_moves m ON m.game_id = g.id WHERE g.owner_key = ? GROUP BY g.id ORDER BY g.imported_at DESC, g.id DESC",
    )
    .bind(active.key()?)
    .fetch_all(pool.inner())
    .await
    .map_err(|error| error.to_string())
}

#[derive(Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct GameMove {
    pub ply: i64,
    pub san: String,
    pub fen_after: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDetail {
    pub id: i64,
    pub event: Option<String>,
    pub game_date: Option<String>,
    pub white: String,
    pub black: String,
    pub result: String,
    pub starting_fen: String,
    pub moves: Vec<GameMove>,
}

#[derive(FromRow)]
struct GameRow {
    id: i64,
    event: Option<String>,
    game_date: Option<String>,
    white: String,
    black: String,
    result: String,
    starting_fen: String,
}

#[tauri::command]
pub async fn load_game(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    id: i64,
) -> Result<GameDetail, String> {
    let game = sqlx::query_as::<_, GameRow>(
        "SELECT id, event, game_date, white, black, result, starting_fen FROM games WHERE id = ? AND owner_key = ?",
    )
    .bind(id)
    .bind(active.key()?)
    .fetch_optional(pool.inner())
    .await
    .map_err(|error| error.to_string())?
    .ok_or_else(|| "Partita non trovata.".to_string())?;
    let moves = sqlx::query_as::<_, GameMove>(
        "SELECT ply, san, fen_after FROM game_moves WHERE game_id = ? ORDER BY ply",
    )
    .bind(id)
    .fetch_all(pool.inner())
    .await
    .map_err(|error| error.to_string())?;
    Ok(GameDetail {
        id: game.id,
        event: game.event,
        game_date: game.game_date,
        white: game.white,
        black: game.black,
        result: game.result,
        starting_fen: game.starting_fen,
        moves,
    })
}
