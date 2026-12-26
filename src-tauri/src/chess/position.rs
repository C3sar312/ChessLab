use serde::Serialize;
use shakmaty::{CastlingMode, Chess, EnPassantMode, Position, fen::Fen, san::San, uci::UciMove};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionState {
    pub fen: String,
    pub turn: &'static str,
    pub legal_moves: Vec<String>,
    pub is_check: bool,
    pub is_checkmate: bool,
    pub is_stalemate: bool,
    pub is_insufficient_material: bool,
    pub is_game_over: bool,
}

pub(crate) fn parse_position(fen: &str) -> Result<Chess, String> {
    Fen::from_ascii(fen.as_bytes())
        .map_err(|error| format!("FEN non valido: {error}"))?
        .into_position(CastlingMode::Standard)
        .map_err(|error| format!("Posizione non valida: {error}"))
}

pub fn state(position: &Chess) -> PositionState {
    PositionState {
        fen: Fen::from_position(position, EnPassantMode::Legal).to_string(),
        turn: crate::chess::pgn::color_name(position.turn()),
        legal_moves: position
            .legal_moves()
            .iter()
            .map(|chess_move| chess_move.to_uci(CastlingMode::Standard).to_string())
            .collect(),
        is_check: position.is_check(),
        is_checkmate: position.is_checkmate(),
        is_stalemate: position.is_stalemate(),
        is_insufficient_material: position.is_insufficient_material(),
        is_game_over: position.is_game_over(),
    }
}

#[tauri::command]
pub fn position_state(fen: Option<String>) -> Result<PositionState, String> {
    match fen {
        Some(fen) => Ok(state(&parse_position(&fen)?)),
        None => Ok(state(&Chess::default())),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayedMove {
    pub san: String,
    pub position: PositionState,
}

#[tauri::command]
pub fn play_uci_move(fen: String, uci: String) -> Result<PlayedMove, String> {
    let mut position = parse_position(&fen)?;
    let uci_move = uci
        .parse::<UciMove>()
        .map_err(|error| format!("Mossa UCI non valida: {error}"))?;
    let chess_move = uci_move
        .to_move(&position)
        .map_err(|error| format!("Mossa non legale: {error}"))?;
    let san = San::from_move(&position, chess_move).to_string();
    position.play_unchecked(chess_move);
    Ok(PlayedMove {
        san,
        position: state(&position),
    })
}
