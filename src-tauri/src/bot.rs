use rand::Rng;
use serde::Serialize;
use sqlx::SqlitePool;
use tauri::State;
use tokio::sync::watch;

use crate::{
    chess::position::{PositionState, play_uci_move},
    engine::{self, EngineLine, UciEngine},
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotMoveResult {
    pub uci: String,
    pub san: String,
    pub position: PositionState,
}

struct BotSearchSettings {
    depth: u32,
    movetime: Option<u64>,
    multipv: usize,
    use_elo_limit: Option<u32>,
    random_pool: usize,
}

fn settings_for_elo(elo: u32) -> BotSearchSettings {
    match elo {
        0..=500 => BotSearchSettings {
            depth: 1,
            movetime: None,
            multipv: 6,
            use_elo_limit: Some(elo),
            random_pool: 6,
        },
        501..=900 => BotSearchSettings {
            depth: 2,
            movetime: None,
            multipv: 4,
            use_elo_limit: Some(elo),
            random_pool: 4,
        },
        901..=1300 => BotSearchSettings {
            depth: 3,
            movetime: None,
            multipv: 3,
            use_elo_limit: Some(elo),
            random_pool: 3,
        },
        1301..=1700 => BotSearchSettings {
            depth: 8,
            movetime: Some(350),
            multipv: 1,
            use_elo_limit: Some(elo),
            random_pool: 1,
        },
        1701..=2200 => BotSearchSettings {
            depth: 12,
            movetime: Some(600),
            multipv: 1,
            use_elo_limit: Some(elo),
            random_pool: 1,
        },
        _ => BotSearchSettings {
            depth: 16,
            movetime: Some(900),
            multipv: 1,
            use_elo_limit: None,
            random_pool: 1,
        },
    }
}

fn pick_move(lines: &[EngineLine], random_pool: usize) -> Option<String> {
    let candidates: Vec<&str> = lines
        .iter()
        .take(random_pool.max(1))
        .filter_map(|line| line.pv.first().map(String::as_str))
        .collect();
    if candidates.is_empty() {
        return None;
    }
    if candidates.len() == 1 {
        return Some(candidates[0].to_string());
    }
    // Weighted pick: slightly favors better-ranked lines while still playing human-like errors.
    let mut rng = rand::thread_rng();
    let weights: Vec<usize> = (0..candidates.len())
        .map(|i| candidates.len() - i)
        .collect();
    let total: usize = weights.iter().sum();
    let mut roll = rng.gen_range(0..total);
    for (idx, weight) in weights.iter().enumerate() {
        if roll < *weight {
            return Some(candidates[idx].to_string());
        }
        roll -= *weight;
    }
    Some(candidates[0].to_string())
}

#[tauri::command]
pub async fn bot_move(
    pool: State<'_, SqlitePool>,
    fen: String,
    elo: u32,
) -> Result<BotMoveResult, String> {
    let config = engine::config(pool.inner())
        .await?
        .ok_or_else(|| "Configura prima un motore Stockfish/UCI.".to_string())?;
    let settings = settings_for_elo(elo);
    let mut uci_engine = UciEngine::from_config(&config, 1, 32, settings.multipv, false).await?;
    uci_engine.set_strength(settings.use_elo_limit).await?;
    let (_tx, mut rx) = watch::channel(false);
    let lines = uci_engine
        .search_with_limit(&fen, settings.depth, settings.movetime, &mut rx)
        .await?;
    let chosen_uci = pick_move(&lines, settings.random_pool)
        .ok_or_else(|| "Il bot non ha trovato mosse legali.".to_string())?;
    let played = play_uci_move(fen, chosen_uci.clone())?;
    Ok(BotMoveResult {
        uci: chosen_uci,
        san: played.san,
        position: played.position,
    })
}

#[cfg(test)]
mod tests {
    use super::settings_for_elo;

    #[test]
    fn low_elo_uses_multipv_and_shallow_depth() {
        let low = settings_for_elo(400);
        assert!(low.multipv >= 4);
        assert!(low.depth <= 2);
        let high = settings_for_elo(2500);
        assert_eq!(high.multipv, 1);
        assert!(high.use_elo_limit.is_none());
    }
}
