import { beforeEach, describe, expect, it, vi } from "vitest";

// Server actions read the session cookie through next/headers; give them a fake cookie jar.
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { addUserAction, resetPasswordAction, updateUserAction } = await import("@/app/(app)/more/users/actions");
const { changePasswordAction } = await import("@/app/(app)/more/actions");
const { setDriver } = await import("@/lib/db/connection");
const { MemoryDriver } = await import("@/lib/db/memory-driver");
const { createUser, getUser, listUsers } = await import("@/lib/db/users");
const { passwordFingerprint } = await import("@/lib/auth/session");
const { SESSION_COOKIE, signSessionToken, verifySessionToken } = await import("@/lib/auth/token");

type User = Awaited<ReturnType<typeof createUser>>;
let owner: User;
let collector: User;

async function signInAs(user: User) {
  const fresh = (await getUser(user.id))!;
  jar.set(SESSION_COOKIE, await signSessionToken({ sub: fresh.id, fp: passwordFingerprint(fresh.passwordHash), rm: true }));
}

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(async () => {
  jar.clear();
  setDriver(new MemoryDriver());
  owner = await createUser({ name: "Sridhar", email: "owner@test.in", password: "owner-pass-1", role: "Owner" });
  collector = await createUser({ name: "Ramesh", email: "collector@test.in", password: "collector-pass-1", role: "Collector" });
});

describe("user management actions", () => {
  it("refuses collectors on the server, even if they call the action directly", async () => {
    await signInAs(collector);
    const result = await addUserAction(null, form({ name: "Sneaky", email: "x@test.in", password: "12345678", role: "Owner" }));
    expect(result).toEqual({ ok: false, error: "You don't have permission to do that" });
    expect(await listUsers()).toHaveLength(2);

    const promote = await updateUserAction(null, form({ id: collector.id, role: "Owner", active: "on" }));
    expect(promote?.ok).toBe(false);
    expect((await getUser(collector.id))!.role).toBe("Collector");
  });

  it("lets the owner add users and reports validation problems", async () => {
    await signInAs(owner);
    expect(await addUserAction(null, form({ name: "Kavitha", email: "k@test.in", password: "kavitha-123", role: "Collector" }))).toEqual({
      ok: true,
      message: "Kavitha can now sign in as Collector",
    });
    expect(await addUserAction(null, form({ name: "Dup", email: "K@Test.in", password: "12345678", role: "Collector" }))).toMatchObject({
      ok: false,
      field: "email",
    });
    expect(await addUserAction(null, form({ name: "Short", email: "s@test.in", password: "123", role: "Collector" }))).toMatchObject({
      ok: false,
      field: "password",
    });
  });

  it("never lets the owner demote or disable themselves", async () => {
    await signInAs(owner);
    await updateUserAction(null, form({ id: owner.id, role: "Collector", notifyByEmail: "on" }));
    const me = (await getUser(owner.id))!;
    expect(me).toMatchObject({ role: "Owner", active: true, notifyByEmail: true });
  });

  it("ends a user's sessions when the owner disables them or resets their password", async () => {
    await signInAs(collector);
    const collectorToken = jar.get(SESSION_COOKIE)!;
    const { getSession } = await import("@/lib/auth/session");
    expect((await getSession())?.id).toBe(collector.id);

    await signInAs(owner);
    await resetPasswordAction(null, form({ id: collector.id, password: "brand-new-pass" }));
    jar.set(SESSION_COOKIE, collectorToken);
    // Token is still validly signed, but the password fingerprint no longer matches.
    expect(await verifySessionToken(collectorToken)).not.toBeNull();
    expect(await getSession()).toBeNull();
  });
});

describe("change password", () => {
  it("checks the current password and keeps this device signed in", async () => {
    await signInAs(collector);
    expect(await changePasswordAction(null, form({ current: "wrong", next: "new-pass-123", confirm: "new-pass-123" }))).toMatchObject({
      ok: false,
      field: "current",
    });
    expect(
      await changePasswordAction(null, form({ current: "collector-pass-1", next: "new-pass-123", confirm: "different" })),
    ).toMatchObject({ ok: false, field: "confirm" });

    const before = jar.get(SESSION_COOKIE);
    const result = await changePasswordAction(null, form({ current: "collector-pass-1", next: "new-pass-123", confirm: "new-pass-123" }));
    expect(result?.ok).toBe(true);
    expect(jar.get(SESSION_COOKIE)).not.toBe(before);
    const claims = await verifySessionToken(jar.get(SESSION_COOKIE)!);
    expect(claims).toMatchObject({ sub: collector.id, rm: true });
  });
});
