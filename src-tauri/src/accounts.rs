use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use rand::rngs::OsRng;
use serde::Serialize;
use sqlx::SqlitePool;
use std::sync::Mutex;
use tauri::State;

#[derive(Default)]
pub struct ActiveProfile(pub Mutex<Option<String>>);

impl ActiveProfile {
    pub fn set(&self, key: String) -> Result<(), String> {
        *self.0.lock().map_err(|e| e.to_string())? = Some(key);
        Ok(())
    }
    pub fn key(&self) -> Result<String, String> {
        self.0
            .lock()
            .map_err(|e| e.to_string())?
            .clone()
            .ok_or_else(|| "Accedi a un profilo.".into())
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub username: String,
    pub provider: String,
    pub avatar: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedProfile {
    pub profile: Profile,
    pub recovery_code: String,
}

fn hash(value: &str) -> Result<String, String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(value.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| e.to_string())
}

fn verify(value: &str, hash: &str) -> bool {
    PasswordHash::new(hash).ok().is_some_and(|parsed| {
        Argon2::default()
            .verify_password(value.as_bytes(), &parsed)
            .is_ok()
    })
}

fn local_profile(id: i64, username: String) -> Profile {
    Profile {
        id: id.to_string(),
        username,
        provider: "local".into(),
        avatar: None,
    }
}

#[tauri::command]
pub async fn create_profile(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    username: String,
    password: String,
) -> Result<CreatedProfile, String> {
    let username = username.trim().to_owned();
    if !(3..=32).contains(&username.chars().count())
        || password.chars().count() < 10
        || password.len() > 1024
    {
        return Err("Nome da 3 a 32 caratteri e password di almeno 10 caratteri.".into());
    }
    let code = format!(
        "{:08X}-{:08X}-{:08X}",
        rand::random::<u32>(),
        rand::random::<u32>(),
        rand::random::<u32>()
    );
    let password_hash = hash(&password)?;
    let recovery_hash = hash(&code)?;
    let id = sqlx::query_scalar::<_, i64>(
        "INSERT INTO accounts(username,password_hash,recovery_hash) VALUES(?,?,?) RETURNING id",
    )
    .bind(&username)
    .bind(password_hash)
    .bind(recovery_hash)
    .fetch_one(pool.inner())
    .await
    .map_err(|e| {
        if e.to_string().contains("UNIQUE") {
            "Nome profilo già esistente.".into()
        } else {
            e.to_string()
        }
    })?;
    active.set(format!("local:{id}"))?;
    Ok(CreatedProfile {
        profile: local_profile(id, username),
        recovery_code: code,
    })
}

#[tauri::command]
pub async fn login_profile(
    pool: State<'_, SqlitePool>,
    active: State<'_, ActiveProfile>,
    username: String,
    password: String,
) -> Result<Profile, String> {
    let row = sqlx::query_as::<_, (i64, String, String)>(
        "SELECT id,username,password_hash FROM accounts WHERE username=? COLLATE NOCASE",
    )
    .bind(username.trim())
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;
    match row {
        Some((id, name, stored)) if verify(&password, &stored) => {
            active.set(format!("local:{id}"))?;
            Ok(local_profile(id, name))
        }
        _ => Err("Nome o password non validi.".into()),
    }
}

#[tauri::command]
pub fn guest_profile(active: State<'_, ActiveProfile>) -> Result<Profile, String> {
    active.set("guest".into())?;
    Ok(Profile {
        id: "guest".into(),
        username: "Guest".into(),
        provider: "guest".into(),
        avatar: None,
    })
}

#[tauri::command]
pub async fn recover_profile(
    pool: State<'_, SqlitePool>,
    username: String,
    code: String,
    password: String,
) -> Result<(), String> {
    if password.chars().count() < 10 || password.len() > 1024 {
        return Err("La password deve avere almeno 10 caratteri.".into());
    }
    let row = sqlx::query_as::<_, (i64, String)>(
        "SELECT id,recovery_hash FROM accounts WHERE username=? COLLATE NOCASE",
    )
    .bind(username.trim())
    .fetch_optional(pool.inner())
    .await
    .map_err(|e| e.to_string())?;
    let Some((id, stored)) = row else {
        return Err("Codice o profilo non valido.".into());
    };
    if !verify(code.trim(), &stored) {
        return Err("Codice o profilo non valido.".into());
    }
    sqlx::query("UPDATE accounts SET password_hash=? WHERE id=?")
        .bind(hash(&password)?)
        .bind(id)
        .execute(pool.inner())
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{hash, verify};

    #[test]
    fn password_hash_accepts_only_the_original_secret() {
        let encoded = hash("a sufficiently long password").unwrap();
        assert!(verify("a sufficiently long password", &encoded));
        assert!(!verify("another password", &encoded));
        assert!(!verify("anything", "invalid hash"));
    }

    #[test]
    fn identical_passwords_use_different_salts() {
        assert_ne!(
            hash("same password").unwrap(),
            hash("same password").unwrap()
        );
    }
}
