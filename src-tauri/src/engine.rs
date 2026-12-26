use std::{
    collections::BTreeMap,
    fs,
    io::{Cursor, Read},
    path::{Path, PathBuf},
    process::Stdio,
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;
use tauri::{AppHandle, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::watch,
    time::timeout,
};

#[derive(Default)]
pub struct InstallState(AtomicBool);

struct InstallGuard<'a>(&'a AtomicBool);
impl Drop for InstallGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Resources {
    pub threads: usize,
    pub physical_cores: Option<usize>,
    pub total_memory: u64,
    pub available_memory: u64,
    pub recommended_threads: usize,
    pub recommended_hash: usize,
    pub critical: bool,
}

pub fn resources(background: bool) -> Result<Resources, String> {
    let system = sysinfo::System::new_with_specifics(
        sysinfo::RefreshKind::nothing().with_memory(sysinfo::MemoryRefreshKind::everything()),
    )
    .map_err(|e| format!("Impossibile rilevare le risorse: {e}"))?;
    let threads = std::thread::available_parallelism()
        .map(usize::from)
        .unwrap_or(1);
    let total_memory = system.total_memory();
    let available_memory = system.available_memory();
    let critical = available_memory < 512 * 1024 * 1024
        || (total_memory > 0 && available_memory < total_memory / 20);
    Ok(Resources {
        threads,
        physical_cores: sysinfo::System::physical_core_count().ok(),
        total_memory,
        available_memory,
        recommended_threads: if background {
            1
        } else {
            (threads / 2).clamp(1, 8)
        },
        recommended_hash: if background {
            32
        } else {
            ((available_memory / (1024 * 1024) / 16) as usize).clamp(16, 512)
        },
        critical,
    })
}

#[tauri::command]
pub fn resource_status(window: tauri::Window) -> Result<Resources, String> {
    resources(!window.is_focused().unwrap_or(true))
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EngineConfig {
    pub path: String,
    pub name: String,
    pub nnue_path: Option<String>,
    pub nnue_sha256: Option<String>,
}

pub async fn config(pool: &SqlitePool) -> Result<Option<EngineConfig>, String> {
    let row = sqlx::query_as::<_, (String, String, Option<String>, Option<String>)>(
        "SELECT path, name, nnue_path, nnue_sha256 FROM engine_config WHERE singleton = 1",
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(
        row.map(|(path, name, nnue_path, nnue_sha256)| EngineConfig {
            path,
            name,
            nnue_path,
            nnue_sha256,
        }),
    )
}

#[tauri::command]
pub async fn engine_config(pool: State<'_, SqlitePool>) -> Result<Option<EngineConfig>, String> {
    config(pool.inner()).await
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NnueFile {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub sha256: String,
}

#[tauri::command]
pub async fn installed_nnue(pool: State<'_, SqlitePool>) -> Result<Vec<NnueFile>, String> {
    let Some(config) = config(pool.inner()).await? else {
        return Ok(Vec::new());
    };
    let root = PathBuf::from(config.path)
        .parent()
        .ok_or("Cartella del motore non disponibile.")?
        .to_path_buf();
    tokio::task::spawn_blocking(move || scan_nnue_files(root))
        .await
        .map_err(|error| error.to_string())?
}

fn scan_nnue_files(root: PathBuf) -> Result<Vec<NnueFile>, String> {
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    let mut pending = vec![(root, 0u8)];
    let mut files = Vec::new();
    let mut visited = 0usize;
    while let Some((directory, depth)) = pending.pop() {
        for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
            visited += 1;
            if visited > 1024 {
                return Err("La cartella del motore contiene troppi file da esaminare.".into());
            }
            let entry = entry.map_err(|error| error.to_string())?;
            let file_type = entry.file_type().map_err(|error| error.to_string())?;
            if file_type.is_symlink() {
                continue;
            }
            let path = entry.path();
            if file_type.is_dir() && depth < 3 {
                pending.push((path, depth + 1));
                continue;
            }
            if !file_type.is_file()
                || !path
                    .extension()
                    .is_some_and(|extension| extension.eq_ignore_ascii_case("nnue"))
            {
                continue;
            }
            let (size_bytes, sha256) = hash_nnue_file(&path)?;
            let name = path
                .file_name()
                .and_then(|name| name.to_str())
                .ok_or("Nome file NNUE non valido.")?
                .to_owned();
            files.push(NnueFile {
                path: path.to_string_lossy().into_owned(),
                name,
                size_bytes,
                sha256,
            });
            if files.len() > 32 {
                return Err("Sono presenti troppe reti NNUE nella cartella del motore.".into());
            }
        }
    }
    files.sort_by(|left, right| {
        right
            .size_bytes
            .cmp(&left.size_bytes)
            .then_with(|| left.name.cmp(&right.name))
    });
    Ok(files)
}
#[derive(Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct EngineEntry {
    path: String,
    name: String,
    release_tag: Option<String>,
}

#[tauri::command]
pub async fn list_engines(pool: State<'_, SqlitePool>) -> Result<Vec<EngineEntry>, String> {
    sqlx::query_as("SELECT path, name, release_tag FROM engine_registry ORDER BY name, path")
        .fetch_all(pool.inner())
        .await
        .map_err(|e| e.to_string())
}

async fn save_config(
    pool: &SqlitePool,
    path: &Path,
    name: String,
    tag: Option<&str>,
) -> Result<EngineConfig, String> {
    let path = path.to_str().ok_or("Percorso non valido.")?.to_owned();
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO engine_registry(path, name, nnue_path, nnue_sha256) SELECT path, name, nnue_path, nnue_sha256 FROM engine_config WHERE singleton = 1 ON CONFLICT(path) DO UPDATE SET nnue_path = excluded.nnue_path, nnue_sha256 = excluded.nnue_sha256")
        .execute(&mut *tx).await.map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO engine_registry(path, name, release_tag) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET name = excluded.name, release_tag = COALESCE(excluded.release_tag, engine_registry.release_tag)")
        .bind(&path).bind(&name).bind(tag).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    let (nnue_path, nnue_sha256): (Option<String>, Option<String>) =
        sqlx::query_as("SELECT nnue_path, nnue_sha256 FROM engine_registry WHERE path = ?")
            .bind(&path)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO engine_config(singleton, path, name, nnue_path, nnue_sha256) VALUES (1, ?, ?, ?, ?) ON CONFLICT(singleton) DO UPDATE SET path = excluded.path, name = excluded.name, nnue_path = excluded.nnue_path, nnue_sha256 = excluded.nnue_sha256")
        .bind(&path).bind(&name).bind(&nnue_path).bind(&nnue_sha256).execute(&mut *tx).await.map_err(|e| e.to_string())?;
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(EngineConfig {
        path,
        name,
        nnue_path,
        nnue_sha256,
    })
}

fn hash_nnue_file(path: &Path) -> Result<(u64, String), String> {
    if !path.is_absolute()
        || !path
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("nnue"))
    {
        return Err("Seleziona un file NNUE con percorso assoluto.".into());
    }
    let metadata = fs::symlink_metadata(path).map_err(|error| error.to_string())?;
    if !metadata.file_type().is_file() || metadata.file_type().is_symlink() {
        return Err("Il percorso NNUE deve indicare un file regolare.".into());
    }
    let size = metadata.len();
    if size == 0 || size > 1024 * 1024 * 1024 {
        return Err("Dimensione NNUE non valida.".into());
    }
    let mut file = fs::File::open(path).map_err(|error| error.to_string())?;
    let mut digest = Sha256::new();
    let mut buffer = [0u8; 65536];
    loop {
        let count = file.read(&mut buffer).map_err(|error| error.to_string())?;
        if count == 0 {
            break;
        }
        digest.update(&buffer[..count]);
    }
    Ok((size, format!("{:x}", digest.finalize())))
}

async fn hash_nnue(path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || hash_nnue_file(Path::new(&path)).map(|(_, hash)| hash))
        .await
        .map_err(|error| error.to_string())?
}
#[tauri::command]
pub async fn inspect_nnue(path: String) -> Result<String, String> {
    hash_nnue(path).await
}

async fn persist_nnue(pool: &SqlitePool, config: &EngineConfig) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|error| error.to_string())?;
    sqlx::query("UPDATE engine_registry SET nnue_path = ?, nnue_sha256 = ? WHERE path = ?")
        .bind(&config.nnue_path)
        .bind(&config.nnue_sha256)
        .bind(&config.path)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    sqlx::query("UPDATE engine_config SET nnue_path = ?, nnue_sha256 = ? WHERE singleton = 1")
        .bind(&config.nnue_path)
        .bind(&config.nnue_sha256)
        .execute(&mut *tx)
        .await
        .map_err(|error| error.to_string())?;
    tx.commit().await.map_err(|error| error.to_string())
}
#[tauri::command]
pub async fn set_nnue(
    pool: State<'_, SqlitePool>,
    path: String,
    sha256: String,
) -> Result<EngineConfig, String> {
    let expected = sha256.trim().to_ascii_lowercase();
    if expected.len() != 64
        || !expected.bytes().all(|c| c.is_ascii_hexdigit())
        || path.contains(['\n', '\r'])
    {
        return Err("Checksum o percorso NNUE non valido.".into());
    }
    let mut config = config(pool.inner())
        .await?
        .ok_or("Configura prima un motore.")?;
    config.nnue_path = Some(path.clone());
    config.nnue_sha256 = Some(expected.clone());
    let _engine = UciEngine::from_config(&config, 1, 16, 1, false).await?;
    persist_nnue(pool.inner(), &config).await?;
    Ok(config)
}

#[tauri::command]
pub async fn clear_nnue(pool: State<'_, SqlitePool>) -> Result<EngineConfig, String> {
    let mut current = config(pool.inner())
        .await?
        .ok_or_else(|| "Nessun motore configurato.".to_string())?;
    current.nnue_path = None;
    current.nnue_sha256 = None;
    persist_nnue(pool.inner(), &current).await?;
    Ok(current)
}

pub struct UciEngine {
    child: Child,
    input: ChildStdin,
    output: Lines<BufReader<ChildStdout>>,
    pub name: String,
    supports_nnue: bool,
    pub supports_limit_strength: bool,
    pub uci_elo_range: Option<(u32, u32)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineLine {
    pub cp: Option<i32>,
    pub mate: Option<i32>,
    pub depth: u32,
    pub pv: Vec<String>,
}

impl UciEngine {
    pub async fn start(
        path: &Path,
        threads: usize,
        hash: usize,
        multipv: usize,
        background: bool,
    ) -> Result<Self, String> {
        let mut command = Command::new(path);
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x08000000 | if background { 0x00004000 } else { 0 });
        // Relative NNUE paths are resolved beside the engine.
        if let Some(parent) = path.parent() {
            command.current_dir(parent);
        }
        let mut child = command
            .spawn()
            .map_err(|e| format!("Impossibile avviare il motore: {e}"))?;
        let input = child.stdin.take().ok_or("stdin UCI non disponibile.")?;
        let output = child.stdout.take().ok_or("stdout UCI non disponibile.")?;
        let mut engine = Self {
            child,
            input,
            output: BufReader::new(output).lines(),
            name: String::new(),
            supports_nnue: false,
            supports_limit_strength: false,
            uci_elo_range: None,
        };
        timeout(Duration::from_secs(15), async {
            engine.send("uci").await?;
            loop {
                let line = engine.line().await?;
                if let Some(name) = line.strip_prefix("id name ") {
                    engine.name = name.trim().to_owned();
                }
                if line.starts_with("option name EvalFile type ") {
                    engine.supports_nnue = true;
                }
                if line.starts_with("option name UCI_LimitStrength type ") {
                    engine.supports_limit_strength = true;
                }
                if line.starts_with("option name UCI_Elo type ") {
                    engine.uci_elo_range = parse_spin_range(&line);
                }
                if line == "uciok" {
                    break;
                }
            }
            engine
                .send(&format!("setoption name Threads value {threads}"))
                .await?;
            engine
                .send(&format!("setoption name Hash value {hash}"))
                .await?;
            engine
                .send(&format!("setoption name MultiPV value {multipv}"))
                .await?;
            engine.send("isready").await?;
            loop {
                if engine.line().await? == "readyok" {
                    break;
                }
            }
            Ok::<(), String>(())
        })
        .await
        .map_err(|_| "Il motore non risponde al protocollo UCI.".to_string())??;
        if engine.name.is_empty() {
            engine.name = "Motore UCI".into();
        }
        Ok(engine)
    }

    pub async fn from_config(
        config: &EngineConfig,
        threads: usize,
        hash: usize,
        multipv: usize,
        background: bool,
    ) -> Result<Self, String> {
        let mut engine =
            Self::start(Path::new(&config.path), threads, hash, multipv, background).await?;
        if let (Some(path), Some(expected)) = (&config.nnue_path, &config.nnue_sha256) {
            if !engine.supports_nnue {
                return Err("Il motore non supporta l'opzione EvalFile.".into());
            }
            let actual = hash_nnue(path.clone()).await?;
            if &actual != expected {
                return Err("Il checksum del file NNUE è cambiato.".into());
            }
            engine
                .send(&format!("setoption name EvalFile value {path}"))
                .await?;
            engine.send("isready").await?;
            timeout(Duration::from_secs(30), async {
                loop {
                    if engine.line().await? == "readyok" {
                        return Ok::<(), String>(());
                    }
                }
            })
            .await
            .map_err(|_| "Il motore non ha caricato il file NNUE.".to_string())??;
        }
        Ok(engine)
    }

    pub async fn export_network(&mut self) -> Result<(), String> {
        if !self.supports_nnue {
            return Ok(());
        }
        self.send("export_net").await?;
        self.send("isready").await?;
        timeout(Duration::from_secs(60), async {
            loop {
                if self.line().await? == "readyok" {
                    return Ok::<(), String>(());
                }
            }
        })
        .await
        .map_err(|_| "Il motore non ha terminato l'esportazione della rete NNUE.".to_string())??;
        Ok(())
    }

    pub async fn set_strength(&mut self, elo: Option<u32>) -> Result<(), String> {
        if !self.supports_limit_strength {
            return Ok(());
        }
        match elo {
            Some(target) => {
                self.send("setoption name UCI_LimitStrength value true")
                    .await?;
                let clamped = match self.uci_elo_range {
                    Some((min, max)) => target.clamp(min, max),
                    None => target,
                };
                self.send(&format!("setoption name UCI_Elo value {clamped}"))
                    .await?;
            }
            None => {
                self.send("setoption name UCI_LimitStrength value false")
                    .await?;
            }
        }
        self.send("isready").await?;
        timeout(Duration::from_secs(10), async {
            loop {
                if self.line().await? == "readyok" {
                    return Ok::<(), String>(());
                }
            }
        })
        .await
        .map_err(|_| "Il motore non risponde dopo la configurazione Elo.".to_string())??;
        Ok(())
    }
    async fn send(&mut self, command: &str) -> Result<(), String> {
        self.input
            .write_all(format!("{command}\n").as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        self.input.flush().await.map_err(|e| e.to_string())
    }
    async fn line(&mut self) -> Result<String, String> {
        self.output
            .next_line()
            .await
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "Il motore ha chiuso la connessione UCI.".into())
    }

    pub async fn search(
        &mut self,
        fen: &str,
        depth: u32,
        cancel: &mut watch::Receiver<bool>,
    ) -> Result<Vec<EngineLine>, String> {
        self.search_with_limit(fen, depth, None, cancel).await
    }

    pub async fn search_with_limit(
        &mut self,
        fen: &str,
        depth: u32,
        movetime: Option<u64>,
        cancel: &mut watch::Receiver<bool>,
    ) -> Result<Vec<EngineLine>, String> {
        if *cancel.borrow() {
            return Err("Analisi annullata.".into());
        }
        self.send(&format!("position fen {fen}")).await?;
        let go = movetime
            .map(|ms| format!("go movetime {ms}"))
            .unwrap_or_else(|| format!("go depth {depth}"));
        self.send(&go).await?;
        let white_to_move = fen.split_whitespace().nth(1) == Some("w");
        let result = timeout(Duration::from_secs(180), async {
            let mut lines: BTreeMap<usize, EngineLine> = BTreeMap::new();
            loop {
                if *cancel.borrow() {
                    let _ = self.send("stop").await;
                    return Err("Analisi annullata.".into());
                }
                let line = tokio::select! {
                    changed = cancel.changed() => {
                        let _ = changed;
                        if *cancel.borrow() {
                            let _ = self.send("stop").await;
                            return Err("Analisi annullata.".into());
                        }
                        continue;
                    }
                    line = self.line() => line?,
                };
                if line.starts_with("bestmove ") {
                    break;
                }
                if let Some((index, info)) = parse_info(&line, white_to_move) {
                    if lines.get(&index).is_none_or(|old| info.depth >= old.depth) {
                        lines.insert(index, info);
                    }
                }
            }
            Ok::<_, String>(lines.into_values().collect::<Vec<_>>())
        })
        .await;
        match result {
            Ok(inner) => inner,
            Err(_) => {
                let _ = self.send("stop").await;
                Err("Tempo massimo per la posizione superato.".to_string())
            }
        }
    }
}

impl Drop for UciEngine {
    fn drop(&mut self) {
        let _ = self.child.start_kill();
    }
}

fn parse_spin_range(line: &str) -> Option<(u32, u32)> {
    let words: Vec<_> = line.split_whitespace().collect();
    let min = words
        .iter()
        .position(|w| *w == "min")
        .and_then(|i| words.get(i + 1))
        .and_then(|v| v.parse().ok())?;
    let max = words
        .iter()
        .position(|w| *w == "max")
        .and_then(|i| words.get(i + 1))
        .and_then(|v| v.parse().ok())?;
    Some((min, max))
}

fn parse_info(line: &str, white: bool) -> Option<(usize, EngineLine)> {
    let words: Vec<_> = line.split_whitespace().collect();
    if words.first() != Some(&"info")
        || words.contains(&"lowerbound")
        || words.contains(&"upperbound")
    {
        return None;
    }
    let value = |key: &str| {
        words
            .iter()
            .position(|w| *w == key)
            .and_then(|i| words.get(i + 1))
            .copied()
    };
    let depth = value("depth")?.parse().ok()?;
    let index = value("multipv").and_then(|v| v.parse().ok()).unwrap_or(1);
    let score_at = words.iter().position(|w| *w == "score")?;
    let kind = *words.get(score_at + 1)?;
    let score: i32 = words.get(score_at + 2)?.parse().ok()?;
    let score = if white { score } else { -score };
    let (cp, mate) = match kind {
        "cp" => (Some(score), None),
        "mate" => (None, Some(score)),
        _ => return None,
    };
    let pv = words
        .iter()
        .position(|w| *w == "pv")
        .map(|i| words[i + 1..].iter().map(|s| s.to_string()).collect())
        .unwrap_or_default();
    Some((
        index,
        EngineLine {
            cp,
            mate,
            depth,
            pv,
        },
    ))
}

#[tauri::command]
pub async fn set_engine(pool: State<'_, SqlitePool>, path: String) -> Result<EngineConfig, String> {
    let path = PathBuf::from(path.trim())
        .canonicalize()
        .map_err(|e| format!("Percorso motore non valido: {e}"))?;
    if !path.is_file() {
        return Err("Seleziona un eseguibile UCI.".into());
    }
    let engine = UciEngine::start(&path, 1, 16, 1, false).await?;
    save_config(pool.inner(), &path, engine.name.clone(), None).await
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<Asset>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
    digest: Option<String>,
}

fn valid_tag(tag: &str) -> bool {
    !tag.is_empty()
        && tag.len() <= 64
        && tag
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'.' | b'-'))
}

fn windows_asset(release: &Release) -> Option<&Asset> {
    [
        "stockfish-windows-x86-64-universal.zip",
        "stockfish-windows-x86-64.zip",
    ]
    .iter()
    .find_map(|name| {
        release.assets.iter().find(|asset| {
            asset.name == *name
                && asset
                    .digest
                    .as_deref()
                    .is_some_and(|d| d.starts_with("sha256:"))
        })
    })
}

#[tauri::command]
pub async fn stockfish_versions() -> Result<Vec<String>, String> {
    let releases: Vec<Release> = reqwest::Client::builder()
        .user_agent(concat!("ChessLab/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?
        .get("https://api.github.com/repos/official-stockfish/Stockfish/releases?per_page=30")
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    Ok(releases
        .into_iter()
        .filter(|r| {
            !r.draft && !r.prerelease && valid_tag(&r.tag_name) && windows_asset(r).is_some()
        })
        .map(|r| r.tag_name)
        .collect())
}

#[tauri::command]
pub async fn install_stockfish(
    app: AppHandle,
    pool: State<'_, SqlitePool>,
    state: State<'_, InstallState>,
    version: Option<String>,
) -> Result<EngineConfig, String> {
    if state
        .0
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("Installazione già in corso.".into());
    }
    let _guard = InstallGuard(&state.0);
    let http = reqwest::Client::builder()
        .user_agent(concat!("ChessLab/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?;
    let endpoint = match version {
        Some(tag) if valid_tag(&tag) => {
            format!("https://api.github.com/repos/official-stockfish/Stockfish/releases/tags/{tag}")
        }
        Some(_) => return Err("Versione Stockfish non valida.".into()),
        None => "https://api.github.com/repos/official-stockfish/Stockfish/releases/latest".into(),
    };
    let release: Release = http
        .get(endpoint)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    if !valid_tag(&release.tag_name) || release.draft || release.prerelease {
        return Err("Versione Stockfish non valida.".into());
    }
    let asset =
        windows_asset(&release).ok_or("Pacchetto Windows x64 verificabile non disponibile.")?;
    let expected = asset
        .digest
        .clone()
        .and_then(|d| d.strip_prefix("sha256:").map(str::to_owned))
        .ok_or("Digest SHA-256 non disponibile per questa release.")?;
    if !asset
        .browser_download_url
        .starts_with("https://github.com/official-stockfish/Stockfish/releases/download/")
    {
        return Err("Origine del pacchetto non valida.".into());
    }
    let response = http
        .get(&asset.browser_download_url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    if response.content_length().unwrap_or(0) > 160 * 1024 * 1024 {
        return Err("Pacchetto troppo grande.".into());
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 160 * 1024 * 1024
        || format!("{:x}", Sha256::digest(&bytes)) != expected.to_ascii_lowercase()
    {
        return Err("Verifica SHA-256 del pacchetto fallita.".into());
    }
    let base = crate::database_path(&app)
        .map_err(|e| e.to_string())?
        .parent()
        .ok_or("Cartella dati non disponibile.")?
        .join("engines");
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let destination = base.join(format!("{}-{stamp}", release.tag_name));
    let path = tokio::task::spawn_blocking(move || extract_engine(&bytes, &destination))
        .await
        .map_err(|e| e.to_string())??;
    let mut engine = UciEngine::start(&path, 1, 16, 1, false).await?;
    if engine.supports_nnue {
        engine.export_network().await?;
    }
    let engine_name = engine.name.clone();
    drop(engine);
    let mut installed =
        save_config(pool.inner(), &path, engine_name, Some(&release.tag_name)).await?;
    let network_root = path
        .parent()
        .ok_or("Cartella del motore non disponibile.")?
        .to_path_buf();
    let networks = tokio::task::spawn_blocking(move || scan_nnue_files(network_root))
        .await
        .map_err(|error| error.to_string())??;
    if let Some(network) = networks
        .into_iter()
        .max_by_key(|network| network.size_bytes)
    {
        installed.nnue_path = Some(network.path);
        installed.nnue_sha256 = Some(network.sha256);
        let _verified_engine = UciEngine::from_config(&installed, 1, 16, 1, false).await?;
    } else {
        installed.nnue_path = None;
        installed.nnue_sha256 = None;
    }
    persist_nnue(pool.inner(), &installed).await?;
    Ok(installed)
}

fn extract_engine(bytes: &[u8], destination: &Path) -> Result<PathBuf, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|e| e.to_string())?;
    fs::create_dir_all(destination).map_err(|e| e.to_string())?;
    let mut executable = None;
    let mut total = 0u64;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let relative = entry
            .enclosed_name()
            .ok_or("Percorso ZIP non sicuro.")?
            .to_owned();
        if entry
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("Collegamento simbolico non consentito nel pacchetto.".into());
        }
        total = total
            .checked_add(entry.size())
            .ok_or("Pacchetto troppo grande.")?;
        if total > 500 * 1024 * 1024 {
            return Err("Pacchetto decompresso troppo grande.".into());
        }
        let target = destination.join(relative);
        if entry.is_dir() {
            fs::create_dir_all(&target).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut file = fs::File::create(&target).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry.by_ref().take(500 * 1024 * 1024 + 1), &mut file)
            .map_err(|e| e.to_string())?;
        let name = target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if name.starts_with("stockfish") && name.ends_with(".exe") {
            executable = Some(target);
        }
    }
    executable.ok_or_else(|| "Eseguibile Stockfish non trovato nel pacchetto.".into())
}

#[cfg(test)]
mod tests {
    use super::{
        Asset, Release, UciEngine, parse_info, save_config, scan_nnue_files, valid_tag,
        windows_asset,
    };
    use sha2::{Digest, Sha256};
    use std::{
        fs,
        path::Path,
        time::{SystemTime, UNIX_EPOCH},
    };
    #[test]
    fn installed_nnue_options_are_sorted_by_size_and_hashed() {
        let root = std::env::temp_dir().join(format!(
            "chesslab-nnue-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("small.nnue"), b"small network").unwrap();
        fs::write(root.join("large.nnue"), b"larger neural network").unwrap();
        fs::write(root.join("ignored.txt"), b"not a network").unwrap();

        let networks = scan_nnue_files(root.clone()).unwrap();
        assert_eq!(networks.len(), 2);
        assert_eq!(networks[0].name, "large.nnue");
        assert!(networks[0].size_bytes > networks[1].size_bytes);
        assert_eq!(networks[1].name, "small.nnue");
        assert_eq!(
            networks[1].sha256,
            format!("{:x}", Sha256::digest(b"small network"))
        );

        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn only_verifiable_windows_releases_are_offered() {
        assert!(valid_tag("sf_17.1"));
        assert!(!valid_tag("../other"));
        let release = Release {
            tag_name: "sf_17.1".into(),
            draft: false,
            prerelease: false,
            assets: vec![Asset {
                name: "stockfish-windows-x86-64-universal.zip".into(),
                browser_download_url: String::new(),
                digest: None,
            }],
        };
        assert!(windows_asset(&release).is_none());
    }

    #[tokio::test]
    async fn switching_engines_preserves_network_settings() {
        let pool = sqlx::SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        let first = std::path::Path::new("first.exe");
        let second = std::path::Path::new("second.exe");
        save_config(&pool, first, "First".into(), Some("sf_17"))
            .await
            .unwrap();
        sqlx::query("UPDATE engine_config SET nnue_path = 'network.nnue', nnue_sha256 = 'abc' WHERE singleton = 1")
            .execute(&pool).await.unwrap();
        save_config(&pool, second, "Second".into(), None)
            .await
            .unwrap();
        let restored = save_config(&pool, first, "First".into(), None)
            .await
            .unwrap();
        assert_eq!(restored.nnue_path.as_deref(), Some("network.nnue"));
        assert_eq!(restored.nnue_sha256.as_deref(), Some("abc"));
        pool.close().await;
    }
    #[test]
    fn uci_scores_are_white_relative() {
        let (_, line) =
            parse_info("info depth 12 multipv 1 score cp 35 pv e7e5 g1f3", false).unwrap();
        assert_eq!(line.cp, Some(-35));
        assert_eq!(line.pv[0], "e7e5");
        assert!(parse_info("info depth 12 score cp 20 lowerbound pv e2e4", true).is_none());
    }

    #[tokio::test]
    #[ignore = "Requires STOCKFISH_TEST_PATH pointing to an official Stockfish executable"]
    async fn stockfish_exports_embedded_network() {
        let path = std::env::var("STOCKFISH_TEST_PATH").expect("STOCKFISH_TEST_PATH");
        let engine_path = Path::new(&path);
        let mut engine = UciEngine::start(engine_path, 1, 16, 1, false)
            .await
            .unwrap();
        assert!(engine.supports_nnue);
        engine.export_network().await.unwrap();
        let networks = scan_nnue_files(engine_path.parent().unwrap().to_path_buf()).unwrap();
        assert!(!networks.is_empty());
    }
    #[tokio::test]
    #[ignore = "Requires STOCKFISH_TEST_PATH pointing to a trusted UCI executable"]
    async fn stockfish_real_search() {
        let path = std::env::var("STOCKFISH_TEST_PATH").expect("STOCKFISH_TEST_PATH");
        let mut engine = UciEngine::start(std::path::Path::new(&path), 1, 16, 2, false)
            .await
            .unwrap();
        let (_tx, mut rx) = tokio::sync::watch::channel(false);
        let lines = engine
            .search(
                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
                8,
                &mut rx,
            )
            .await
            .unwrap();
        assert_eq!(lines.len(), 2);
        assert!(lines[0].cp.is_some());
        assert!(!lines[0].pv.is_empty());
        let terminal = engine
            .search("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1", 8, &mut rx)
            .await
            .unwrap();
        assert!(terminal.first().is_some_and(|line| line.mate.is_some()));
    }
}
