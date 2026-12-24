use std::{
    collections::{HashMap, HashSet},
    sync::OnceLock,
};

use serde::Serialize;
use shakmaty::{CastlingMode, EnPassantMode, Position, fen::Fen, san::San};

use crate::chess::pgn::parse_games;

const DATA: [&str; 5] = [
    include_str!("../data/openings/a.tsv"),
    include_str!("../data/openings/b.tsv"),
    include_str!("../data/openings/c.tsv"),
    include_str!("../data/openings/d.tsv"),
    include_str!("../data/openings/e.tsv"),
];

#[derive(Default)]
pub struct Book {
    positions: HashSet<String>,
    names: HashMap<String, String>,
    next: HashMap<String, HashMap<String, OpeningEdge>>,
}

#[derive(Default)]
struct OpeningEdge {
    san: String,
    destination: String,
    paths: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpeningChoice {
    pub uci: String,
    pub san: String,
    pub opening: Option<String>,
    pub paths: usize,
}

fn key(fen: &str) -> String {
    fen.split_whitespace().take(4).collect::<Vec<_>>().join(" ")
}

impl Book {
    pub fn contains(&self, fen: &str) -> bool {
        self.positions.contains(&key(fen))
    }
    pub fn name(&self, fen: &str) -> Option<&str> {
        self.names.get(&key(fen)).map(String::as_str)
    }
    pub fn moves_from(&self, fen: &str) -> Vec<OpeningChoice> {
        let Some(edges) = self.next.get(&key(fen)) else {
            return Vec::new();
        };
        let mut choices: Vec<_> = edges
            .iter()
            .map(|(uci, edge)| OpeningChoice {
                uci: uci.clone(),
                san: edge.san.clone(),
                opening: self.names.get(&edge.destination).cloned(),
                paths: edge.paths,
            })
            .collect();
        choices.sort_by(|a, b| b.paths.cmp(&a.paths).then_with(|| a.san.cmp(&b.san)));
        choices
    }
}

pub fn book() -> &'static Book {
    static BOOK: OnceLock<Book> = OnceLock::new();
    BOOK.get_or_init(|| {
        let mut book = Book::default();
        let mut skipped = 0;
        for data in DATA {
            for line in data.lines().skip(1) {
                let mut fields = line.splitn(3, '\t');
                let _eco = fields.next();
                let Some(name) = fields.next() else {
                    skipped += 1;
                    continue;
                };
                let Some(pgn) = fields.next() else {
                    skipped += 1;
                    continue;
                };
                let Ok(games) = parse_games(&format!("{pgn} *")) else {
                    skipped += 1;
                    continue;
                };
                let Some(game) = games.first() else {
                    skipped += 1;
                    continue;
                };
                let mut before = game.starting_fen.clone();
                let mut position = crate::chess::position::parse_position(&before).ok();
                for mv in &game.moves {
                    let before_key = key(&before);
                    book.positions.insert(key(&mv.fen_after));
                    let uci = position.as_mut().and_then(|position| {
                        let chess_move = mv.san.parse::<San>().ok()?.to_move(position).ok()?;
                        let uci = chess_move.to_uci(CastlingMode::Standard).to_string();
                        position.play_unchecked(chess_move);
                        Some(uci)
                    });
                    if let Some(uci) = uci {
                        let edge = book
                            .next
                            .entry(before_key)
                            .or_default()
                            .entry(uci)
                            .or_insert_with(|| OpeningEdge {
                                san: mv.san.clone(),
                                destination: key(&mv.fen_after),
                                paths: 0,
                            });
                        edge.paths += 1;
                    } else {
                        position = None;
                    }
                    before.clone_from(&mv.fen_after);
                }
                if let Some(last) = game.moves.last() {
                    book.names.insert(key(&last.fen_after), name.to_owned());
                }
            }
        }
        if skipped > 0 {
            log::warn!("Voci di apertura non leggibili: {skipped}");
        }
        book
    })
}

#[tauri::command]
pub fn explore_openings(fen: String) -> Result<Vec<OpeningChoice>, String> {
    let position = crate::chess::position::parse_position(&fen)?;
    let fen = Fen::from_position(&position, EnPassantMode::Legal).to_string();
    Ok(book().moves_from(&fen))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognizes_opening_positions_and_ignores_move_counters() {
        let book = book();
        let fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
        assert!(book.contains(fen));
        assert!(book.contains(&fen.replace("0 1", "4 3")));
        assert!(
            book.moves_from(fen)
                .iter()
                .any(|choice| choice.uci == "e7e5")
        );
    }

    #[test]
    fn rejects_invalid_explorer_positions() {
        assert!(explore_openings("not a FEN".into()).is_err());
    }
}
