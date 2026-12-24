use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use shakmaty::{CastlingMode, Chess, EnPassantMode, Position, Role, fen::Fen, san::San};
use sqlx::SqlitePool;
use tauri::{AppHandle, Emitter, State, Window};
use tokio::sync::watch;

use crate::{
    accounts::ActiveProfile,
    engine::{self, EngineLine, UciEngine},
    openings,
};

#[derive(Default)]
pub struct ReviewJobs(Mutex<Option<(String, watch::Sender<bool>)>>);

struct JobGuard<'a>(&'a ReviewJobs);
impl Drop for JobGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut job) = self.0.0.lock() {
            *job = None;
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewPoint {
    pub ply: usize,
    pub san: Option<String>,
    pub evaluation: EngineLine,
    pub loss: Option<i32>,
    pub classification: Option<String>,
    pub best_line: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub game_id: i64,
    pub depth: u32,
    pub engine: String,
    pub points: Vec<ReviewPoint>,
    #[serde(default)]
    pub white_accuracy: Option<f64>,
    #[serde(default)]
    pub black_accuracy: Option<f64>,
}

#[derive(Serialize, Deserialize)]
struct Checkpoint {
    depth: u32,
    engine: String,
    points: Vec<ReviewPoint>,
    second: Option<EngineLine>,
}

async fn save_checkpoint(
    pool: &SqlitePool,
    game_id: i64,
    depth: u32,
    engine: &str,
    points: &[ReviewPoint],
    second: &Option<EngineLine>,
) -> Result<(), String> {
    #[derive(Serialize)]
    struct Borrowed<'a> {
        depth: u32,
        engine: &'a str,
        points: &'a [ReviewPoint],
        second: &'a Option<EngineLine>,
    }
    let json = serde_json::to_string(&Borrowed {
        depth,
        engine,
        points,
        second,
    })
    .map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO review_checkpoints(game_id, checkpoint_json) VALUES (?, ?) ON CONFLICT(game_id) DO UPDATE SET checkpoint_json = excluded.checkpoint_json")
        .bind(game_id).bind(json).execute(pool).await.map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    game_id: i64,
    done: usize,
    total: usize,
}

fn position(fen: &str) -> Option<Chess> {
    Fen::from_ascii(fen.as_bytes())
        .ok()?
        .into_position(CastlingMode::Standard)
        .ok()
}

pub(crate) fn san_to_uci(fen: &str, san: &str) -> Option<String> {
    let board = position(fen)?;
    let mv = san.parse::<San>().ok()?.to_move(&board).ok()?;
    Some(mv.to_uci(CastlingMode::Standard).to_string())
}

fn pv_to_san(fen: &str, pv: &[String]) -> Vec<String> {
    let Some(mut board) = position(fen) else {
        return Vec::new();
    };
    let mut result = Vec::new();
    for token in pv.iter().take(8) {
        let Some(mv) = token
            .parse::<shakmaty::uci::UciMove>()
            .ok()
            .and_then(|u| u.to_move(&board).ok())
        else {
            break;
        };
        result.push(San::from_move(&board, mv).to_string());
        board.play_unchecked(mv);
    }
    result
}

fn classify(
    before: &EngineLine,
    after: &EngineLine,
    white: bool,
    best: bool,
    second: Option<&EngineLine>,
) -> (Option<i32>, Option<String>) {
    if best {
        return (Some(0), Some("best".into()));
    }
    let (Some(a), Some(b)) = (before.cp, after.cp) else {
        return (None, None);
    };
    let loss = (if white { a - b } else { b - a }).max(0);
    let label = match loss {
        0..=10 => "great",
        11..=25 => "excellent",
        26..=50 => "good",
        51..=100 => "inaccuracy",
        101..=200 if unique_best(before, second, white) => "miss",
        101..=200 => "mistake",
        _ if unique_best(before, second, white) => "miss",
        _ => "blunder",
    };
    (Some(loss), Some(label.into()))
}

pub fn estimated_accuracy(loss: i32) -> f64 {
    100.0 * (-f64::from(loss.max(0)) / 100.0).exp()
}

fn player_accuracy(points: &[ReviewPoint], white_first: bool, white: bool) -> Option<f64> {
    let mut total = 0.0;
    let mut scored = 0usize;
    for point in points
        .iter()
        .filter(|point| point.ply > 0 && ((point.ply % 2 == 1) == white_first) == white)
    {
        if let Some(loss) = point.loss {
            total += estimated_accuracy(loss);
            scored += 1;
        }
    }
    (scored > 0).then(|| total / scored as f64)
}

fn piece_value(role: Role) -> i32 {
    match role {
        Role::Pawn => 1,
        Role::Knight | Role::Bishop => 3,
        Role::Rook => 5,
        Role::Queen => 9,
        Role::King => 0,
    }
}

fn offers_material(fen: &str, san: &str) -> bool {
    let Some(mut board) = position(fen) else {
        return false;
    };
    let Some(mv) = san.parse::<San>().ok().and_then(|s| s.to_move(&board).ok()) else {
        return false;
    };
    let shakmaty::Move::Normal {
        role,
        to,
        capture,
        promotion,
        ..
    } = mv
    else {
        return false;
    };
    let offered = piece_value(promotion.unwrap_or(role));
    let gained = capture.map(piece_value).unwrap_or(0);
    if offered - gained < 2 {
        return false;
    }
    board.play_unchecked(mv);
    board.legal_moves().iter().any(|reply| {
        matches!(*reply,
            shakmaty::Move::Normal { to: target, capture: Some(_), role: attacker, .. }
                if target == to && offered - piece_value(attacker) >= 2
        )
    })
}

fn unique_best(first: &EngineLine, second: Option<&EngineLine>, white: bool) -> bool {
    let (Some(a), Some(b)) = (first.cp, second.and_then(|s| s.cp)) else {
        return false;
    };
    (if white { a - b } else { b - a }) >= 150
}

async fn ensure_owner(pool: &SqlitePool, owner: &str, game_id: i64) -> Result<(), String> {
    let exists: Option<i64> =
        sqlx::query_scalar("SELECT id FROM games WHERE id = ? AND owner_key = ?")
            .bind(game_id)
            .bind(owner)
            .fetch_optional(pool)
            .await
            .map_err(|e| e.to_string())?;
    if exists.is_none() {
        return Err("Partita non trovata.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn load_review(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    game_id: i64,
) -> Result<Option<Review>, String> {
    ensure_owner(pool.inner(), &active.key()?, game_id).await?;
    let json: Option<String> =
        sqlx::query_scalar("SELECT review_json FROM game_reviews WHERE game_id = ?")
            .bind(game_id)
            .fetch_optional(pool.inner())
            .await
            .map_err(|e| e.to_string())?;
    json.map(|s| serde_json::from_str(&s).map_err(|e| e.to_string()))
        .transpose()
}

#[tauri::command]
pub fn cancel_review(
    active: State<'_, ActiveProfile>,
    jobs: State<'_, ReviewJobs>,
) -> Result<(), String> {
    let owner = active.key()?;
    let job = jobs.0.lock().map_err(|e| e.to_string())?;
    if let Some((job_owner, tx)) = job.as_ref() {
        if *job_owner == owner {
            let _ = tx.send(true);
        }
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisLine {
    evaluation: EngineLine,
    moves: Vec<String>,
}

#[tauri::command]
pub async fn analyze_position(
    window: Window,
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    jobs: State<'_, ReviewJobs>,
    fen: String,
    depth: u32,
    movetime: Option<u64>,
    threads: usize,
    hash: usize,
    multipv: usize,
) -> Result<Vec<AnalysisLine>, String> {
    if !(6..=22).contains(&depth)
        || !(1..=5).contains(&multipv)
        || movetime.is_some_and(|ms| !(100..=60_000).contains(&ms))
    {
        return Err("Limiti di analisi non validi.".into());
    }
    let board = position(&fen).ok_or("Posizione non valida.")?;
    let fen = Fen::from_position(&board, EnPassantMode::Legal).to_string();
    let owner = active.key()?;
    let config = engine::config(pool.inner())
        .await?
        .ok_or("Configura prima un motore UCI.")?;
    let resources = engine::resources(!window.is_focused().unwrap_or(true))?;
    if resources.critical
        || threads == 0
        || threads > resources.recommended_threads
        || hash < 16
        || hash > resources.recommended_hash
    {
        return Err("Risorse insufficienti o configurazione oltre i limiti consigliati.".into());
    }
    let (tx, mut rx) = watch::channel(false);
    {
        let mut job = jobs.0.lock().map_err(|e| e.to_string())?;
        if job.is_some() {
            return Err("È già in corso un'analisi.".into());
        }
        *job = Some((owner, tx));
    }
    let _guard = JobGuard(jobs.inner());
    let mut engine = UciEngine::from_config(
        &config,
        threads,
        hash,
        multipv,
        !window.is_focused().unwrap_or(true),
    )
    .await?;
    let lines = engine
        .search_with_limit(&fen, depth, movetime, &mut rx)
        .await?;
    Ok(lines
        .into_iter()
        .map(|evaluation| AnalysisLine {
            moves: pv_to_san(&fen, &evaluation.pv),
            evaluation,
        })
        .collect())
}

#[tauri::command]
pub async fn run_review(
    app: AppHandle,
    window: Window,
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    jobs: State<'_, ReviewJobs>,
    game_id: i64,
    depth: u32,
    threads: usize,
    hash: usize,
) -> Result<Review, String> {
    if !(6..=22).contains(&depth) {
        return Err("Profondità consentita da 6 a 22.".into());
    }
    let owner = active.key()?;
    ensure_owner(pool.inner(), &owner, game_id).await?;
    let config = engine::config(pool.inner())
        .await?
        .ok_or("Installa o configura prima un motore UCI.")?;
    let resources = engine::resources(!window.is_focused().unwrap_or(true))?;
    if resources.critical {
        return Err("Memoria disponibile insufficiente per avviare l’analisi.".into());
    }
    if threads == 0
        || threads > resources.recommended_threads
        || hash < 16
        || hash > resources.recommended_hash
    {
        return Err(
            "Threads o Hash superano i limiti consigliati per le risorse disponibili.".into(),
        );
    }
    let (tx, mut rx) = watch::channel(false);
    {
        let mut job = jobs.0.lock().map_err(|e| e.to_string())?;
        if job.is_some() {
            return Err("È già in corso una revisione.".into());
        }
        *job = Some((owner.clone(), tx));
    }
    let _guard = JobGuard(jobs.inner());
    let initial: String =
        sqlx::query_scalar("SELECT starting_fen FROM games WHERE id = ? AND owner_key = ?")
            .bind(game_id)
            .bind(&owner)
            .fetch_one(pool.inner())
            .await
            .map_err(|e| e.to_string())?;
    let moves: Vec<(String, String)> =
        sqlx::query_as("SELECT san, fen_after FROM game_moves WHERE game_id = ? ORDER BY ply")
            .bind(game_id)
            .fetch_all(pool.inner())
            .await
            .map_err(|e| e.to_string())?;
    if moves.is_empty() || moves.len() > 600 {
        return Err("La partita deve contenere da 1 a 600 semimosse.".into());
    }
    let book = tokio::task::spawn_blocking(openings::book)
        .await
        .map_err(|e| e.to_string())?;
    let standard_start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";
    let standard = initial
        .split_whitespace()
        .take(4)
        .collect::<Vec<_>>()
        .join(" ")
        == standard_start;
    let mut background = !window.is_focused().unwrap_or(true);
    let mut effective_threads = threads;
    let mut effective_hash = hash;
    let mut engine = UciEngine::from_config(&config, threads, hash, 2, background).await?;
    let total = moves.len() + 1;
    let checkpoint: Option<String> =
        sqlx::query_scalar("SELECT checkpoint_json FROM review_checkpoints WHERE game_id = ?")
            .bind(game_id)
            .fetch_optional(pool.inner())
            .await
            .map_err(|e| e.to_string())?;
    let saved = checkpoint
        .and_then(|json| serde_json::from_str::<Checkpoint>(&json).ok())
        .filter(|c| {
            c.depth == depth
                && c.engine == engine.name
                && c.points.len() <= total
                && c.points.iter().enumerate().all(|(i, p)| p.ply == i)
        });
    let (mut points, mut previous_second) = saved.map(|c| (c.points, c.second)).unwrap_or_default();
    let mut opening_name: Option<String> = None;
    if standard {
        for (_, fen) in moves.iter().take(points.len().saturating_sub(1)) {
            if let Some(name) = book.name(fen) {
                opening_name = Some(name.to_owned());
            }
        }
    }
    for ply in points.len()..total {
        let next_background = !window.is_focused().unwrap_or(true);
        if ply % 8 == 0 || next_background != background {
            let available = engine::resources(next_background)?;
            if available.critical {
                save_checkpoint(
                    pool.inner(),
                    game_id,
                    depth,
                    &engine.name,
                    &points,
                    &previous_second,
                )
                .await?;
                return Err("Analisi sospesa per pressione della memoria. Riavviala per continuare dalla posizione salvata.".into());
            }
            let next_threads = threads.min(available.recommended_threads);
            let next_hash = hash.min(available.recommended_hash);
            if next_background != background
                || next_threads != effective_threads
                || next_hash != effective_hash
            {
                save_checkpoint(
                    pool.inner(),
                    game_id,
                    depth,
                    &engine.name,
                    &points,
                    &previous_second,
                )
                .await?;
                drop(engine);
                engine =
                    UciEngine::from_config(&config, next_threads, next_hash, 2, next_background)
                        .await?;
                background = next_background;
                effective_threads = next_threads;
                effective_hash = next_hash;
            }
        }
        let fen = if ply == 0 {
            &initial
        } else {
            &moves[ply - 1].1
        };
        let lines = engine.search(fen, depth, &mut rx).await?;
        let next_second = lines.get(1).cloned();
        let evaluation = lines
            .into_iter()
            .next()
            .ok_or("Il motore non ha restituito una valutazione.")?;
        let (san, loss, classification, best_line) = if ply == 0 {
            (None, None, None, Vec::new())
        } else {
            let previous_fen = if ply == 1 {
                &initial
            } else {
                &moves[ply - 2].1
            };
            let previous = &points[ply - 1].evaluation;
            let played = &moves[ply - 1].0;
            let best = san_to_uci(previous_fen, played).as_ref() == previous.pv.first();
            let white = previous_fen.split_whitespace().nth(1) == Some("w");
            let (loss, mut class) =
                classify(previous, &evaluation, white, best, previous_second.as_ref());
            if standard && book.contains(fen) {
                class = Some("theory".into());
            } else if best
                && evaluation
                    .cp
                    .is_some_and(|cp| if white { cp >= -50 } else { cp <= 50 })
                && offers_material(previous_fen, played)
            {
                class = Some("brilliant".into());
            } else if best && unique_best(previous, previous_second.as_ref(), white) {
                class = Some("only".into());
            } else if best && unique_best(&evaluation, next_second.as_ref(), !white) {
                class = Some("tricky".into());
            }
            (
                Some(played.clone()),
                loss,
                class,
                pv_to_san(previous_fen, &previous.pv),
            )
        };
        points.push(ReviewPoint {
            ply,
            san,
            evaluation,
            loss,
            classification,
            best_line,
        });
        if standard {
            if let Some(name) = book.name(fen) {
                opening_name = Some(name.to_owned());
            }
        }
        previous_second = next_second;
        if points.len() % 8 == 0 {
            save_checkpoint(
                pool.inner(),
                game_id,
                depth,
                &engine.name,
                &points,
                &previous_second,
            )
            .await?;
        }
        let _ = app.emit(
            "review-progress",
            Progress {
                game_id,
                done: ply + 1,
                total,
            },
        );
    }
    if *rx.borrow() {
        return Err("Analisi annullata.".into());
    }
    let white_first = initial.split_whitespace().nth(1) == Some("w");
    let review = Review {
        game_id,
        depth,
        engine: engine.name.clone(),
        white_accuracy: player_accuracy(&points, white_first, true),
        black_accuracy: player_accuracy(&points, white_first, false),
        points,
    };
    let json = serde_json::to_string(&review).map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO game_reviews(game_id, review_json) VALUES (?, ?) ON CONFLICT(game_id) DO UPDATE SET review_json = excluded.review_json, created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')")
        .bind(game_id).bind(json).execute(pool.inner()).await.map_err(|e| e.to_string())?;
    sqlx::query("DELETE FROM review_checkpoints WHERE game_id = ?")
        .bind(game_id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;
    if let Some(name) = opening_name {
        sqlx::query(
            "UPDATE games SET opening = COALESCE(opening, ?) WHERE id = ? AND owner_key = ?",
        )
        .bind(name)
        .bind(game_id)
        .bind(owner)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;
    }
    Ok(review)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn classification_uses_the_movers_perspective() {
        let a = EngineLine {
            cp: Some(50),
            mate: None,
            depth: 12,
            pv: vec![],
        };
        let b = EngineLine {
            cp: Some(-100),
            mate: None,
            depth: 12,
            pv: vec![],
        };
        assert_eq!(
            classify(&a, &b, true, false, None),
            (Some(150), Some("mistake".into()))
        );
        assert_eq!(classify(&a, &b, false, false, None).0, Some(0));
    }

    #[test]
    fn recognizes_a_missed_unique_winning_move() {
        let best = EngineLine {
            cp: Some(350),
            mate: None,
            depth: 14,
            pv: vec![],
        };
        let second = EngineLine {
            cp: Some(100),
            mate: None,
            depth: 14,
            pv: vec![],
        };
        let played = EngineLine {
            cp: Some(-25),
            mate: None,
            depth: 14,
            pv: vec![],
        };
        assert_eq!(
            classify(&best, &played, true, false, Some(&second)),
            (Some(375), Some("miss".into()))
        );
        assert_eq!(estimated_accuracy(0), 100.0);
        assert!(estimated_accuracy(100) < 40.0);
    }

    #[test]
    fn accuracy_uses_the_actual_starting_side_to_move() {
        let points = vec![
            ReviewPoint {
                ply: 1,
                san: Some("e4".into()),
                evaluation: EngineLine {
                    cp: Some(0),
                    mate: None,
                    depth: 12,
                    pv: vec![],
                },
                loss: Some(0),
                classification: Some("best".into()),
                best_line: vec![],
            },
            ReviewPoint {
                ply: 2,
                san: Some("e5".into()),
                evaluation: EngineLine {
                    cp: Some(0),
                    mate: None,
                    depth: 12,
                    pv: vec![],
                },
                loss: Some(100),
                classification: Some("blunder".into()),
                best_line: vec![],
            },
        ];
        assert_eq!(player_accuracy(&points, true, true), Some(100.0));
        assert_eq!(
            player_accuracy(&points, true, false),
            Some(estimated_accuracy(100))
        );
        assert_eq!(
            player_accuracy(&points, false, true),
            Some(estimated_accuracy(100))
        );
        assert_eq!(player_accuracy(&points, false, false), Some(100.0));
    }
    #[test]
    fn converts_variations_to_san() {
        let fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        assert_eq!(san_to_uci(fen, "e4").as_deref(), Some("e2e4"));
        assert_eq!(
            pv_to_san(fen, &["e2e4".into(), "e7e5".into()]),
            ["e4", "e5"]
        );
    }

    #[test]
    fn detects_material_offers_and_unique_lines() {
        assert!(offers_material("4k3/8/4p3/8/2B5/8/8/3QK3 w - - 0 1", "Qd5"));
        let first = EngineLine {
            cp: Some(200),
            mate: None,
            depth: 12,
            pv: vec![],
        };
        let second = EngineLine {
            cp: Some(30),
            mate: None,
            depth: 12,
            pv: vec![],
        };
        assert!(unique_best(&first, Some(&second), true));
        assert!(!unique_best(&first, Some(&second), false));
    }
}
