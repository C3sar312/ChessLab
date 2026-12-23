use crate::accounts::{ActiveProfile, Profile};
use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use rand::RngCore;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{process::Command, sync::Mutex, time::Duration};
use tauri::State;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    time::timeout,
};

#[derive(Default)]
pub struct OnlineSession(pub Mutex<Option<String>>);

#[tauri::command]
pub fn clear_online_session(
    session: State<'_, OnlineSession>,
    active: State<'_, ActiveProfile>,
) -> Result<(), String> {
    *session.0.lock().map_err(|e| e.to_string())? = None;
    *active.0.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("ChessLab/0.1 (desktop chess analysis)")
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())
}

fn random_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

#[derive(Deserialize)]
struct LichessUser {
    id: String,
    username: String,
}
#[derive(Deserialize)]
struct Token {
    access_token: String,
}
#[derive(Deserialize)]
struct ChessUser {
    username: String,
    avatar: Option<String>,
}

#[derive(Deserialize)]
struct LichessPlayerUser {
    name: String,
}

#[derive(Deserialize)]
struct LichessPlayer {
    user: Option<LichessPlayerUser>,
}

#[derive(Deserialize)]
struct LichessPlayers {
    white: LichessPlayer,
    black: LichessPlayer,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LichessExport {
    id: String,
    created_at: i64,
    speed: String,
    players: LichessPlayers,
    winner: Option<String>,
    status: String,
    pgn: Option<String>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LichessGame {
    id: String,
    created_at: i64,
    speed: String,
    white: String,
    black: String,
    result: String,
    pgn: String,
}

fn parse_lichess_games(body: &str) -> Result<Vec<LichessGame>, String> {
    body.lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| {
            let game: LichessExport = serde_json::from_str(line)
                .map_err(|e| format!("Risposta Lichess non valida: {e}"))?;
            let pgn = game
                .pgn
                .filter(|p| !p.trim().is_empty())
                .ok_or_else(|| "Lichess non ha restituito il PGN della partita.".to_string())?;
            let name = |player: LichessPlayer| {
                player
                    .user
                    .map(|u| u.name)
                    .unwrap_or_else(|| "Anonimo".into())
            };
            let result = match game.winner.as_deref() {
                Some("white") => "1-0",
                Some("black") => "0-1",
                _ if game.status == "draw" || game.status == "stalemate" => "1/2-1/2",
                _ => "*",
            };
            Ok(LichessGame {
                id: game.id,
                created_at: game.created_at,
                speed: game.speed,
                white: name(game.players.white),
                black: name(game.players.black),
                result: result.into(),
                pgn,
            })
        })
        .collect()
}

#[tauri::command]
pub async fn lichess_games(
    session: State<'_, OnlineSession>,
    active: State<'_, ActiveProfile>,
    username: String,
) -> Result<Vec<LichessGame>, String> {
    if !valid_name(&username)
        || active.key()? != format!("lichess:{}", username.to_ascii_lowercase())
    {
        return Err("Accedi al profilo Lichess corrispondente.".into());
    }
    let token = session
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or("Sessione Lichess scaduta. Accedi nuovamente.")?;
    let response = client()?
        .get(format!("https://lichess.org/api/games/user/{username}"))
        .bearer_auth(token)
        .header("Accept", "application/x-ndjson")
        .query(&[("max", "50"), ("pgnInJson", "true"), ("opening", "true")])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err("Lichess ha limitato le richieste. Attendi almeno un minuto e riprova.".into());
    }
    let body = response
        .error_for_status()
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    parse_lichess_games(&body)
}

#[tauri::command]
pub async fn login_lichess(
    session: State<'_, OnlineSession>,
    active: State<'_, ActiveProfile>,
) -> Result<Profile, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}/callback");
    let verifier = random_token();
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state = random_token();
    let mut url = reqwest::Url::parse("https://lichess.org/oauth").map_err(|e| e.to_string())?;
    url.query_pairs_mut().extend_pairs([
        ("response_type", "code"),
        ("client_id", "chesslab-desktop"),
        ("redirect_uri", &redirect),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
        ("state", &state),
    ]);
    Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url.as_str()])
        .spawn()
        .map_err(|e| format!("Impossibile aprire il browser: {e}"))?;
    let code = timeout(Duration::from_secs(180), async {
        loop {
            let (mut stream, _) = listener.accept().await.map_err(|e| e.to_string())?;
            let mut buffer = [0u8; 8192];
            let count = timeout(Duration::from_secs(5), stream.read(&mut buffer)).await
                .map_err(|_| "Richiesta di callback scaduta".to_string())?.map_err(|e| e.to_string())?;
            let request = String::from_utf8_lossy(&buffer[..count]);
            let path = request.lines().next().and_then(|line| line.split_whitespace().nth(1)).unwrap_or("");
            let parsed = reqwest::Url::parse(&format!("http://127.0.0.1{path}")).map_err(|e| e.to_string())?;
            let params: std::collections::HashMap<_, _> = parsed.query_pairs().into_owned().collect();
            if parsed.path() != "/callback" || params.get("state") != Some(&state) {
                let _ = stream.write_all(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\nInvalid callback").await;
                continue;
            }
            let body = b"HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\nChessLab: puoi chiudere questa finestra.";
            let _ = stream.write_all(body).await;
            break params.get("code").cloned().ok_or_else(|| "Accesso annullato.".to_string());
        }
    }).await.map_err(|_| "Accesso Lichess scaduto.".to_string())??;
    let http = client()?;
    let token: Token = http
        .post("https://lichess.org/api/token")
        .form(&[
            ("grant_type", "authorization_code"),
            ("code", &code),
            ("code_verifier", &verifier),
            ("redirect_uri", &redirect),
            ("client_id", "chesslab-desktop"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let user: LichessUser = http
        .get("https://lichess.org/api/account")
        .bearer_auth(&token.access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    *session.0.lock().map_err(|e| e.to_string())? = Some(token.access_token);
    active.set(format!("lichess:{}", user.id))?;
    Ok(Profile {
        id: user.id,
        username: user.username,
        provider: "lichess".into(),
        avatar: None,
    })
}

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 40
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

#[tauri::command]
pub async fn chesscom_profile(
    active: State<'_, ActiveProfile>,
    username: String,
) -> Result<Profile, String> {
    let username = username.trim();
    if !valid_name(username) {
        return Err("Nome Chess.com non valido.".into());
    }
    let user: ChessUser = client()?
        .get(format!("https://api.chess.com/pub/player/{username}"))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let mut avatar = None;
    if let Some(url) = user.avatar.and_then(|s| reqwest::Url::parse(&s).ok()) {
        if url.scheme() == "https" && url.host_str() == Some("images.chesscomfiles.com") {
            if let Ok(response) = client()?.get(url).send().await {
                if response.content_length().unwrap_or(0) <= 2_000_000 {
                    if let Ok(bytes) = response.bytes().await {
                        if bytes.len() <= 2_000_000 {
                            avatar =
                                Some(format!("data:image/png;base64,{}", STANDARD.encode(bytes)));
                        }
                    }
                }
            }
        }
    }
    active.set(format!("chesscom-public:{}", user.username))?;
    Ok(Profile {
        id: user.username.clone(),
        username: user.username,
        provider: "chesscom-public".into(),
        avatar,
    })
}

#[tauri::command]
pub async fn online_pgn(
    session: State<'_, OnlineSession>,
    provider: String,
    username: String,
    month: Option<String>,
) -> Result<String, String> {
    if !valid_name(&username) {
        return Err("Nome utente non valido.".into());
    }
    let http = client()?;
    match provider.as_str() {
        "lichess" => {
            let token = session.0.lock().map_err(|e| e.to_string())?.clone();
            let mut request = http
                .get(format!("https://lichess.org/api/games/user/{username}"))
                .header("Accept", "application/x-chess-pgn")
                .query(&[("max", "50")]);
            if let Some(token) = token {
                request = request.bearer_auth(token);
            }
            request
                .send()
                .await
                .map_err(|e| e.to_string())?
                .error_for_status()
                .map_err(|e| e.to_string())?
                .text()
                .await
                .map_err(|e| e.to_string())
        }
        "chesscom-public" => {
            let month = month.ok_or("Seleziona un mese.")?;
            if month.len() != 7
                || !month.bytes().enumerate().all(|(i, c)| {
                    if i == 4 {
                        c == b'/'
                    } else {
                        c.is_ascii_digit()
                    }
                })
            {
                return Err("Mese non valido.".into());
            }
            #[derive(Deserialize)]
            struct Archive {
                games: Vec<ArchivedGame>,
            }
            #[derive(Deserialize)]
            struct ArchivedGame {
                pgn: String,
            }
            let archive: Archive = http
                .get(format!(
                    "https://api.chess.com/pub/player/{username}/games/{month}"
                ))
                .send()
                .await
                .map_err(|e| e.to_string())?
                .error_for_status()
                .map_err(|e| e.to_string())?
                .json()
                .await
                .map_err(|e| e.to_string())?;
            Ok(archive
                .games
                .into_iter()
                .map(|g| g.pgn)
                .collect::<Vec<_>>()
                .join("\n\n"))
        }
        _ => Err("Servizio non supportato.".into()),
    }
}

#[tauri::command]
pub async fn chesscom_months(username: String) -> Result<Vec<String>, String> {
    if !valid_name(&username) {
        return Err("Nome Chess.com non valido.".into());
    }
    #[derive(Deserialize)]
    struct Archives {
        archives: Vec<String>,
    }
    let data: Archives = client()?
        .get(format!(
            "https://api.chess.com/pub/player/{username}/games/archives"
        ))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    Ok(data
        .archives
        .iter()
        .rev()
        .filter_map(|s| {
            let parts: Vec<_> = s.split('/').collect();
            if parts.len() >= 2 {
                Some(format!(
                    "{}/{}",
                    parts[parts.len() - 2],
                    parts[parts.len() - 1]
                ))
            } else {
                None
            }
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::parse_lichess_games;

    #[test]
    fn parses_lichess_export_and_handles_anonymous_players() {
        let body = r#"{"id":"abc12345","createdAt":1700000000000,"speed":"blitz","status":"mate","winner":"white","players":{"white":{"user":{"id":"alice","name":"Alice"}},"black":{}},"pgn":"1. e4 e5 1-0"}"#;
        let games = parse_lichess_games(body).unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].white, "Alice");
        assert_eq!(games[0].black, "Anonimo");
        assert_eq!(games[0].result, "1-0");
        assert!(parse_lichess_games("{invalid}").is_err());
    }
}
