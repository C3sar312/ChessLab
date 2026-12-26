use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
};
use std::{fs, io, path::PathBuf, time::Duration};
use tauri::Manager;

mod accounts;
mod backup;
mod bot;
mod chess;
mod commands;
mod engine;
mod online;
mod openings;
mod review;
mod statistics;
mod training;
mod variations;

#[tauri::command]
async fn database_status(pool: tauri::State<'_, SqlitePool>) -> Result<String, String> {
    sqlx::query_scalar::<_, String>("SELECT sqlite_version()")
        .fetch_one(pool.inner())
        .await
        .map_err(|error| error.to_string())
}

fn database_path(_app: &tauri::AppHandle) -> Result<PathBuf, io::Error> {
    #[cfg(debug_assertions)]
    let data_dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .ok_or_else(|| io::Error::other("resolve development data directory"))?
        .join("target")
        .join("dev-data");
    #[cfg(not(debug_assertions))]
    let data_dir = _app
        .path()
        .app_data_dir()
        .map_err(|error| io::Error::other(format!("resolve app data directory: {error}")))?;
    fs::create_dir_all(&data_dir).map_err(|error| {
        io::Error::new(
            error.kind(),
            format!("create {}: {error}", data_dir.display()),
        )
    })?;
    Ok(data_dir.join("chesslab.sqlite3"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .setup(|app| {
            let path = database_path(app.handle())?;
            if let Err(error) =
                tauri::async_runtime::block_on(backup::migrate_development_data(&path))
            {
                return Err(
                    io::Error::other(format!("Migrazione dati non riuscita: {error}")).into(),
                );
            }
            if let Err(error) = tauri::async_runtime::block_on(backup::apply_pending(&path)) {
                log::error!("Ripristino in attesa non applicato: {error}");
            }
            let options = SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true)
                .foreign_keys(true)
                .journal_mode(SqliteJournalMode::Wal)
                .busy_timeout(Duration::from_secs(5));
            let pool = tauri::async_runtime::block_on(async {
                SqlitePoolOptions::new()
                    .max_connections(5)
                    .connect_with(options)
                    .await
                    .map_err(|error| format!("open SQLite database {}: {error}", path.display()))
            })
            .map_err(|error| io::Error::other(error))?;
            tauri::async_runtime::block_on(sqlx::migrate!("./migrations").run(&pool))
                .map_err(|error| io::Error::other(format!("apply SQLite migrations: {error}")))?;
            app.manage(pool);
            log::info!("SQLite database initialized at {}", path.display());
            Ok(())
        })
        .manage(online::OnlineSession::default())
        .manage(accounts::ActiveProfile::default())
        .manage(engine::InstallState::default())
        .manage(review::ReviewJobs::default())
        .invoke_handler(tauri::generate_handler![
            database_status,
            commands::games::import_pgn,
            commands::games::list_games,
            commands::games::load_game,
            chess::position::position_state,
            chess::position::play_uci_move,
            accounts::create_profile,
            accounts::login_profile,
            accounts::recover_profile,
            accounts::guest_profile,
            online::login_lichess,
            online::chesscom_profile,
            online::online_pgn,
            online::lichess_games,
            online::chesscom_months,
            online::clear_online_session,
            engine::engine_config,
            engine::list_engines,
            engine::stockfish_versions,
            engine::set_engine,
            engine::install_stockfish,
            engine::resource_status,
            engine::installed_nnue,
            engine::inspect_nnue,
            engine::set_nnue,
            engine::clear_nnue,
            review::run_review,
            review::load_review,
            review::cancel_review,
            review::analyze_position,
            bot::bot_move,
            statistics::statistics,
            backup::backup_database,
            backup::restore_pending,
            backup::stage_restore,
            backup::cancel_restore,
            backup::export_review_pdf,
            openings::explore_openings,
            variations::list_variations,
            variations::save_variation,
            variations::update_variation_annotation,
            training::training_puzzles
        ])
        .run(tauri::generate_context!())
        .expect("failed to run ChessLab");
}
