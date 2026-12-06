import type { DocumentModelInput } from "./model";

/** The paper quotation QYN-2026-1015 (Seven Plus Official, shoe store), used to check the renderer and as demo data. */
export function shoeStoreQuotation(logoAssetId: string | null): DocumentModelInput {
  return {
    date: "2026-11-21",
    validDays: 30,
    currency: "BDT",
    clientName: "Seven Plus Official",
    projectName: "WordPress E-commerce Website (Shoe Store)",
    header: {
      logo: { assetId: logoAssetId, show: true, position: "left", width: 112 },
      title: "QUOTATION",
      titleAlign: "right",
      titleSize: 20,
      companyName: "Qynesis",
      showCompanyName: true,
      lines: ["hello@qynesis.com  |  +8801857589709  |  qynesis.com"],
    },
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
      {
        id: "scope",
        type: "richText",
        title: "Project scope",
        text: "Design and develop a responsive WordPress + WooCommerce online store for a shoe brand, using **blackbole.com** as the design and feature reference. Includes homepage, shop and category pages, product pages with size and colour variations, cart and checkout, cash on delivery and online payment, order notifications, and basic on-page SEO.",
      },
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
        rows: [
          { id: "r1", cells: { phase: "Requirements & Setup", work: "Confirm pages, features & content; WordPress and WooCommerce setup", days: "1" } },
          { id: "r2", cells: { phase: "UI Design & Theme", work: "Homepage, shop, category and product page design based on reference", days: "3" } },
          { id: "r3", cells: { phase: "Store Configuration", work: "Product upload, categories, size/colour variations, shipping zones", days: "2" } },
          { id: "r4", cells: { phase: "Checkout & Payments", work: "Cash on delivery, online payment gateway, order emails", days: "1" } },
          { id: "r5", cells: { phase: "Testing & Revisions", work: "Mobile, speed and checkout testing; client review and fixes", days: "2" } },
          { id: "r6", cells: { phase: "Launch & Handover", work: "Go live, admin walkthrough and handover", days: "1" } },
        ],
        total: { show: true, cells: { phase: "Total", work: "Design, development, testing & launch" }, sumColumn: "days", suffix: " days" },
      },
      {
        id: "pricing",
        type: "pricing",
        title: "Pricing",
        showQty: false,
        items: [
          { id: "i1", description: "WordPress e-commerce website for shoe store, complete as per scope above", qty: 1, unit: "", unitPrice: 1_400_000 },
          { id: "i2", description: ".com domain registration (1 year)", qty: 1, unit: "", unitPrice: 150_000 },
          { id: "i3", description: "SSD shared hosting with free SSL, cPanel & email (1 year)", qty: 1, unit: "", unitPrice: 150_000 },
        ],
      },
      {
        id: "terms",
        type: "paymentTerms",
        title: "Payment terms",
        items: [
          { id: "t1", label: "50% advance", percent: 50, fixed: null, text: "on confirmation" },
          { id: "t2", label: "50% balance", percent: 50, fixed: null, text: "on completion and handover (day 10)" },
        ],
      },
      {
        id: "notes",
        type: "bullets",
        title: "Notes",
        items: [
          "Includes 30 days of free bug fixing after launch.",
          "Product photos, descriptions and prices to be provided by the client.",
          "Domain and hosting are included for the first year; renewal from the second year is billed annually at the provider's rate.",
          "Premium theme/plugin licences and payment gateway fees are borne by the client.",
          "New features or changes outside this scope will be quoted separately.",
        ],
      },
      { id: "closing", type: "closing", title: "", text: "Thank you for considering {company}.", align: "center", bold: true },
    ],
  };
}
