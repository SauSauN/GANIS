import { vi } from "vitest";

/*
 * Faux moteur pour les tests des magasins : chaque commande est remplacée
 * par le test, et une réponse peut être retenue pour arriver en retard.
 *
 *   vi.mock("@/lib/api", async (original) => (await import("@/test/fakeApi")).withFakeApi(await original()));
 */

type Command = (...args: never[]) => unknown;

/** Commandes du test en cours ; une commande non prévue fait échouer l'appel. */
export const commands: Record<string, Command> = {};

const fakes = new Map<string, ReturnType<typeof vi.fn>>();

/** Espion d'une commande (nombre d'appels, arguments). */
export function command(name: string) {
  let fake = fakes.get(name);
  if (!fake) {
    fake = vi.fn(async (...args: never[]) => {
      const run = commands[name];
      if (!run) throw new Error(`Commande non prévue par le test : ${name}`);
      return run(...args);
    });
    fakes.set(name, fake);
  }
  return fake;
}

export function withFakeApi<T extends { api: object }>(actual: T): T {
  const api = new Proxy(actual.api, { get: (_, name) => command(String(name)) });
  return { ...actual, api };
}

export function resetFakeApi() {
  for (const name of Object.keys(commands)) delete commands[name];
  for (const fake of fakes.values()) fake.mockClear();
}

/** Réponse retenue : elle arrive (ou échoue) quand le test le décide. */
export function held<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** Laisse finir tout ce qui n'attend plus rien. */
export const settle = () => new Promise<void>((done) => setTimeout(done, 0));
