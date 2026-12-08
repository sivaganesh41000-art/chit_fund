import bcrypt from "bcryptjs";
import type { Role } from "@/lib/rules";
import { userInputSchema, userUpdateSchema, type UserInput } from "@/lib/validation";
import { cached, invalidate, REFERENCE_TTL_MS } from "./cache";
import { getDriver } from "./connection";
import type { StoredRecord } from "./driver";
import { DomainError, parseInput } from "./errors";
import { bool, nowISO, str } from "./fields";
import { T, UserF } from "./schema";
import type { User } from "./types";

const TAG = "users";

function toUser({ id, fields: f }: StoredRecord): User {
  return {
    id,
    name: str(f[UserF.name]),
    email: str(f[UserF.email]).toLowerCase(),
    passwordHash: str(f[UserF.passwordHash]),
    role: (str(f[UserF.role]) || "Collector") as Role,
    active: bool(f[UserF.active]),
    notifyByEmail: bool(f[UserF.notifyByEmail]),
    createdAt: str(f[UserF.createdAt]),
  };
}

async function fetchUsers() {
  const db = await getDriver();
  return (await db.select(T.users, { fields: Object.values(UserF) })).map(toUser);
}

export function listUsers(): Promise<User[]> {
  return cached("users:all", [TAG], REFERENCE_TTL_MS, fetchUsers);
}

/**
 * `fresh` reads this one row straight from the database. The session check uses it, so
 * disabling a user or resetting a password signs them out on every server at once
 * (the cached list can be up to ~3 minutes old on other server instances).
 */
export async function getUser(id: string, { fresh = false } = {}) {
  if (fresh) {
    const row = await (await getDriver()).find(T.users, id);
    return row ? toUser(row) : null;
  }
  return (await listUsers()).find((u) => u.id === id) ?? null;
}

/** `fresh` skips the cache — used at login so a just-created user can sign in on any server. */
export async function findUserByEmail(email: string, { fresh = false } = {}) {
  const wanted = email.trim().toLowerCase();
  const users = fresh ? await fetchUsers() : await listUsers();
  return users.find((u) => u.email === wanted) ?? null;
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(user: User, password: string) {
  return bcrypt.compare(password, user.passwordHash);
}

export async function createUser(input: UserInput): Promise<User> {
  const data = parseInput(userInputSchema, input);
  if ((await fetchUsers()).some((u) => u.email === data.email)) {
    throw new DomainError("DUPLICATE", "A user with this email already exists", "email");
  }
  const db = await getDriver();
  const [created] = await db.create(T.users, [
    {
      [UserF.name]: data.name,
      [UserF.email]: data.email,
      [UserF.passwordHash]: await hashPassword(data.password),
      [UserF.role]: data.role,
      [UserF.active]: true,
      [UserF.notifyByEmail]: data.notifyByEmail,
      [UserF.createdAt]: nowISO(),
    },
  ]);
  invalidate(TAG);
  return toUser(created!);
}

export async function updateUser(
  id: string,
  patch: Partial<Pick<User, "name" | "email" | "role" | "active" | "notifyByEmail">>,
): Promise<User> {
  const users = await fetchUsers();
  const user = users.find((u) => u.id === id);
  if (!user) throw new DomainError("NOT_FOUND", "User not found");
  const { name, email } = parseInput(userUpdateSchema, { name: patch.name, email: patch.email });
  if (email !== undefined && users.some((u) => u.id !== id && u.email === email)) {
    throw new DomainError("DUPLICATE", "Another user already signs in with this email", "email");
  }

  const losingOwner = user.role === "Owner" && (patch.role === "Collector" || patch.active === false);
  if (losingOwner && users.filter((u) => u.role === "Owner" && u.active).length === 1) {
    throw new DomainError("CONFLICT", "There must always be at least one active owner");
  }

  const db = await getDriver();
  const [updated] = await db.update(T.users, [
    {
      id,
      fields: {
        ...(name !== undefined && { [UserF.name]: name }),
        ...(email !== undefined && { [UserF.email]: email }),
        ...(patch.role !== undefined && { [UserF.role]: patch.role }),
        ...(patch.active !== undefined && { [UserF.active]: patch.active }),
        ...(patch.notifyByEmail !== undefined && { [UserF.notifyByEmail]: patch.notifyByEmail }),
      },
    },
  ]);
  invalidate(TAG);
  return toUser(updated!);
}

export async function setUserPassword(id: string, password: string) {
  if (password.length < 8) throw new DomainError("VALIDATION", "Password must be at least 8 characters", "password");
  const db = await getDriver();
  await db.update(T.users, [{ id, fields: { [UserF.passwordHash]: await hashPassword(password) } }]);
  invalidate(TAG);
}
