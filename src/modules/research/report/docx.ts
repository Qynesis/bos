import "server-only";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ITableCellBorders,
  type ParagraphChild,
} from "docx";
import { longDate, shortDate } from "@/platform/lib/dates";
import { SCORING_NOTE } from "../contribution";
import { formulaLines, mathRuns } from "../maths";
import { textBlocks, textRuns } from "../text";
import { DECISION_COLOURS, REPORT_COLOURS, type ReportEntry, type ResearchReport } from "./model";

const tw = (pt: number) => Math.round(pt * 20);
const hp = (pt: number) => Math.round(pt * 2);
const px = (pt: number) => Math.round((pt * 96) / 72);
const hex = (c: string) => c.replace("#", "").toUpperCase();
const MARGIN = 54;
const WIDTH = 595.28 - MARGIN * 2;
const INK = "0F1419";
const MUTED = "536471";
const LINE = "DFE5E8";
const SOFT = "F5F8F9";
const ACCENT = "0F6FB5";

type Opts = { size?: number; color?: string; bold?: boolean };
const run = (text: string, o: Opts = {}) => new TextRun({ text, size: hp(o.size ?? 10), color: o.color, bold: o.bold });

function linked(text: string, o: Opts = {}): ParagraphChild[] {
  return textRuns(text).map((r) => (r.href ? new ExternalHyperlink({ link: r.href, children: [run(r.text, { ...o, color: ACCENT })] }) : run(r.text, { ...o, bold: o.bold || r.bold })));
}

function prose(text: string | null, o: Opts = {}): Paragraph[] {
  return textBlocks(text).map(
    (b) =>
      new Paragraph({
        spacing: { before: b.gap ? tw(5) : 0, after: tw(2) },
        ...(b.kind === "li" ? { bullet: { level: 0 }, indent: { left: tw(16), hanging: tw(11) } } : {}),
        children: linked(b.text, o),
      }),
  );
}

const heading = (text: string, opts: { level?: 1 | 2; pageBreakBefore?: boolean } = {}) => {
  const top = opts.level !== 2;
  return new Paragraph({
    heading: top ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
    keepNext: true,
    pageBreakBefore: opts.pageBreakBefore,
    spacing: { before: tw(top ? 20 : 12), after: tw(6) },
    ...(top ? { border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: INK, space: 4 } } } : {}),
    children: [run(text, { size: top ? 15 : 11.5, bold: true, color: INK })],
  });
};

const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders: ITableCellBorders = { top: none, bottom: none, left: none, right: none };
const tableNone = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none };
const rule = { style: BorderStyle.SINGLE, size: 4, color: LINE };

type GridCol = { label: string; width: number; right?: boolean };
function grid(cols: GridCol[], rows: { cells: string[]; dot?: string; note?: string | null }[]): Table {
  const sum = cols.reduce((a, c) => a + c.width, 0);
  const widths = cols.map((c) => tw((c.width / sum) * WIDTH));
  const align = (i: number) => (cols[i].right ? AlignmentType.RIGHT : AlignmentType.LEFT);
  const cell = (children: Paragraph[], i: number, fill?: string) =>
    new TableCell({
      width: { size: widths[i], type: WidthType.DXA },
      borders: { top: none, left: none, right: none, bottom: rule },
      verticalAlign: VerticalAlign.TOP,
      margins: { top: tw(4), bottom: tw(4), left: tw(5), right: tw(5) },
      shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
      children,
    });
  return new Table({
    width: { size: tw(WIDTH), type: WidthType.DXA },
    columnWidths: widths,
    borders: tableNone,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: cols.map((c, i) => cell([new Paragraph({ alignment: align(i), children: [run(c.label, { size: 8.5, bold: true, color: MUTED })] })], i, SOFT)) }),
      ...rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            children: cols.map((_, i) =>
              cell(
                [
                  new Paragraph({ alignment: align(i), children: [...(i === 0 && r.dot ? [run("● ", { size: 9, color: hex(r.dot) })] : []), run(r.cells[i] ?? "", { size: 9 })] }),
                  // The note belongs to the title, so it sits under it in the second column.
                  ...(i === 1 && r.note ? [new Paragraph({ spacing: { before: tw(2) }, children: [run(r.note, { size: 8, color: MUTED })] })] : []),
                ],
                i,
              ),
            ),
          }),
      ),
    ],
  });
}

/** Side-by-side cells without lines, optionally on a filled background. */
function band(cells: Paragraph[][], fill?: string): Table {
  const w = tw(WIDTH / cells.length);
  return new Table({
    width: { size: tw(WIDTH), type: WidthType.DXA },
    columnWidths: cells.map(() => w),
    borders: tableNone,
    rows: [
      new TableRow({
        cantSplit: true,
        children: cells.map(
          (children) =>
            new TableCell({
              width: { size: w, type: WidthType.DXA },
              borders: noBorders,
              margins: { top: tw(8), bottom: tw(8), left: tw(fill ? 12 : 0), right: tw(10) },
              shading: fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
              children,
            }),
        ),
      }),
    ],
  });
}

const spacer = () => new Paragraph({ spacing: { after: 0, line: 120 }, children: [] });

function cover(r: ResearchReport): (Paragraph | Table)[] {
  const d = r.outcome ? DECISION_COLOURS[r.outcome.decision] : DECISION_COLOURS.LATER;
  const facts = [
    ["Project code", r.code],
    ["Started", longDate(r.startOn)],
    r.outcome ? ["Finished", `${longDate(r.outcome.at)}${r.outcome.by ? ` by ${r.outcome.by}` : ""}`] : ["Target date", r.targetOn ? longDate(r.targetOn) : "Not set"],
  ];
  const decision = ` ${r.outcome ? `Decision: ${r.outcome.label}` : "Working copy: no final conclusion yet"} `;
  return [
    band(
      [
        [
          new Paragraph({ spacing: { before: tw(8) }, children: [run(`${r.company} · Research report`, { size: 10, color: "B9C4CB" })] }),
          new Paragraph({ heading: HeadingLevel.TITLE, spacing: { before: tw(4), after: tw(8) }, children: [run(r.name, { size: 24, bold: true, color: "FFFFFF" })] }),
          new Paragraph({ spacing: { after: tw(8) }, children: [new TextRun({ text: decision, size: hp(10), bold: true, color: hex(d.fg), shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(d.bg) } })] }),
        ],
      ],
      INK,
    ),
    spacer(),
    band(facts.map(([k, v]) => [new Paragraph({ children: [run(k, { size: 8.5, bold: true, color: MUTED })] }), new Paragraph({ children: [run(v)] })])),
    spacer(),
    band(
      r.stats.map((s) => [new Paragraph({ children: [run(s.value, { size: 18, bold: true })] }), new Paragraph({ children: [run(s.label, { size: 9, color: MUTED })] })]),
      SOFT,
    ),
  ];
}

function contribution(r: ResearchReport): (Paragraph | Table)[] {
  const parts = r.people.filter((p) => p.points > 0);
  const sum = parts.reduce((a, p) => a + p.points, 0);
  const widths = parts.map((p) => Math.max(tw(3), tw((p.points / sum) * WIDTH)));
  const bar = parts.length
    ? [
        new Table({
          width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
          columnWidths: widths,
          borders: tableNone,
          rows: [
            new TableRow({
              children: parts.map(
                (p, i) =>
                  new TableCell({
                    width: { size: widths[i], type: WidthType.DXA },
                    margins: { left: 0, right: 0, top: 0, bottom: 0 },
                    borders: { top: none, bottom: none, left: none, right: i < parts.length - 1 ? { style: BorderStyle.SINGLE, size: 16, color: "FFFFFF" } : none },
                    shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(REPORT_COLOURS[p.slot]) },
                    children: [new Paragraph({ children: [run(" ", { size: 9 })] })],
                  }),
              ),
            }),
          ],
        }),
        spacer(),
      ]
    : [];
  return [
    heading("Who contributed"),
    ...bar,
    grid(
      [
        { label: "Member", width: 5 },
        { label: "Posts", width: 1.4, right: true },
        { label: "Tasks done", width: 1.9, right: true },
        { label: "Discussions", width: 2, right: true },
        { label: "Share", width: 1.4, right: true },
      ],
      r.people.map((p) => ({ dot: REPORT_COLOURS[p.slot], cells: [p.name, String(p.posts), String(p.tasks), String(p.discussions), `${p.percent}%`] })),
    ),
    new Paragraph({ spacing: { before: tw(4) }, children: [run(SCORING_NOTE, { size: 8, color: MUTED })] }),
  ];
}

function entry(e: ReportEntry): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, spacing: { before: tw(13), after: 0 }, children: [run(`${e.no}  `, { size: 11.5, bold: true, color: ACCENT }), run(e.title, { size: 11.5, bold: true, color: INK })] }),
    new Paragraph({ keepNext: true, spacing: { after: tw(4) }, children: [run(`${e.by} · ${shortDate(e.at)}`, { size: 8.5, color: MUTED })] }),
  ];
  if (e.url) out.push(new Paragraph({ spacing: { after: tw(3) }, children: [new ExternalHyperlink({ link: e.url, children: [run(e.url, { size: 9.5, color: ACCENT })] })] }));
  for (const line of formulaLines(e.formulas))
    out.push(
      new Paragraph({
        spacing: { before: tw(3), after: tw(3) },
        indent: { left: tw(12) },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: SOFT },
        border: { left: { style: BorderStyle.SINGLE, size: 18, color: ACCENT, space: 8 } },
        children: mathRuns(line).map((r) => new TextRun({ text: r.text, size: hp(11.5), italics: true, font: "Cambria Math", superScript: r.level === "sup", subScript: r.level === "sub" })),
      }),
    );
  out.push(...prose(e.body));
  for (const { name, image } of e.images) {
    const ratio = (image.width || 4) / (image.height || 3);
    const w = Math.min(WIDTH * (e.images.length === 1 ? 1 : 0.75), 320 * ratio);
    out.push(
      new Paragraph({ keepNext: true, spacing: { before: tw(6) }, children: [new ImageRun({ type: image.format, data: image.data, transformation: { width: px(w), height: px(w / ratio) }, altText: { name, title: name, description: name } })] }),
      new Paragraph({ spacing: { after: tw(4) }, children: [run(name, { size: 8, color: MUTED })] }),
    );
  }
  for (const f of e.files)
    out.push(new Paragraph({ bullet: { level: 0 }, indent: { left: tw(16), hanging: tw(11) }, children: [new ExternalHyperlink({ link: f.url, children: [run(f.name, { size: 9.5, color: ACCENT })] }), run(` (${f.size})`, { size: 9, color: MUTED })] }));
  if (e.discussion.length) {
    const said = (c: { author: { id: string; name: string }; body: string }, indent: number) =>
      new Paragraph({
        spacing: { after: tw(2) },
        indent: { left: tw(indent) },
        border: { left: { style: BorderStyle.SINGLE, size: 8, color: LINE, space: 6 } },
        children: [run(c.author.name, { size: 9, bold: true }), ...(c.author.id === e.byId ? [run(" (posted this)", { size: 9, color: ACCENT })] : []), run(`: ${c.body.replace(/\s*\n+\s*/g, " ")}`, { size: 9 })],
      });
    out.push(new Paragraph({ keepNext: true, spacing: { before: tw(6), after: tw(2) }, children: [run("Discussion", { size: 8.5, bold: true, color: MUTED })] }));
    for (const c of e.discussion) {
      out.push(c.deletedAt ? new Paragraph({ indent: { left: tw(8) }, children: [run("Comment removed", { size: 9, color: MUTED })] }) : said(c, 8));
      for (const x of c.replies) out.push(said(x, 24));
    }
  }
  return out;
}

export async function renderReportDocx(r: ResearchReport): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [...cover(r)];
  if (r.summary) children.push(heading("What we set out to learn"), ...prose(r.summary));
  if (r.outcome) {
    children.push(heading("Conclusion"), ...prose(r.outcome.conclusion, { size: 10.5 }));
    if (r.outcome.nextSteps) children.push(heading("Next steps", { level: 2 }), ...prose(r.outcome.nextSteps));
  }
  if (r.people.length) children.push(...contribution(r));
  r.sections.forEach((s, i) => children.push(heading(`${s.no}  ${s.title}`, { pageBreakBefore: i === 0 }), ...s.entries.flatMap(entry)));
  if (r.milestones.length)
    children.push(
      heading("Milestones"),
      grid(
        [
          { label: "Milestone", width: 5 },
          { label: "Owner", width: 2.4 },
          { label: "Due", width: 1.9 },
          { label: "Status", width: 1.8 },
        ],
        r.milestones.map((m) => ({ cells: [m.title, m.owner || "–", m.due ? shortDate(m.due) : "–", m.status] })),
      ),
    );
  if (r.tasks.length)
    children.push(
      heading("Tasks and issues"),
      grid(
        [
          { label: "Number", width: 1.9 },
          { label: "Task", width: 4.3 },
          { label: "Assigned to", width: 2.4 },
          { label: "Due", width: 1.9 },
          { label: "Status", width: 1.8 },
        ],
        r.tasks.map((t) => ({ cells: [t.ref, t.title, t.people || "–", t.due ? shortDate(t.due) : "–", t.status], note: t.remark ? `Latest remark from ${t.remark}` : null })),
      ),
    );
  // Word needs a paragraph after a table that ends the document.
  children.push(spacer());
  const doc = new Document({
    creator: `${r.company} BOS`,
    title: `${r.name}: research report`,
    styles: { default: { document: { run: { font: "Arial", size: hp(10), color: INK }, paragraph: { spacing: { line: 268 } } } } },
    sections: [
      {
        properties: { page: { size: { width: tw(595.28), height: tw(841.89) }, margin: { top: tw(50), bottom: tw(54), left: tw(MARGIN), right: tw(MARGIN) } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  run(`${r.name.slice(0, 70)} · ${r.final ? "Final report" : "Working copy"} · ${shortDate(r.generatedAt)} · Page `, { size: 7.5, color: MUTED }),
                  new TextRun({ children: [PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: hp(7.5), color: MUTED }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
