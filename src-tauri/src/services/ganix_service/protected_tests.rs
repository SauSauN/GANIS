//! Format du `.ganix` protégé : aller-retour, mauvais mot de passe, fichier
//! coupé, modifié ou réordonné. (Projet entier : `external_backup_tests`.)

use super::*;

const PASSWORD: &str = "lanterne-bleue-7";

struct Dir(PathBuf);

impl Dir {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!("ganis-protected-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn password(text: &str) -> Zeroizing<String> {
    Zeroizing::new(text.to_owned())
}

/// Contenu sans motif répété, pour repérer un bloc déplacé.
fn content(size: usize) -> Vec<u8> {
    (0..size).map(|i| (i / 251 + i % 251) as u8).collect()
}

async fn sealed(dir: &Dir, bytes: &[u8]) -> (PathBuf, FileLock) {
    let (plain, target) = (dir.0.join("clair"), dir.0.join("protege.ganix"));
    std::fs::write(&plain, bytes).unwrap();
    let lock = FileLock::from_password(password(PASSWORD)).await.unwrap();
    seal_file(&plain, &target, &lock).unwrap();
    (target, lock)
}

async fn open(dir: &Dir, source: &Path, text: &str) -> Result<Vec<u8>, &'static str> {
    let target = dir.0.join("ouvert");
    unseal_file(source, &target, password(text)).await.map_err(|e| e.key.unwrap_or("?"))?;
    Ok(std::fs::read(target).unwrap())
}

#[tokio::test]
async fn every_size_comes_back_identical() {
    let dir = Dir::new();
    for size in [0, 1, CHUNK - 1, CHUNK, CHUNK + 1, 3 * CHUNK, 3 * CHUNK + 17] {
        let bytes = content(size);
        let (file, lock) = sealed(&dir, &bytes).await;

        assert!(is_protected(&file).unwrap());
        assert_eq!(salt_of(&file).as_deref(), Some(lock.salt.as_str()));
        verify_sealed(&file, &lock, &sha256_hex(&bytes)).unwrap();
        assert!(verify_sealed(&file, &lock, &sha256_hex(b"autre")).is_err());
        assert_eq!(open(&dir, &file, PASSWORD).await.unwrap(), bytes, "{size}");
    }
}

#[tokio::test]
async fn wrong_password_is_told_apart_from_a_damaged_file() {
    let dir = Dir::new();
    let (file, _) = sealed(&dir, &content(3 * CHUNK + 17)).await;
    assert_eq!(open(&dir, &file, "lanterne-bleue-8").await, Err("ganix.wrongPassword"));

    let good = std::fs::read(&file).unwrap();
    let body = HEADER_LEN + TAG_LEN;
    let block = CHUNK + TAG_LEN;

    // Un octet modifié, dans le premier bloc comme dans le dernier.
    for at in [body, body + 2 * block + 5, good.len() - 1] {
        let mut bad = good.clone();
        bad[at] ^= 1;
        std::fs::write(&file, bad).unwrap();
        assert_eq!(open(&dir, &file, PASSWORD).await, Err("ganix.damaged"), "octet {at}");
    }

    // Coupé au milieu d'un bloc, ou exactement entre deux blocs.
    for length in [body, body + 10, body + block, body + 2 * block, good.len() - 1] {
        std::fs::write(&file, &good[..length]).unwrap();
        assert_eq!(open(&dir, &file, PASSWORD).await, Err("ganix.damaged"), "coupé à {length}");
    }

    // Deux blocs échangés, et des octets ajoutés à la fin.
    let mut swapped = good.clone();
    let (first, second) = swapped[body..].split_at_mut(block);
    first.swap_with_slice(&mut second[..block]);
    let longer = [good.as_slice(), b"suite"].concat();
    for bad in [swapped, longer] {
        std::fs::write(&file, bad).unwrap();
        assert_eq!(open(&dir, &file, PASSWORD).await, Err("ganix.damaged"));
    }

    // En-tête coupé, version future, coût démesuré (refusé avant le calcul).
    std::fs::write(&file, &good[..30]).unwrap();
    assert_eq!(open(&dir, &file, PASSWORD).await, Err("ganix.damaged"));
    let mut future = good.clone();
    future[6] = 9;
    std::fs::write(&file, future).unwrap();
    assert_eq!(open(&dir, &file, PASSWORD).await, Err("ganix.tooNew"));
    let mut greedy = good.clone();
    greedy[8..12].copy_from_slice(&u32::MAX.to_le_bytes());
    std::fs::write(&file, greedy).unwrap();
    assert_eq!(open(&dir, &file, PASSWORD).await, Err("ganix.damaged"));
}

#[test]
fn ordinary_and_tiny_files_are_not_protected() {
    let dir = Dir::new();
    for bytes in [&b"PK\x03\x04 archive"[..], b"GAN", b""] {
        let file = dir.0.join("fichier");
        std::fs::write(&file, bytes).unwrap();
        assert!(!is_protected(&file).unwrap());
        assert_eq!(salt_of(&file), None);
    }
}
