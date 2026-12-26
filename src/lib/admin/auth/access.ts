export const adminRoles = ['super_admin','store_admin','product_manager','order_manager','finance_manager','customer_support','analyst'] as const;
export type AdminRole = typeof adminRoles[number];
export type AdminAccess = {role: AdminRole; permissions: string[]};
export function parseAdminAccess(value: unknown): AdminAccess | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!adminRoles.some(role => role === v.role) || !Array.isArray(v.permissions) || !v.permissions.every(p => typeof p === 'string')) return null;
  if (v.role !== 'super_admin' && v.permissions.includes('*')) return null;
  return {role: v.role as AdminRole, permissions: v.permissions};
}
export function can(access: AdminAccess | null, permission: string): boolean {
  return Boolean(permission && access && (access.permissions.includes(permission) || (access.role === 'super_admin' && access.permissions.includes('*'))));
}
