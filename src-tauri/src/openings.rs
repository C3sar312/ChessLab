use std::{
    collections::{HashMap, HashSet},
    sync::OnceLock,
};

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
                for mv in &game.moves {
                    book.positions.insert(key(&mv.fen_after));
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognizes_opening_positions_and_ignores_move_counters() {
        let book = book();
        let fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
        assert!(book.contains(fen));
        assert!(book.contains(&fen.replace("0 1", "4 3")));
    }
}
