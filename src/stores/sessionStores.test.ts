// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";

vi.mock("@/lib/api", async (original) => (await import("@/test/fakeApi")).withFakeApi(await original<typeof import("@/lib/api")>()));

import { ApiError } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { useCharacterStore } from "@/stores/characterStore";
import { usePackageStore } from "@/stores/packageStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSetupStore } from "@/stores/setupStore";
import { commands, held, resetFakeApi, settle } from "@/test/fakeApi";

/** Connexion, déconnexion, premier lancement et thèmes personnels. */

const auth = () => useAuthStore.getState();
const user = { id: "u1", username: "lea", role: "user" };
const refuse = () => {
  throw new ApiError("DATABASE", "base occupée");
};

/** Un projet ouvert avec un personnage en mémoire. */
async function openWork() {
  commands.listCharacters = () => [{ id: "1", firstName: "Hélène", lastName: "", createdAt: "" }];
  commands.getCharacterSettings = () => ({ detailLevel: null, lists: {}, powersEnabled: false });
  await useCharacterStore.getState().fetchCharacters("p1");
}
const names = () => useCharacterStore.getState().characters.map((item) => item.firstName);

beforeEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  useProjectStore.getState().reset();
  usePackageStore.getState().reset();
  resetFakeApi();
});

describe("compte", () => {
  it("un mot de passe refusé ne touche pas au travail ouvert", async () => {
    await openWork();
    commands.login = () => {
      throw new ApiError("UNAUTHORIZED", "Mot de passe incorrect.");
    };
    expect(await auth().login("lea", "faux")).toBe(false);
    expect(auth()).toMatchObject({ user: null, loading: false, error: expect.any(String) });
    expect(names()).toEqual(["Hélène"]);
  });

  it("changer de compte vide la mémoire, sauf si l'on garde l'espace de travail", async () => {
    commands.login = () => ({ user, recoveryKey: "clé" });
    await openWork();
    expect(await auth().login("lea", "bon", { keepWorkspace: true })).toBe(true);
    expect(names()).toEqual(["Hélène"]);
    expect(auth().pendingRecoveryKey).toBe("clé");
    await auth().login("lea", "bon");
    expect(names()).toEqual([]);
  });

  it("la déconnexion vide tout, même si le moteur ne répond pas", async () => {
    commands.login = () => ({ user, recoveryKey: "clé" });
    await auth().login("lea", "bon");
    await openWork();
    commands.logout = refuse;
    await auth().logout();
    expect(auth()).toMatchObject({ user: null, guest: false, pendingRecoveryKey: null });
    expect(names()).toEqual([]);
  });

  it("une suppression de compte refusée garde le compte et le travail", async () => {
    commands.login = () => ({ user, recoveryKey: null });
    await auth().login("lea", "bon");
    await openWork();
    commands.deleteAccount = refuse;
    await expect(auth().deleteAccount("faux")).rejects.toBeInstanceOf(ApiError);
    expect(auth().user).toEqual(user);
    expect(names()).toEqual(["Hélène"]);
  });

  it("une création de compte refusée le dit sans connecter", async () => {
    commands.register = refuse;
    expect(await auth().register({ username: "lea", password: "x" })).toBeNull();
    expect(auth()).toMatchObject({ user: null, loading: false, error: expect.any(String) });
  });
});

describe("thèmes personnels", () => {
  const store = () => usePackageStore.getState();
  const theme = (id: string, name = id) => ({ id, name, theme: {} });

  it("les thèmes d'un compte ne reviennent pas après sa déconnexion", async () => {
    const slow = held<object[]>();
    commands.listMyPackages = () => slow.promise;
    const reading = store().load();
    await settle();
    store().reset();
    slow.resolve([theme("privé")]);
    await reading;
    expect(store()).toMatchObject({ packages: [], loaded: false });
  });

  it("une lecture lente ne fait pas disparaître un thème créé", async () => {
    const slow = held<object[]>();
    commands.listMyPackages = () => slow.promise;
    const reading = store().load();
    await settle();
    commands.createThemePackage = () => theme("neuf");
    await store().createTheme({} as never);
    commands.listMyPackages = () => [theme("neuf")];
    slow.resolve([]);
    await reading;
    expect(store().packages.map((item) => item.id)).toEqual(["neuf"]);
  });

  it("un refus ne retire ni ne change aucun thème", async () => {
    commands.listMyPackages = () => [theme("a")];
    await store().load();
    commands.deletePackage = commands.updateThemePackage = refuse;
    await expect(store().deletePackage("a")).rejects.toBeInstanceOf(ApiError);
    await expect(store().updateTheme("a", {} as never)).rejects.toBeInstanceOf(ApiError);
    expect(store().packages).toEqual([theme("a")]);
  });
});

describe("premier lancement", () => {
  const check = async () => {
    useSetupStore.setState(useSetupStore.getInitialState(), true);
    await useSetupStore.getState().check();
    return useSetupStore.getState();
  };

  beforeEach(() => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    Object.assign(window, { __TAURI_INTERNALS__: {} });
    commands.deviceStatus = () => ({ locked: false, loss: null });
  });

  it("ne propose de créer un compte que s'il n'y en a vraiment aucun", async () => {
    commands.hasAnyUser = () => false;
    expect((await check()).needsSetup).toBe(true);
    commands.hasAnyUser = () => true;
    expect((await check()).needsSetup).toBe(false);
  });

  it("données verrouillées, perdues ou illisibles : jamais pris pour un premier lancement", async () => {
    commands.hasAnyUser = () => false;
    commands.deviceStatus = () => ({ locked: true, issue: "missing" });
    expect(await check()).toMatchObject({ needsSetup: null, deviceLock: "missing" });
    commands.deviceStatus = () => ({ locked: false, loss: "missing" });
    expect(await check()).toMatchObject({ needsSetup: null, dataLoss: "missing" });
    commands.deviceStatus = refuse;
    const failed = await check();
    expect(failed.needsSetup).toBeNull();
    expect(failed.error).toBeTruthy();
  });
});
