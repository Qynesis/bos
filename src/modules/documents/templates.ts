import { todayISO } from "@/platform/lib/dates";
import type { DocumentModelInput } from "./model";

type Company = { name: string; email: string | null; phone: string | null; website: string | null; address: string | null };
type Kind = "QUOTATION" | "INVOICE" | "RECEIPT";

export function contactLine(c: Company): string {
  return [c.email, c.phone, c.website].filter(Boolean).join("  |  ");
}

function header(c: Company, logoAssetId: string | null, title: string): DocumentModelInput["header"] {
  return {
    logo: { assetId: logoAssetId, show: true, position: "left", width: 112 },
    title,
    titleAlign: "right",
    titleSize: 20,
    companyName: c.name,
    showCompanyName: true,
    lines: [contactLine(c)].filter(Boolean),
  };
}

const today = () => todayISO();

const companySignature = (id: string, label = "Authorized by") => ({
  id,
  party: "COMPANY" as const,
  signatoryId: null,
  imageAssetId: null,
  label,
  name: "",
  title: "",
  showDate: true,
  date: "",
});

/** Default layouts. The quotation reproduces Qynesis's paper quotation (QYN-2026-1015) block for block. */
export function defaultTemplates({ logoAssetId, company }: { logoAssetId: string | null; company: Company }): { kind: Kind; name: string; model: DocumentModelInput }[] {
  const quotation: DocumentModelInput = {
    date: today(),
    validDays: 30,
    currency: "BDT",
    header: header(company, logoAssetId, "QUOTATION"),
    meta: {
      left: [
        { id: "m1", label: "Prepared for", value: "{client}" },
        { id: "m2", label: "Project", value: "{project}" },
      ],
      right: [
        { id: "m3", label: "Quotation No", value: "{number}" },
        { id: "m4", label: "Date", value: "{date} | Valid for {validDays} days" },
      ],
      rules: true,
    },
    blocks: [
      { id: "scope", type: "richText", title: "Project scope", text: "Describe what will be designed and built, with **key references** in bold." },
      {
        id: "timeline",
        type: "table",
        title: "Timeline ({sum} days)",
        numbered: true,
        columns: [
          { id: "n", label: "#", width: 0.55, align: "left" },
          { id: "phase", label: "Phase", width: 2.6, align: "left" },
          { id: "work", label: "Key Work", width: 5.3, align: "left" },
          { id: "days", label: "Days", width: 1.15, align: "left" },
        ],
        rows: [{ id: "r1", cells: { phase: "Requirements & Setup", work: "Confirm pages, features & content", days: "1" } }],
        total: { show: true, cells: { phase: "Total", work: "Design, development, testing & launch" }, sumColumn: "days", suffix: " days" },
      },
      {
        id: "pricing",
        type: "pricing",
        title: "Pricing",
        showQty: false,
        items: [{ id: "i1", description: "Website, complete as per scope above", qty: 1, unit: "", unitPrice: 0 }],
      },
      {
        id: "terms",
        type: "paymentTerms",
        title: "Payment terms",
        items: [
          { id: "t1", label: "50% advance", percent: 50, fixed: null, text: "on confirmation" },
          { id: "t2", label: "50% balance", percent: 50, fixed: null, text: "on completion and handover" },
        ],
      },
      {
        id: "notes",
        type: "bullets",
        title: "Notes",
        items: [
          "Includes 30 days of free bug fixing after launch.",
          "Content, photos and prices to be provided by the client.",
          "New features or changes outside this scope will be quoted separately.",
        ],
      },
      { id: "closing", type: "closing", title: "", text: "Thank you for considering {company}.", align: "center", bold: true },
      { id: "sign", type: "signatures", title: "", hidden: true, layout: "row", align: "right", slots: [companySignature("s1")] },
    ],
    footer: { text: "", pageNumbers: false },
  };

  const invoice: DocumentModelInput = {
    date: today(),
    validDays: 0,
    dueDate: null,
    currency: "BDT",
    header: header(company, logoAssetId, "INVOICE"),
    meta: {
      left: [
        { id: "m1", label: "Bill to", value: "{client}" },
        { id: "m2", label: "Project", value: "{project}" },
      ],
      right: [
        { id: "m3", label: "Invoice No", value: "{number}" },
        { id: "m4", label: "Date", value: "{date}" },
        { id: "m5", label: "Due", value: "{dueDate}" },
      ],
      rules: true,
    },
    blocks: [
      {
        id: "pricing",
        type: "pricing",
        title: "Charges",
        showQty: false,
        items: [{ id: "i1", description: "Advance payment (50%) for the project", qty: 1, unit: "", unitPrice: 0 }],
        adjustments: [],
      },
      {
        id: "pay",
        type: "richText",
        title: "Payment details",
        text: "Pay by bank transfer, bKash or cash. Mention the invoice number **{number}** as the reference.",
      },
      { id: "notes", type: "bullets", title: "Notes", items: ["Payment is due by the date shown above."] },
      { id: "closing", type: "closing", title: "", text: "Thank you for your business.", align: "center", bold: true },
      { id: "sign", type: "signatures", title: "", hidden: false, layout: "row", align: "right", slots: [companySignature("s1")] },
    ],
  };

  const receipt: DocumentModelInput = {
    date: today(),
    validDays: 0,
    currency: "BDT",
    header: header(company, logoAssetId, "MONEY RECEIPT"),
    meta: {
      left: [
        { id: "m1", label: "Received from", value: "{client}" },
        { id: "m2", label: "Project", value: "{project}" },
      ],
      right: [
        { id: "m3", label: "Receipt No", value: "{number}" },
        { id: "m4", label: "Date", value: "{date}" },
      ],
      rules: true,
    },
    blocks: [
      {
        id: "pricing",
        type: "pricing",
        title: "Received",
        showQty: false,
        labels: { item: "Item", description: "For", qty: "Qty", unitPrice: "Rate", amount: "Amount ({currency})", subtotal: "Subtotal", total: "Total received" },
        items: [{ id: "i1", description: "Advance payment", qty: 1, unit: "", unitPrice: 0 }],
      },
      { id: "method", type: "richText", title: "", text: "Payment method: **Bank transfer**" },
      { id: "sign", type: "signatures", title: "", hidden: false, layout: "row", align: "right", slots: [companySignature("s1", "Received by")] },
    ],
  };

  return [
    { kind: "QUOTATION", name: "Quotation (standard)", model: quotation },
    { kind: "INVOICE", name: "Invoice (standard)", model: invoice },
    { kind: "RECEIPT", name: "Money receipt (standard)", model: receipt },
  ];
}
