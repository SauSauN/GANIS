//! `.ganix` protégé par mot de passe.
//!
//! Le fichier `.ganix` ordinaire (l'archive ZIP) est chiffré en entier, nom
//! et description du projet compris :
//!
//! ```text
//! « GANIXP »  version (2)  Argon2id : mémoire, passes, fils (3 × 4)
//! sel (16)  nonce (19)  contrôle de la clé (16)
//! puis des blocs de 64 Ko, chacun suivi de son sceau (16)
//! ```
//!
//! - Clé : Argon2id du mot de passe, avec un sel par mot de passe choisi.
//! - Blocs : XChaCha20-Poly1305 en flux (construction STREAM). Chaque bloc
//!   est lié à sa position, à l'en-tête et au fait d'être le dernier : un
//!   fichier coupé, réordonné ou modifié est refusé.
//! - Le contrôle de la clé distingue un mauvais mot de passe d'un fichier
//!   abîmé plus loin.

use super::*;
use crate::security::crypto::{self, KdfParams, SALT_LEN};
use chacha20poly1305::aead::stream::{DecryptorBE32, EncryptorBE32};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use rand::RngCore;
use std::io::BufRead;
use zeroize::Zeroizing;

const MAGIC: &[u8; 6] = b"GANIXP";
const VERSION: u16 = 1;

/// Nonce de XChaCha20 (24) moins le compteur (4) et la marque de fin (1).
const NONCE_LEN: usize = 19;
const TAG_LEN: usize = 16;
const HEADER_LEN: usize = 6 + 2 + 12 + SALT_LEN + NONCE_LEN;
const CHUNK: usize = 64 * 1024;

/// Coût maximal accepté à l'ouverture : un fichier piégé ne doit pas pouvoir
/// réclamer toute la mémoire de l'ordinateur.
const MAX_MEMORY_KIB: u32 = 256 * 1024;
const MAX_ITERATIONS: u32 = 16;
const MAX_PARALLELISM: u32 = 8;

/// Clé tirée d'un mot de passe, avec de quoi la retrouver à l'ouverture.
#[derive(Clone)]
pub struct FileLock {
    pub key: SecretKey,
    /// Sel, en base64.
    pub salt: String,
    pub params: KdfParams,
}

impl FileLock {
    /// Nouvelle clé pour ce mot de passe (calcul long, hors du fil des
    /// commandes).
    pub async fn from_password(password: Zeroizing<String>) -> AppResult<Self> {
        let salt = crypto::generate_salt();
        let params = KdfParams::CURRENT;
        let key = derive(password, salt.clone(), params).await?;

        Ok(Self { key, salt, params })
    }
}

async fn derive(password: Zeroizing<String>, salt: String, params: KdfParams) -> AppResult<SecretKey> {
    tokio::task::spawn_blocking(move || crypto::derive_key(password.as_bytes(), &salt, params))
        .await
        .map_err(|e| AppError::internal(format!("Dérivation interrompue : {e}")))?
}

struct Header {
    bytes: [u8; HEADER_LEN],
    check: [u8; TAG_LEN],
}

impl Header {
    fn new(lock: &FileLock) -> AppResult<Self> {
        let mut bytes = Vec::with_capacity(HEADER_LEN);
        bytes.extend_from_slice(MAGIC);
        bytes.extend_from_slice(&VERSION.to_le_bytes());
        for value in [lock.params.memory_kib, lock.params.iterations, lock.params.parallelism] {
            bytes.extend_from_slice(&value.to_le_bytes());
        }
        bytes.extend_from_slice(&crypto::salt_bytes(&lock.salt)?);
        let mut nonce = [0u8; NONCE_LEN];
        rand::rngs::OsRng.fill_bytes(&mut nonce);
        bytes.extend_from_slice(&nonce);

        let bytes: [u8; HEADER_LEN] =
            bytes.try_into().map_err(|_| AppError::internal("En-tête de protection invalide"))?;
        let mut header = Self { bytes, check: [0; TAG_LEN] };
        header.check = header.expected_check(&lock.key)?;
        Ok(header)
    }

    fn read(reader: &mut impl Read) -> AppResult<Self> {
        let mut bytes = [0u8; HEADER_LEN];
        let mut check = [0u8; TAG_LEN];
        reader
            .read_exact(&mut bytes)
            .and_then(|()| reader.read_exact(&mut check))
            .map_err(|e| damaged(format!("PROTECTED_HEADER : {e}")))?;

        let header = Self { bytes, check };
        if &header.bytes[..6] != MAGIC {
            return Err(not_ganix("PROTECTED_HEADER : signature"));
        }
        let version = u16::from_le_bytes([header.bytes[6], header.bytes[7]]);
        if version != VERSION {
            return Err(too_new(format!("PROTECTED_VERSION : {version}")));
        }
        Ok(header)
    }

    fn number(&self, at: usize) -> u32 {
        u32::from_le_bytes([self.bytes[at], self.bytes[at + 1], self.bytes[at + 2], self.bytes[at + 3]])
    }

    fn params(&self) -> AppResult<KdfParams> {
        let params =
            KdfParams { memory_kib: self.number(8), iterations: self.number(12), parallelism: self.number(16) };
        let ok = (1..=MAX_MEMORY_KIB).contains(&params.memory_kib)
            && (1..=MAX_ITERATIONS).contains(&params.iterations)
            && (1..=MAX_PARALLELISM).contains(&params.parallelism);

        if ok {
            Ok(params)
        } else {
            Err(damaged("PROTECTED_HEADER : coût de dérivation hors limites"))
        }
    }

    fn salt(&self) -> String {
        crypto::salt_text(&self.bytes[20..20 + SALT_LEN])
    }

    fn nonce(&self) -> &[u8] {
        &self.bytes[20 + SALT_LEN..]
    }

    /// Sceau d'un message vide. Le flux termine ses nonces par 0 ou 1 :
    /// celui-ci, terminé par 2, n'est jamais utilisé pour un bloc.
    fn expected_check(&self, key: &SecretKey) -> AppResult<[u8; TAG_LEN]> {
        let mut nonce = [0u8; 24];
        nonce[..NONCE_LEN].copy_from_slice(self.nonce());
        nonce[23] = 2;

        XChaCha20Poly1305::new(key.as_bytes().into())
            .encrypt(XNonce::from_slice(&nonce), Payload { msg: &[], aad: &self.bytes })
            .ok()
            .and_then(|tag| tag.try_into().ok())
            .ok_or_else(|| AppError::internal("Échec du chiffrement"))
    }

    /// Le contrôle ne révèle rien d'utile sur la clé : une comparaison
    /// ordinaire suffit (fichier local, clé recalculée à chaque essai).
    fn opens_with(&self, key: &SecretKey) -> AppResult<bool> {
        Ok(self.expected_check(key)? == self.check)
    }
}

/// Vrai si le fichier est un `.ganix` protégé (quelle que soit sa version).
pub fn is_protected(path: &Path) -> AppResult<bool> {
    let mut start = [0u8; MAGIC.len()];
    let mut file = File::open(path).map_err(unreadable)?;

    match file.read_exact(&mut start) {
        Ok(()) => Ok(&start == MAGIC),
        Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => Ok(false),
        Err(e) => Err(unreadable(e)),
    }
}

/// Sel d'un `.ganix` protégé (en base64) ; `None` si ce n'en est pas un.
pub fn salt_of(path: &Path) -> Option<String> {
    Header::read(&mut File::open(path).ok()?).ok().map(|header| header.salt())
}

/// Lit jusqu'à remplir `buffer` ou jusqu'à la fin ; retourne la taille lue.
fn fill(reader: &mut impl Read, buffer: &mut [u8]) -> std::io::Result<usize> {
    let mut filled = 0;
    while filled < buffer.len() {
        match reader.read(&mut buffer[filled..]) {
            Ok(0) => break,
            Ok(read) => filled += read,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
            Err(e) => return Err(e),
        }
    }
    Ok(filled)
}

/// Chiffre `source` dans `target`.
fn seal_file(source: &Path, target: &Path, lock: &FileLock) -> AppResult<()> {
    let write_err = |e: std::io::Error| io_error("Écriture du fichier protégé", e);
    let header = Header::new(lock)?;

    let mut reader = BufReader::with_capacity(CHUNK, File::open(source).map_err(|e| io_error("Lecture", e))?);
    let mut writer = BufWriter::new(File::create(target).map_err(write_err)?);
    writer.write_all(&header.bytes).and_then(|()| writer.write_all(&header.check)).map_err(write_err)?;

    let failed = |_| AppError::internal("Échec du chiffrement");
    let mut stream =
        EncryptorBE32::from_aead(XChaCha20Poly1305::new(lock.key.as_bytes().into()), header.nonce().into());
    let mut chunk = Zeroizing::new(vec![0u8; CHUNK]);

    loop {
        let read = fill(&mut reader, &mut chunk).map_err(|e| io_error("Lecture", e))?;
        let payload = Payload { msg: &chunk[..read], aad: &header.bytes };

        if reader.fill_buf().map_err(|e| io_error("Lecture", e))?.is_empty() {
            writer.write_all(&stream.encrypt_last(payload).map_err(failed)?).map_err(write_err)?;
            break;
        }
        writer.write_all(&stream.encrypt_next(payload).map_err(failed)?).map_err(write_err)?;
    }

    writer.into_inner().map_err(|e| io_error("Écriture du fichier protégé", e))?.sync_all().map_err(write_err)
}

/// Déchiffre la suite d'un fichier dont l'en-tête est déjà lu.
fn decrypt_body(
    header: &Header,
    reader: &mut BufReader<File>,
    key: &SecretKey,
    writer: &mut impl Write,
) -> AppResult<()> {
    let broken = |_| damaged("PROTECTED_CHUNK : bloc modifié, déplacé ou manquant");
    let mut stream = DecryptorBE32::from_aead(XChaCha20Poly1305::new(key.as_bytes().into()), header.nonce().into());
    let mut chunk = vec![0u8; CHUNK + TAG_LEN];

    loop {
        let read = fill(reader, &mut chunk).map_err(unreadable)?;
        let payload = Payload { msg: &chunk[..read], aad: &header.bytes };
        let last = reader.fill_buf().map_err(unreadable)?.is_empty();

        let write_err = |e: std::io::Error| io_error("Fichier déchiffré", e);
        if last {
            let plain = Zeroizing::new(stream.decrypt_last(payload).map_err(broken)?);
            return writer.write_all(&plain).and_then(|()| writer.flush()).map_err(write_err);
        }
        let plain = Zeroizing::new(stream.decrypt_next(payload).map_err(broken)?);
        writer.write_all(&plain).map_err(write_err)?;
    }
}

/// Ouvre un `.ganix` protégé : le `.ganix` ordinaire est écrit à `target`
/// (dossier de travail). Mauvais mot de passe : `ganix.wrongPassword`.
pub(super) async fn unseal_file(source: &Path, target: &Path, password: Zeroizing<String>) -> AppResult<()> {
    let file = File::open(source).map_err(unreadable)?;
    // Un peu plus grand que l'archive qu'il contient (en-tête et sceaux).
    if file.metadata().map_err(unreadable)?.len() > MAX_ARCHIVE_BYTES + MAX_ARCHIVE_BYTES / 1024 {
        return Err(unsafe_archive("ZIP_TOO_LARGE : fichier protégé"));
    }

    let mut reader = BufReader::with_capacity(CHUNK, file);
    let header = Header::read(&mut reader)?;
    let key = derive(password, header.salt(), header.params()?).await?;

    if !header.opens_with(&key)? {
        return Err(ganix_error(
            "ganix.wrongPassword",
            "Mot de passe incorrect.",
            "contrôle de la clé refusé (ou en-tête abîmé)",
        ));
    }

    let mut writer = BufWriter::new(File::create(target).map_err(|e| io_error("Fichier déchiffré", e))?);
    decrypt_body(&header, &mut reader, &key, &mut writer)
}

/// Relit un fichier protégé tout juste écrit : il doit redonner exactement
/// l'archive d'origine.
fn verify_sealed(path: &Path, lock: &FileLock, expected: &str) -> AppResult<()> {
    /// Calcule l'empreinte sans rien écrire sur le disque.
    struct HashWriter(Sha256);

    impl Write for HashWriter {
        fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
            self.0.update(bytes);
            Ok(bytes.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    let mut reader = BufReader::with_capacity(CHUNK, File::open(path).map_err(unreadable)?);
    let header = Header::read(&mut reader)?;
    if !header.opens_with(&lock.key)? {
        return Err(damaged("PROTECTED_VERIFY : clé"));
    }

    let mut hash = HashWriter(Sha256::new());
    decrypt_body(&header, &mut reader, &lock.key, &mut hash)?;
    let found: String = hash.0.finalize().iter().map(|b| format!("{b:02x}")).collect();

    if found == expected {
        Ok(())
    } else {
        Err(damaged("PROTECTED_VERIFY : contenu différent"))
    }
}

/// Fichier de travail effacé quoi qu'il arrive.
struct Discarded(PathBuf);

impl Drop for Discarded {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Exporte un projet en `.ganix` protégé.
///
/// L'archive est d'abord écrite et vérifiée dans le dossier de travail de
/// GANIS, jamais en clair à côté de `target`, puis chiffrée sous un nom
/// temporaire, relue en entier et renommée.
pub async fn write_protected_ganix(
    source: &SqlitePool,
    project: &Project,
    target: &Path,
    work_dir: &Path,
    lock: &FileLock,
    report: Reporter<'_>,
) -> AppResult<()> {
    let plain = Discarded(work_dir.with_extension("ganix"));
    write_ganix_reporting(source, project, &plain.0, work_dir, report).await?;

    report(Progress { stage: Stage::Verify, done: 0, total: 0 });
    let part = part_path(target);
    let written = sha256_file(&plain.0)
        .and_then(|hash| {
            seal_file(&plain.0, &part, lock)?;
            verify_sealed(&part, lock, &hash)
        })
        .and_then(|()| std::fs::rename(&part, target).map_err(|e| io_error("Renommage du fichier", e)));

    if written.is_err() {
        let _ = std::fs::remove_file(&part);
    }
    written
}

#[cfg(test)]
#[path = "protected_tests.rs"]
mod tests;
