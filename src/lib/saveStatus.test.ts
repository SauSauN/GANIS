import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (original) => ({ ...(await original<object>()), invoke }));

import { call } from "@/lib/api/client";
import { isWriteCommand, mayWriteCommand, useSaveStatusStore } from "@/lib/saveStatus";

/** Commandes du moteur, lues là où il les déclare. */
const COMMANDS = [...(/generate_handler!\[([\s\S]*?)\]\)/.exec(readFileSync("src-tauri/src/lib.rs", "utf8"))?.[1] ?? "").matchAll(/(\w+)\s*(?:,|$)/gm)].map(
  (match) => match[1],
);

/** Lectures, reconnues à leur nom. */
const READS = /^(get|list|has|count|find|search|inspect|take_opened)_/;

/**
 * Commandes qui n'enregistrent rien dans un projet. Une nouvelle commande
 * absente d'ici doit être reconnue comme une écriture (`saveStatus.ts`),
 * sinon son échec ne s'afficherait pas.
 */
const NOT_SAVED = [
  // Application, compte et session.
  "app_info",
  "can_install_update",
  "install_update",
  "cancel_update",
  "device_status",
  "show_snap_layouts",
  "login",
  "logout",
  "register",
  "session_open",
  "session_touch",
  "set_session_idle_limit",
  "setup_first_account",
  "change_password",
  "become_developer",
  "leave_developer_mode",
  // Clés et récupération.
  "recover_account",
  "recover_with_email",
  "regenerate_recovery_key",
  "enable_email_recovery",
  "confirm_email_recovery",
  "disable_email_recovery",
  "save_recovery_key_file",
  "save_device_key_backup",
  // Avant l'ouverture des données : GANIS redémarre ensuite.
  "restore_device_key",
  "restore_app_backup",
  "start_over_without_app_db",
  // Ouvrir, exporter, copier ailleurs.
  "open_project",
  "open_package",
  "open_structure_document_externally",
  "cancel_ganix_import",
  "unlock_ganix",
  "forget_locked_ganix",
  // Copies externes : résultat affiché dans leur propre carte.
  "pick_external_backup_folder",
  "enable_external_backup",
  "disable_external_backup",
  "run_external_backup",
  "export_project",
  "export_package",
  "export_sheets",
  "save_export_file",
  "save_external_document_as",
  "save_structure_document_as",
  "reveal_exported_file",
  // Titres des notes système, mis à jour en silence à l'ouverture.
  "sync_system_notes",
];

const refused = JSON.stringify({ code: "DATABASE", message: "database or disk is full" });
const status = () => useSaveStatusStore.getState();

beforeEach(() => {
  useSaveStatusStore.setState(useSaveStatusStore.getInitialState(), true);
  invoke.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("commandes signalées à la barre d'état", () => {
  it("chaque commande du moteur est classée", () => {
    expect(COMMANDS.length).toBeGreaterThan(200);
    const reported = (command: string) => isWriteCommand(command) || mayWriteCommand(command);
    expect(COMMANDS.filter((command) => !reported(command) && !READS.test(command) && !NOT_SAVED.includes(command))).toEqual([]);
    expect(NOT_SAVED.filter((command) => reported(command) || !COMMANDS.includes(command))).toEqual([]);
    expect(COMMANDS.filter((command) => reported(command) && READS.test(command))).toEqual([]);
  });

  it.each([
    "save_character_arc",
    "save_board_items",
    "save_coherence_settings",
    "save_publishing_settings",
    "save_page_script",
    "save_scene_script",
    "replace_in_manuscript",
    "undo_replace_in_manuscript",
    "import_manuscript",
    "import_sheets",
    "confirm_ganix_import",
    "recover_external_document",
  ])("%s : un refus s'affiche, une réussite aussi", async (command) => {
    invoke.mockRejectedValueOnce(refused);
    await expect(call(command)).rejects.toThrow();
    expect(status()).toMatchObject({ pending: 0, lastSavedAt: null });
    expect(status().lastError).not.toBeNull();

    invoke.mockResolvedValueOnce("ok");
    await call(command);
    expect(status().lastError).toBeNull();
    expect(status().lastSavedAt).not.toBeNull();
  });

  it("la connexion n'affiche pas « Enregistré »", async () => {
    invoke.mockResolvedValue(null);
    await call("set_session_idle_limit", { minutes: 15 });
    expect(status().lastSavedAt).toBeNull();
  });
});

describe("commandes qui n'écrivent pas toujours", () => {
  it.each([
    ["pick_structure_documents", []],
    ["pick_structure_document_replacement", null],
    ["close_structure_document_external", null],
    ["sync_structure_document_external", { status: { open: true }, document: null }],
  ])("%s sans changement : rien ne s'affiche, un échec précédent reste", async (command, result) => {
    useSaveStatusStore.setState({ lastError: "avant" });
    invoke.mockResolvedValueOnce(result);
    const running = call(command);
    expect(status().pending).toBe(0);
    await running;
    expect(status()).toMatchObject({ lastSavedAt: null, lastError: "avant" });
  });

  it.each([
    ["pick_structure_documents", [{ id: "d" }]],
    ["pick_structure_document_replacement", { id: "d" }],
    ["close_structure_document_external", { id: "d" }],
    ["sync_structure_document_external", { status: { open: true }, document: { id: "d" } }],
  ])("%s avec un document : « Enregistré », et un refus s'affiche", async (command, result) => {
    invoke.mockResolvedValueOnce(result);
    await call(command);
    expect(status()).toMatchObject({ pending: 0, lastError: null });
    expect(status().lastSavedAt).not.toBeNull();

    invoke.mockRejectedValueOnce(refused);
    await expect(call(command)).rejects.toThrow();
    expect(status().pending).toBe(0);
    expect(status().lastError).not.toBeNull();
  });

  it("ne masque pas une autre écriture en cours", async () => {
    let finish: (value: unknown) => void = () => undefined;
    invoke.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const saving = call("update_note");
    invoke.mockResolvedValueOnce({ status: { open: true }, document: { id: "d" } });
    await call("sync_structure_document_external");
    expect(status().pending).toBe(1);
    finish(null);
    await saving;
    expect(status().pending).toBe(0);
  });

  it("document supprimé pendant sa modification ailleurs : pas de faux échec", async () => {
    invoke.mockRejectedValueOnce(JSON.stringify({ code: "NOT_FOUND", message: "Document introuvable" }));
    await expect(call("sync_structure_document_external")).rejects.toThrow();
    expect(status()).toMatchObject({ pending: 0, lastError: null });
  });
});
