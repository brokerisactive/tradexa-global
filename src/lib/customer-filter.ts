export type CustomerAdminFilter = "all" | "unreferred" | string;

export function parseCustomerAdminFilter(value: unknown): CustomerAdminFilter {
  const text = String(value ?? "").trim();
  if (!text || text === "all") return "all";
  if (text === "unreferred") return "unreferred";
  return text;
}

export function filterCustomersByAdmin<T extends { adminUserId: string | null }>(
  customers: T[],
  filter: CustomerAdminFilter,
): T[] {
  if (filter === "all") return customers;
  if (filter === "unreferred") return customers.filter((customer) => !customer.adminUserId);
  return customers.filter((customer) => customer.adminUserId === filter);
}
