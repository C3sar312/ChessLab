use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use sqlx::{
    SqlitePool,
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
};
use tauri::{AppHandle, State};

use crate::{accounts::ActiveProfile, review::Review};

fn timestamp() -> Result<u128, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .map_err(|e| e.to_string())
}

fn pending_path(database: &Path) -> PathBuf {
    database.with_extension("restore-pending.sqlite3")
}

fn database_filename(path: &Path) -> Result<&str, String> {
    path.to_str().ok_or_else(|| "Percorso non valido.".into())
}

fn reserve(path: &Path) -> Result<(), String> {
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map(|_| ())
        .map_err(|e| format!("Il file deve essere nuovo e scrivibile: {e}"))
}

async fn snapshot(pool: &SqlitePool, target: &Path) -> Result<(), String> {
    let filename = database_filename(target)?;
    reserve(target)?;
    let result = sqlx::query("VACUUM INTO ?")
        .bind(filename)
        .execute(pool)
        .await;
    if let Err(e) = result {
        let _ = fs::remove_file(target);
        return Err(format!("Impossibile creare la copia SQLite: {e}"));
    }
    Ok(())
}

async fn validate(path: &Path) -> Result<SqlitePool, String> {
    if !path.is_file() {
        return Err("File di backup non trovato.".into());
    }
    let options = SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .create_if_missing(false);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(options)
        .await
        .map_err(|e| e.to_string())?;
    let check: String = sqlx::query_scalar("PRAGMA quick_check")
        .fetch_one(&pool)
        .await
        .map_err(|e| e.to_string())?;
    let owner: Option<String> =
        sqlx::query_scalar("SELECT value FROM app_metadata WHERE key = 'schema_owner'")
            .fetch_optional(&pool)
            .await
            .map_err(|e| e.to_string())?;
    let version: Option<i64> =
        sqlx::query_scalar("SELECT MAX(version) FROM _sqlx_migrations WHERE success = 1")
            .fetch_one(&pool)
            .await
            .map_err(|e| e.to_string())?;
    if check != "ok" || owner.as_deref() != Some("ChessLab") || !matches!(version, Some(1..=10)) {
        pool.close().await;
        return Err("Backup non valido o creato da una versione più recente.".into());
    }
    Ok(pool)
}

// Only migrate a development database when running directly from Cargo's release directory.
pub async fn migrate_development_data(destination: &Path) -> Result<(), String> {
    if destination.exists() {
        return Ok(());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let Some(release) = exe.parent() else {
        return Ok(());
    };
    let Some(target) = release.parent() else {
        return Ok(());
    };
    let Some(crate_dir) = target.parent() else {
        return Ok(());
    };
    if release.file_name().and_then(|s| s.to_str()) != Some("release")
        || target.file_name().and_then(|s| s.to_str()) != Some("target")
        || crate_dir.file_name().and_then(|s| s.to_str()) != Some("src-tauri")
    {
        return Ok(());
    }
    let Some(project) = crate_dir.parent() else {
        return Ok(());
    };
    let source = project
        .join("target")
        .join("dev-data")
        .join("chesslab.sqlite3");
    if !source.is_file() {
        return Ok(());
    }
    let pool = validate(&source).await?;
    let temporary = destination.with_extension("migration-tmp.sqlite3");
    let result = snapshot(&pool, &temporary).await;
    pool.close().await;
    result?;
    let check = validate(&temporary).await?;
    check.close().await;
    fs::rename(&temporary, destination).map_err(|e| e.to_string())?;
    log::info!("Database di sviluppo copiato nella cartella dati dell’app.");
    Ok(())
}

#[tauri::command]
pub async fn backup_database(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    path: String,
) -> Result<(), String> {
    active.key()?;
    snapshot(pool.inner(), Path::new(&path)).await
}

#[tauri::command]
pub fn restore_pending(app: AppHandle) -> Result<bool, String> {
    let database = crate::database_path(&app).map_err(|e| e.to_string())?;
    Ok(pending_path(&database).exists())
}

#[tauri::command]
pub async fn stage_restore(
    app: AppHandle,
    active: State<'_, ActiveProfile>,
    path: String,
) -> Result<(), String> {
    active.key()?;
    let database = crate::database_path(&app).map_err(|e| e.to_string())?;
    let source = PathBuf::from(path);
    if source.canonicalize().map_err(|e| e.to_string())?
        == database.canonicalize().map_err(|e| e.to_string())?
    {
        return Err("Seleziona un backup diverso dal database in uso.".into());
    }
    let pool = validate(&source).await?;
    let target = pending_path(&database);
    let result = snapshot(&pool, &target).await;
    pool.close().await;
    result?;
    let checked = validate(&target).await;
    match checked {
        Ok(pool) => {
            pool.close().await;
            Ok(())
        }
        Err(e) => {
            let _ = fs::remove_file(target);
            Err(e)
        }
    }
}

#[tauri::command]
pub fn cancel_restore(app: AppHandle) -> Result<(), String> {
    let database = crate::database_path(&app).map_err(|e| e.to_string())?;
    let pending = pending_path(&database);
    if pending.exists() {
        fs::remove_file(pending).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub async fn apply_pending(database: &Path) -> Result<(), String> {
    let pending = pending_path(database);
    if !pending.exists() {
        return Ok(());
    }
    let pool = validate(&pending).await?;
    pool.close().await;
    let previous = database.with_extension(format!("pre-restore-{}.sqlite3", timestamp()?));
    let had_database = database.exists();
    if had_database {
        fs::rename(database, &previous)
            .map_err(|e| format!("Impossibile conservare il database corrente: {e}"))?;
    }
    if let Err(e) = fs::rename(&pending, database) {
        if had_database {
            fs::rename(&previous, database).map_err(|rollback| {
                format!("Ripristino fallito: {e}; rollback fallito: {rollback}")
            })?;
        }
        return Err(format!("Impossibile applicare il backup: {e}"));
    }
    log::info!(
        "Ripristino applicato. Database precedente: {}",
        previous.display()
    );
    Ok(())
}

fn pdf_text(text: &str) -> String {
    let mut out = String::new();
    for c in text.chars() {
        match c {
            '(' | ')' | '\\' => {
                out.push('\\');
                out.push(c);
            }
            ' '..='~' => out.push(c),
            c if (160..=255).contains(&(c as u32)) => out.push_str(&format!("\\{:03o}", c as u32)),
            _ => out.push('?'),
        }
    }
    out
}

fn make_pdf(lines: &[String]) -> Vec<u8> {
    let wrapped: Vec<String> = lines
        .iter()
        .flat_map(|line| {
            let chars: Vec<char> = line.chars().collect();
            if chars.is_empty() {
                return vec![String::new()];
            }
            chars.chunks(82).map(|part| part.iter().collect()).collect()
        })
        .collect();
    let pages: Vec<_> = wrapped.chunks(45).collect();
    let count = pages.len().max(1);
    let kids = (0..count)
        .map(|i| format!("{} 0 R", 4 + i * 2))
        .collect::<Vec<_>>()
        .join(" ");
    let mut objects = vec![
        "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
        format!("<< /Type /Pages /Kids [{kids}] /Count {count} >>"),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
            .to_string(),
    ];
    for i in 0..count {
        let content_id = 5 + i * 2;
        objects.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>"));
        let mut content = "BT /F1 11 Tf 40 800 Td 16 TL\n".to_string();
        if let Some(page) = pages.get(i) {
            for line in *page {
                content.push_str(&format!("({}) Tj T*\n", pdf_text(line)));
            }
        }
        content.push_str("ET\n");
        objects.push(format!(
            "<< /Length {} >>\nstream\n{}endstream",
            content.len(),
            content
        ));
    }
    let mut bytes = b"%PDF-1.4\n".to_vec();
    let mut offsets = vec![0usize];
    for (i, object) in objects.iter().enumerate() {
        offsets.push(bytes.len());
        bytes.extend_from_slice(format!("{} 0 obj\n{}\nendobj\n", i + 1, object).as_bytes());
    }
    let xref = bytes.len();
    bytes.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", offsets.len()).as_bytes());
    for offset in offsets.iter().skip(1) {
        bytes.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    bytes.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            offsets.len()
        )
        .as_bytes(),
    );
    bytes
}

fn score(line: &crate::engine::EngineLine) -> String {
    if let Some(mate) = line.mate {
        return format!("M{mate}");
    }
    line.cp
        .map(|cp| format!("{:+.2}", f64::from(cp) / 100.0))
        .unwrap_or_else(|| "-".into())
}

#[tauri::command]
pub async fn export_review_pdf(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    game_id: i64,
    path: String,
) -> Result<(), String> {
    let row: Option<(String, String, String)> = sqlx::query_as(
        "SELECT g.white, g.black, r.review_json FROM games g JOIN game_reviews r ON r.game_id = g.id WHERE g.id = ? AND g.owner_key = ?"
    ).bind(game_id).bind(active.key()?).fetch_optional(pool.inner()).await.map_err(|e| e.to_string())?;
    let (white, black, json) = row.ok_or("Revisione non trovata.")?;
    let review: Review = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    let mut lines = vec![
        "ChessLab - Game Review".into(),
        format!("{white} - {black}"),
        format!("{} | Depth {}", review.engine, review.depth),
        "Scores from White's perspective".into(),
        String::new(),
    ];
    for point in review.points.iter().skip(1) {
        let before = score(&review.points[point.ply - 1].evaluation);
        lines.push(format!(
            "{}  {}  {} -> {}  {}  {}",
            point.ply,
            point.san.as_deref().unwrap_or("-"),
            before,
            score(&point.evaluation),
            point.classification.as_deref().unwrap_or("-"),
            point.loss.map(|v| format!("{v} cp")).unwrap_or_default()
        ));
        if !point.best_line.is_empty() {
            lines.push(format!("   {}", point.best_line.join(" ")));
        }
    }
    let data = make_pdf(&lines);
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| format!("Il PDF deve essere un file nuovo: {e}"))?;
    use std::io::Write;
    file.write_all(&data).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::{apply_pending, make_pdf, pdf_text, pending_path, snapshot, validate};
    #[test]
    fn pdf_offsets_and_escaping() {
        let pdf = make_pdf(&["ChessLab (review)".into(), "Caffè".into()]);
        let text = String::from_utf8(pdf).unwrap();
        assert!(text.starts_with("%PDF-1.4"));
        assert!(text.contains("xref\n0 6"));
        assert_eq!(pdf_text("(è)"), "\\(\\350\\)");
    }

    #[tokio::test]
    async fn snapshot_and_restore_preserve_database() {
        let dir = std::env::temp_dir().join(format!(
            "chesslab-backup-test-{}-{}",
            std::process::id(),
            super::timestamp().unwrap()
        ));
        std::fs::create_dir(&dir).unwrap();
        let database = dir.join("chesslab.sqlite3");
        let copy = dir.join("copy.sqlite3");
        let options = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(&database)
            .create_if_missing(true);
        let pool = sqlx::SqlitePool::connect_with(options).await.unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        snapshot(&pool, &copy).await.unwrap();
        sqlx::query("INSERT INTO app_metadata(key, value) VALUES ('test', 'new')")
            .execute(&pool)
            .await
            .unwrap();
        pool.close().await;
        let source = validate(&copy).await.unwrap();
        snapshot(&source, &pending_path(&database)).await.unwrap();
        source.close().await;
        apply_pending(&database).await.unwrap();
        let restored = validate(&database).await.unwrap();
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM app_metadata WHERE key = 'test'")
            .fetch_one(&restored)
            .await
            .unwrap();
        assert_eq!(count, 0);
        restored.close().await;
        std::fs::remove_dir_all(dir).unwrap();
    }
}
