/**
 * Lancement de la vraie application GANIS pour les tests de bout en bout.
 *
 * Les tests pilotent l'exécutable Tauri (backend Rust compris), pas une
 * maquette : WebView2 ouvre un port de débogage (CDP) auquel Playwright se
 * connecte. Chaque lancement utilise un dossier de données temporaire
 * (`GANIS_DATA_DIR`) et un profil WebView2 temporaire : les projets et les
 * comptes de l'utilisateur ne sont jamais touchés.
 *
 * Prérequis : Windows (WebView2), `cargo build` dans `src-tauri` et le
 * serveur Vite sur le port 1420 (lancé par `playwright.config.ts`).
 */
import { chromium, type Browser, type Locator, type Page } from "@playwright/test";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const EXE = path.join(ROOT, "src-tauri", "target", "debug", "ganis.exe");

export interface GanisApp {
  browser: Browser;
  /** Fenêtre principale. */
  page: Page;
  dataDir: string;
  close: () => Promise<void>;
  /** Attend que GANIS se ferme de lui-même ; son code de sortie. */
  exited: () => Promise<number | null>;
  /** Relance l'application sur le même dossier de données. */
  restart: () => Promise<GanisApp>;
}

/** Efface le dossier temporaire ; WebView2 peut le garder verrouillé un instant. */
export async function removeDir(dir: string) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  console.warn(`Dossier de test non effacé : ${dir}`);
}

let nextPort = 9300 + Math.floor(Math.random() * 400);

/**
 * Garde les dernières lignes écrites par GANIS (stdout et stderr) : elles
 * accompagnent l'erreur si l'application ne démarre pas (sinon la CI ne dit
 * rien de la cause).
 */
function captureOutput(child: ChildProcess): () => string {
  let output = "";
  const keep = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-8_000);
  };
  child.stdout?.on("data", keep);
  child.stderr?.on("data", keep);
  return () => (output.trim() ? `\n--- Sortie de GANIS ---\n${output.trim()}` : "\n(GANIS n'a rien écrit)");
}

/**
 * État de WebView2 sur la machine, joint à l'erreur quand le port de
 * débogage ne répond pas : version installée, processus WebView2 (avec
 * leurs arguments) et ports sur lesquels ils écoutent.
 */
function webview2Diagnostics(): string {
  const script = [
    "$k='HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';",
    "'Version WebView2 : ' + $(if (Test-Path $k) { (Get-ItemProperty $k).pv } else { 'introuvable' });",
    "$p = Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\";",
    "'Processus WebView2 : ' + @($p).Count;",
    "$p | Where-Object { $_.CommandLine -notmatch '--type=' } | ForEach-Object { '  ' + $_.CommandLine.Substring(0, [Math]::Min(600, $_.CommandLine.Length)) };",
    "$ids = @($p | ForEach-Object ProcessId);",
    "Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ids -contains $_.OwningProcess } | ForEach-Object { '  écoute ' + $_.LocalAddress + ':' + $_.LocalPort }",
  ].join(" ");
  try {
    const text = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      encoding: "utf8",
      timeout: 20_000,
    });
    return `\n--- WebView2 ---\n${text.trim()}`;
  } catch (e) {
    return `\n(diagnostic WebView2 impossible : ${String(e)})`;
  }
}

/**
 * Attend le port de débogage de WebView2 et renvoie l'adresse qui répond :
 * selon la version de Windows, il écoute sur 127.0.0.1 ou seulement sur
 * l'adresse IPv6 [::1].
 */
async function waitForCdp(port: number, child: ChildProcess, output: () => string, timeoutMs = 90_000): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`GANIS s'est arrêté (code ${child.exitCode})${output()}`);
    for (const host of ["127.0.0.1", "[::1]"]) {
      try {
        const res = await fetch(`http://${host}:${port}/json/version`);
        if (res.ok) return `http://${host}:${port}`;
      } catch {
        // Pas encore prêt.
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Port de débogage ${port} injoignable${output()}${webview2Diagnostics()}`);
}

/** Étiquette Tauri de la fenêtre affichée par une page (`main`, `startup`). */
async function windowLabel(page: Page): Promise<string | null> {
  return page
    .evaluate(() => {
      const internals = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } }).__TAURI_INTERNALS__;
      return internals?.metadata?.currentWindow?.label ?? null;
    })
    .catch(() => null);
}

/** Page de la fenêtre GANIS portant cette étiquette. */
export async function windowPage(browser: Browser, label = "main", timeoutMs = 60_000): Promise<Page> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        if (!page.url().startsWith("http://localhost:1420")) continue;
        if ((await windowLabel(page)) === label) return page;
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Fenêtre GANIS « ${label} » introuvable`);
}

/**
 * Clique sur un bouton qui ouvre un menu, comme une personne : on l'amène à
 * l'écran, on attend la fin du défilement, puis on clique. Avec `click()`
 * seul, Playwright fait défiler dans le même geste : l'évènement de
 * défilement arrive après l'ouverture et referme aussitôt le menu (voir
 * `src/lib/useCloseOnScroll.ts`).
 */
export async function clickInView(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  // Les évènements de défilement partent au rendu suivant : deux images
  // suffisent pour qu'ils soient tous passés avant le clic.
  await target.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await target.click();
}

export interface LaunchOptions {
  /**
   * Garde la vraie fenêtre de démarrage (chargement puis assistant du
   * premier lancement). Par défaut, elle est sautée : la fenêtre principale
   * s'ouvre directement.
   */
  startup?: boolean;
  /** Fichier ouvert au lancement, comme par un double-clic dans Windows. */
  file?: string;
  /**
   * Réponses aux fenêtres de fichiers de Windows, que Playwright ne pilote
   * pas (`commands/dialogs.rs`, version de développement seulement).
   */
  dialogs?: { saveAs?: string; folder?: string };
  /** Autres variables d'environnement (mise à jour : serveur et clé de test). */
  env?: Record<string, string>;
}

/** Lance GANIS. Sans `dataDir`, un dossier vide est créé (premier lancement). */
export async function launchGanis(dataDir?: string, options: LaunchOptions = {}): Promise<GanisApp> {
  if (!existsSync(EXE)) {
    throw new Error(`${EXE} absent : lancez d'abord « cd src-tauri && cargo build ».`);
  }
  const fresh = !dataDir;
  const dir = dataDir ?? mkdtempSync(path.join(tmpdir(), "ganis-e2e-"));
  const port = nextPort++;

  const child = spawn(EXE, options.file ? [options.file] : [], {
    env: {
      ...process.env,
      GANIS_DATA_DIR: path.join(dir, "data"),
      // Sans `startup`, pas de fenêtre de démarrage : la fenêtre principale
      // s'ouvre directement.
      GANIS_SKIP_STARTUP: options.startup ? "" : "1",
      WEBVIEW2_USER_DATA_FOLDER: path.join(dir, "webview"),
      // Port de débogage passé aux fenêtres par GANIS (version de
      // développement) : `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` est ignorée
      // sur les machines de la CI.
      GANIS_DEVTOOLS_PORT: String(port),
      GANIS_TEST_SAVE_AS: options.dialogs?.saveAs ?? "",
      GANIS_TEST_FOLDER: options.dialogs?.folder ?? "",
      ...options.env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const output = captureOutput(child);
  const endpoint = await waitForCdp(port, child, output);
  const browser = await chromium.connectOverCDP(endpoint);
  const page = await windowPage(browser, "main");
  await page.waitForLoadState("domcontentloaded");

  const stop = async () => {
    await browser.close().catch(() => {});
    if (child.exitCode === null) {
      child.kill();
      await new Promise((r) => child.once("exit", r));
    }
  };

  const app: GanisApp = {
    browser,
    page,
    dataDir: dir,
    exited: async () => {
      if (child.exitCode === null) await new Promise((r) => child.once("exit", r));
      return child.exitCode;
    },
    close: async () => {
      await stop();
      if (fresh) await removeDir(dir);
    },
    restart: async () => {
      await stop();
      const next = await launchGanis(dir, options);
      // Le nouveau lancement fera le ménage à la place de l'ancien.
      const close = next.close;
      next.close = async () => {
        await close();
        await removeDir(dir);
      };
      return next;
    },
  };
  return app;
}
