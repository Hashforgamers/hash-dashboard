import { DASHBOARD_URL } from "@/src/config/env";
import { httpJson } from "@/lib/http-client";
import { ROLE_PERMISSIONS } from "@/lib/rbac";
import {
  DEMO_MODE,
  DemoStaff,
  demoRoleMatrix,
  demoStaff,
  makeLocalToken,
  saveDemoRoleMatrix,
  saveDemoStaff,
} from "@/lib/demo";

export type Role = "owner" | "manager" | "staff";

export interface StaffDto {
  id: number;
  vendor_id: number;
  name: string;
  phone?: string | null;
  email?: string | null;
  role: Role;
  is_active: boolean;
  pin_code?: string | null;
  created_at?: string;
  updated_at?: string;
  generated_pin?: string;
}

export interface SessionDto {
  token: string;
  vendor_id: number;
  staff: {
    id: string;
    name: string;
    role: Role;
    permissions: string[];
  };
}

export interface RolePermissionResponse {
  permissions: string[];
  matrix: Record<Role, string[]>;
}

function withTimestamp(url: string) {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}t=${Date.now()}`;
}

async function accessCall<T>(
  vendorId: string,
  path: string,
  token?: string,
  options?: RequestInit
): Promise<T> {
  const method = (options?.method || "GET").toUpperCase();
  return httpJson<T>(withTimestamp(`${DASHBOARD_URL}/api/vendor/${vendorId}/access${path}`), {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
    timeoutMs: 10_000,
    retries: method === "GET" ? 2 : 0,
    dedupe: method === "GET",
  });
}

const serverAccessApi = {
  getOwnerSession: (vendorId: string, token: string) =>
    accessCall<SessionDto>(vendorId, "/session/owner", token, { method: "POST" }),

  unlockByPin: (vendorId: string, pin: string) =>
    accessCall<SessionDto>(vendorId, "/unlock", undefined, {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),

  listStaff: (vendorId: string, token: string) => accessCall<StaffDto[]>(vendorId, "/staff", token),

  createStaff: (vendorId: string, token: string, payload: { name: string; role: Exclude<Role, "owner">; phone?: string; email?: string }) =>
    accessCall<StaffDto>(vendorId, "/staff", token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateStaff: (
    vendorId: string,
    token: string,
    staffId: string,
    payload: {
      role?: Exclude<Role, "owner">;
      is_active?: boolean;
      name?: string;
      phone?: string;
      email?: string;
      pin?: string;
      regenerate_pin?: boolean;
    }
  ) =>
    accessCall<StaffDto>(vendorId, `/staff/${staffId}`, token, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  removeStaff: (vendorId: string, token: string, staffId: string) =>
    accessCall<{ deleted: boolean; id: number }>(vendorId, `/staff/${staffId}`, token, {
      method: "DELETE",
    }),

  getRolePermissions: (vendorId: string, token: string) =>
    accessCall<RolePermissionResponse>(vendorId, "/role-permissions", token),

  setRolePermissions: (
    vendorId: string,
    token: string,
    matrix: Record<Role, string[]>
  ) =>
    accessCall<{ matrix: Record<Role, string[]> }>(vendorId, "/role-permissions", token, {
      method: "PUT",
      body: JSON.stringify({ matrix }),
    }),

  resetRolePermissions: (vendorId: string, token: string) =>
    accessCall<{ matrix: Record<Role, string[]> }>(vendorId, "/role-permissions", token, {
      method: "DELETE",
    }),
};

// ---------------------------------------------------------------- public demo
// Demo visitors manage staff only in this browser tab: nothing is sent, and the
// owner session never creates a server-side staff session row.

function demoError(message: string, status = 400) {
  return Object.assign(new Error(message), { status });
}

function defaultMatrix(): Record<Role, string[]> {
  return { owner: [...ROLE_PERMISSIONS.owner], manager: [...ROLE_PERMISSIONS.manager], staff: [...ROLE_PERMISSIONS.staff] };
}

function demoSession(vendorId: string, staffId: string, name: string, role: Role): SessionDto {
  const permissions = demoRoleMatrix(vendorId, defaultMatrix())[role] || [];
  const staff = { id: staffId, name, role, permissions };
  return {
    token: makeLocalToken({ scope: "vendor_access", vendor_id: Number(vendorId), staff }),
    vendor_id: Number(vendorId),
    staff,
  };
}

function toDto(member: DemoStaff): StaffDto {
  return { ...member };
}

function randomPin(taken: Set<string>) {
  for (let i = 0; i < 50; i += 1) {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    if (!taken.has(pin)) return pin;
  }
  throw demoError("Could not pick a free PIN");
}

const demoAccessApi: typeof serverAccessApi = {
  getOwnerSession: async (vendorId: string) => demoSession(vendorId, `owner-${vendorId}`, "Demo owner", "owner"),

  unlockByPin: async (vendorId: string, pin: string) => {
    const member = demoStaff(vendorId).find((m) => m.pin_code === pin && m.is_active);
    if (!member) throw demoError("Invalid PIN", 401);
    return demoSession(vendorId, String(member.id), member.name, member.role);
  },

  listStaff: async (vendorId: string) => demoStaff(vendorId).map(toDto),

  createStaff: async (vendorId: string, _token: string, payload) => {
    const all = demoStaff(vendorId);
    const taken = new Set(all.map((m) => m.pin_code));
    taken.add("0000");
    const now = new Date().toISOString();
    const member: DemoStaff = {
      id: Date.now() % 1_000_000_000,
      vendor_id: Number(vendorId),
      name: payload.name.trim(),
      phone: payload.phone || null,
      email: payload.email || null,
      role: payload.role,
      is_active: true,
      pin_code: randomPin(taken),
      created_at: now,
      updated_at: now,
    };
    saveDemoStaff(vendorId, [...all, member]);
    return { ...toDto(member), generated_pin: member.pin_code };
  },

  updateStaff: async (vendorId: string, _token: string, staffId: string, payload) => {
    const all = demoStaff(vendorId);
    const member = all.find((m) => String(m.id) === String(staffId));
    if (!member) throw demoError("Staff not found", 404);
    if (payload.pin !== undefined) {
      if (!/^\d{4}$/.test(payload.pin)) throw demoError("pin must be 4 digits");
      if (payload.pin === "0000" || all.some((m) => m.id !== member.id && m.pin_code === payload.pin)) {
        throw demoError("That PIN is already in use", 409);
      }
      member.pin_code = payload.pin;
    }
    if (payload.regenerate_pin) {
      member.pin_code = randomPin(new Set([...all.map((m) => m.pin_code), "0000"]));
    }
    if (payload.role) member.role = payload.role;
    if (payload.is_active !== undefined) member.is_active = payload.is_active;
    if (payload.name !== undefined) member.name = payload.name;
    if (payload.phone !== undefined) member.phone = payload.phone;
    if (payload.email !== undefined) member.email = payload.email;
    member.updated_at = new Date().toISOString();
    saveDemoStaff(vendorId, all);
    return { ...toDto(member), generated_pin: member.pin_code };
  },

  removeStaff: async (vendorId: string, _token: string, staffId: string) => {
    saveDemoStaff(vendorId, demoStaff(vendorId).filter((m) => String(m.id) !== String(staffId)));
    return { deleted: true, id: Number(staffId) };
  },

  getRolePermissions: async (vendorId: string) => {
    const matrix = demoRoleMatrix(vendorId, defaultMatrix());
    return { permissions: matrix.owner, matrix };
  },

  setRolePermissions: async (vendorId: string, _token: string, matrix) => {
    saveDemoRoleMatrix(vendorId, matrix);
    return { matrix };
  },

  resetRolePermissions: async (vendorId: string) => {
    const matrix = defaultMatrix();
    saveDemoRoleMatrix(vendorId, matrix);
    return { matrix };
  },
};

export const accessApi = DEMO_MODE ? demoAccessApi : serverAccessApi;
