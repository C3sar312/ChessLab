use std::{collections::BTreeMap, io::Cursor, ops::ControlFlow};

use pgn_reader::{RawTag, Reader, SanPlus, Visitor};
use shakmaty::{CastlingMode, Chess, Color, EnPassantMode, Position, fen::Fen};

#[derive(Clone, Debug)]
pub struct ImportedPly {
    pub ply: usize,
    pub san: String,
    pub fen_after: String,
}

#[derive(Clone, Debug)]
pub struct ParsedGame {
    pub tags: BTreeMap<String, String>,
    pub starting_fen: String,
    pub moves: Vec<ImportedPly>,
    position: Chess,
}

impl ParsedGame {
    fn new() -> Self {
        let position = Chess::default();
        Self {
            tags: BTreeMap::new(),
            starting_fen: Fen::from_position(&position, EnPassantMode::Legal).to_string(),
            moves: Vec::new(),
            position,
        }
    }
}

struct LegalPgnVisitor;

impl Visitor for LegalPgnVisitor {
    type Tags = ParsedGame;
    type Movetext = ParsedGame;
    type Output = Result<ParsedGame, String>;

    fn begin_tags(&mut self) -> ControlFlow<Self::Output, Self::Tags> {
        ControlFlow::Continue(ParsedGame::new())
    }

    fn tag(
        &mut self,
        tags: &mut Self::Tags,
        name: &[u8],
        value: RawTag<'_>,
    ) -> ControlFlow<Self::Output> {
        let name = String::from_utf8_lossy(name).into_owned();
        let value = String::from_utf8_lossy(value.as_bytes()).into_owned();

        if name.eq_ignore_ascii_case("Variant")
            && !value.eq_ignore_ascii_case("standard")
            && !value.eq_ignore_ascii_case("chess")
        {
            return ControlFlow::Break(Err(format!(
                "Variante PGN non supportata: {value}. In questa fase è supportato lo scacchi standard."
            )));
        }

        if name.eq_ignore_ascii_case("FEN") {
            let fen = match Fen::from_ascii(value.as_bytes()) {
                Ok(fen) => fen,
                Err(error) => return ControlFlow::Break(Err(format!("FEN non valido: {error}"))),
            };
            tags.position = match fen.into_position(CastlingMode::Standard) {
                Ok(position) => position,
                Err(error) => {
                    return ControlFlow::Break(Err(format!("Posizione FEN non valida: {error}")));
                }
            };
            tags.starting_fen =
                Fen::from_position(&tags.position, EnPassantMode::Legal).to_string();
        }

        tags.tags.insert(name, value);
        ControlFlow::Continue(())
    }

    fn begin_movetext(&mut self, tags: Self::Tags) -> ControlFlow<Self::Output, Self::Movetext> {
        ControlFlow::Continue(tags)
    }

    fn san(
        &mut self,
        movetext: &mut Self::Movetext,
        san_plus: SanPlus,
    ) -> ControlFlow<Self::Output> {
        let san_text = san_plus.to_string();
        let chess_move = match san_plus.san.to_move(&movetext.position) {
            Ok(chess_move) => chess_move,
            Err(error) => {
                return ControlFlow::Break(Err(format!(
                    "Mossa PGN non legale {}: {error}",
                    san_text
                )));
            }
        };
        movetext.position.play_unchecked(chess_move);
        movetext.moves.push(ImportedPly {
            ply: movetext.moves.len() + 1,
            san: san_text,
            fen_after: Fen::from_position(&movetext.position, EnPassantMode::Legal).to_string(),
        });
        ControlFlow::Continue(())
    }

    fn end_game(&mut self, movetext: Self::Movetext) -> Self::Output {
        Ok(movetext)
    }
}

pub fn parse_games(pgn: &str) -> Result<Vec<ParsedGame>, String> {
    let mut reader = Reader::new(Cursor::new(pgn.as_bytes()));
    let mut games = Vec::new();
    while let Some(game) = reader
        .read_game(&mut LegalPgnVisitor)
        .map_err(|error| format!("Errore di lettura PGN: {error}"))?
    {
        games.push(game?);
    }
    if games.is_empty() {
        return Err("Il file non contiene partite PGN leggibili.".into());
    }
    Ok(games)
}

pub fn color_name(color: Color) -> &'static str {
    match color {
        Color::White => "white",
        Color::Black => "black",
    }
}

#[cfg(test)]
mod tests {
    use super::parse_games;

    #[test]
    fn imports_legal_moves_and_rejects_illegal_san() {
        let games = parse_games("[White \"A\"]\n[Black \"B\"]\n\n1. e4 e5 2. Nf3 Nc6 *").unwrap();
        assert_eq!(games[0].moves.len(), 4);
        assert!(games[0].moves[0].fen_after.contains("4P3"));
        assert!(parse_games("1. e5 *").is_err());
    }
}
