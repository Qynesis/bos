export type SequenceKey = "QUOTATION" | "INVOICE" | "RECEIPT" | "PROJECT" | "CLIENT" | "EMPLOYEE";

export const DEFAULT_SEQUENCES: { key: SequenceKey; format: string; padding: number; nextValue: number; label: string }[] = [
  // Continues from the last paper quotation (QYN-2026-1015). One counter that never resets; the year is only a prefix.
  { key: "QUOTATION", format: "QYN-{YYYY}-{N}", padding: 4, nextValue: 1016, label: "Quotations" },
  { key: "INVOICE", format: "INV-{YYYY}-{N}", padding: 4, nextValue: 1, label: "Invoices" },
  { key: "RECEIPT", format: "MR-{YYYY}-{N}", padding: 4, nextValue: 1, label: "Money receipts" },
  { key: "PROJECT", format: "P-{YYYY}-{N}", padding: 3, nextValue: 1, label: "Projects" },
  { key: "CLIENT", format: "C-{N}", padding: 4, nextValue: 1, label: "Clients" },
  { key: "EMPLOYEE", format: "QE-{N}", padding: 3, nextValue: 1, label: "Employees" },
];
