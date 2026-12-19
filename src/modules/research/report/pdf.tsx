/* eslint-disable jsx-a11y/alt-text -- react-pdf <Image> renders into a PDF, not HTML; it has no alt attribute. */
import "server-only";
import { Document, Image, Link, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { longDate, shortDate } from "@/platform/lib/dates";
import { registerFonts } from "@/modules/documents/render/pdf";
import { SCORING_NOTE } from "../contribution";
import { formulaLines, mathRuns } from "../maths";
import { textBlocks, textRuns } from "../text";
import { DECISION_COLOURS, REPORT_COLOURS, type ReportEntry, type ResearchReport } from "./model";

type Style = Exclude<NonNullable<React.ComponentProps<typeof View>["style"]>, readonly unknown[]>;
const lh = (size: number, factor = 1.3): Style => ({ fontSize: size, lineHeight: `${(size * factor).toFixed(2)}pt` });

const INK = "#0f1419";
const MUTED = "#536471";
const LINE = "#dfe5e8";
const SOFT = "#f5f8f9";
const ACCENT = "#0f6fb5";
const MARGIN = 46;
const WIDTH = 595.28 - MARGIN * 2;
const HEIGHT = 841.89;

/** The report fonts have no emoji and lack a few maths signs: emoji are dropped, the signs get the nearest reading. */
const SIGNS: Record<string, string> = { "⇒": "→", "⟹": "→", "−": "–", "∈": " in ", "∪": "U", "∀": "for all ", "∃": "exists ", "∝": "~", "∇": "grad ", "✓": "•", "✔": "•", "\t": "  " };
function clean(s: string): string {
  // Bengali য়, ড় and ঢ় typed as a letter plus a dot: the font only places the dot right in the single character.
  return s.replace(/\u09AF\u09BC/g, "\u09DF").replace(/\u09A1\u09BC/g, "\u09DC").replace(/\u09A2\u09BC/g, "\u09DD").replace(/[⇒⟹−∈∪∀∃∝∇✓✔\t]/g, (c) => SIGNS[c]).replace(/\p{Extended_Pictographic}|[\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}]/gu, (c) => (c === "©" || c === "®" || c === "™" ? c : ""));
}
/** Long addresses may break anywhere; ordinary words never do. */
const breakLong = (word: string | null) => (word && word.length > 38 ? (word.match(/.{1,24}/gu) ?? [word]) : [word ?? ""]);
const T = (props: React.ComponentProps<typeof Text>) => <Text hyphenationCallback={breakLong} {...props} />;

function Runs({ text, style }: { text: string; style?: Style }) {
  return (
    <T style={style}>
      {textRuns(clean(text)).map((r, i) =>
        r.href ? (
          <Link key={i} src={r.href} style={{ color: ACCENT, textDecoration: "none" }}>
            {r.text}
          </Link>
        ) : (
          <Text key={i} style={r.bold ? { fontWeight: 700 } : undefined}>
            {r.text}
          </Text>
        ),
      )}
    </T>
  );
}

function Prose({ text, size = 9.5 }: { text: string | null; size?: number }) {
  return (
    <View>
      {textBlocks(text).map((b, i) =>
        b.kind === "li" ? (
          <View key={i} style={{ flexDirection: "row", marginTop: b.gap ? 5 : 1.5 }}>
            <Text style={{ ...lh(size), width: 12 }}>•</Text>
            <Runs text={b.text} style={{ ...lh(size), flex: 1 }} />
          </View>
        ) : (
          <Runs key={i} text={b.text} style={{ ...lh(size), marginTop: i === 0 ? 0 : b.gap ? 6 : 1.5 }} />
        ),
      )}
    </View>
  );
}

function SectionTitle({ id, no, children, count }: { id?: string; no?: number; children: string; count?: number }) {
  return (
    <View id={id} minPresenceAhead={70} style={{ flexDirection: "row", alignItems: "center", marginTop: 22, marginBottom: 9, paddingBottom: 6, borderBottomWidth: 1.2, borderBottomColor: INK, borderBottomStyle: "solid" }}>
      {no !== undefined && <Text style={{ ...lh(15, 1.15), fontWeight: 700, color: ACCENT, width: 22 }}>{no}</Text>}
      <Text style={{ ...lh(15, 1.15), fontWeight: 700, flex: 1 }}>{children}</Text>
      {count !== undefined && <Text style={{ ...lh(8.5), color: MUTED }}>{count === 1 ? "1 entry" : `${count} entries`}</Text>}
    </View>
  );
}

const Label = ({ children }: { children: string }) => <Text style={{ ...lh(7.5), fontWeight: 700, color: MUTED, marginBottom: 3 }}>{children}</Text>;

function Cover({ r }: { r: ResearchReport }) {
  const facts: [string, string][] = [
    ["Project code", r.code],
    ["Started", longDate(r.startOn)],
    r.outcome ? ["Finished", `${longDate(r.outcome.at)}${r.outcome.by ? ` by ${r.outcome.by}` : ""}`] : ["Target date", r.targetOn ? longDate(r.targetOn) : "Not set"],
  ];
  const d = r.outcome ? DECISION_COLOURS[r.outcome.decision] : DECISION_COLOURS.LATER;
  return (
    <View>
      <View style={{ backgroundColor: INK, color: "#ffffff", marginHorizontal: -MARGIN, marginTop: -44, paddingHorizontal: MARGIN, paddingTop: 40, paddingBottom: 26 }}>
        <Text style={{ ...lh(9.5), color: "#b9c4cb" }}>{clean(r.company)} · Research report</Text>
        <T style={{ ...lh(26, 1.16), fontWeight: 700, marginTop: 8 }}>{clean(r.name)}</T>
        <View style={{ flexDirection: "row", marginTop: 13 }}>
          <Text style={{ ...lh(9.5), fontWeight: 700, color: d.fg, backgroundColor: d.bg, paddingHorizontal: 9, paddingTop: 3, paddingBottom: 4, borderRadius: 9 }}>{r.outcome ? `Decision: ${r.outcome.label}` : "Working copy: no final conclusion yet"}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", marginTop: 16, gap: 18 }}>
        {facts.map(([k, v]) => (
          <View key={k} style={{ flex: 1 }}>
            <Label>{k}</Label>
            <Text style={lh(9.5)}>{clean(v)}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", marginTop: 16, borderWidth: 0.7, borderColor: LINE, borderStyle: "solid", borderRadius: 6, backgroundColor: SOFT }}>
        {r.stats.map((s, i) => (
          <View key={s.label} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 12, borderLeftWidth: i ? 0.7 : 0, borderLeftColor: LINE, borderLeftStyle: "solid" }}>
            <Text style={{ ...lh(19, 1.15), fontWeight: 700 }}>{s.value}</Text>
            <Text style={{ ...lh(8.5), color: MUTED }}>{s.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function ContributionBlock({ r }: { r: ResearchReport }) {
  const parts = r.people.filter((p) => p.points > 0);
  const sum = parts.reduce((a, p) => a + p.points, 0);
  return (
    <View wrap={r.people.length > 12}>
      <SectionTitle>Who contributed</SectionTitle>
      {sum > 0 && (
        <View style={{ flexDirection: "row", gap: 2, marginBottom: 9 }}>
          {parts.map((p) => (
            <View key={p.key} style={{ width: (p.points / sum) * (WIDTH - 2 * (parts.length - 1)), height: 14, backgroundColor: REPORT_COLOURS[p.slot], borderRadius: 3 }} />
          ))}
        </View>
      )}
      <Grid
        cols={[
          { label: "Member", flex: 5 },
          { label: "Posts", flex: 1.4, right: true },
          { label: "Tasks done", flex: 1.8, right: true },
          { label: "Discussions", flex: 1.9, right: true },
          { label: "Share", flex: 1.4, right: true },
        ]}
        rows={r.people.map((p) => ({ key: p.key, dot: REPORT_COLOURS[p.slot], cells: [p.name, String(p.posts), String(p.tasks), String(p.discussions), `${p.percent}%`] }))}
      />
      <Text style={{ ...lh(7.5), color: MUTED, marginTop: 5 }}>{SCORING_NOTE}</Text>
    </View>
  );
}

type GridCol = { label: string; flex: number; right?: boolean };
function Grid({ cols, rows }: { cols: GridCol[]; rows: { key: string; cells: string[]; dot?: string; note?: string | null }[] }) {
  const box = (c: GridCol): Style => ({ flexGrow: c.flex, flexShrink: 1, flexBasis: 0, paddingHorizontal: 6, textAlign: c.right ? "right" : "left" });
  return (
    <View>
      <View style={{ flexDirection: "row", backgroundColor: SOFT, paddingVertical: 5, borderBottomWidth: 0.7, borderBottomColor: LINE, borderBottomStyle: "solid" }}>
        {cols.map((c) => (
          <View key={c.label} style={box(c)}>
            <Text style={{ ...lh(8), fontWeight: 700, color: MUTED }}>{c.label}</Text>
          </View>
        ))}
      </View>
      {rows.map((row) => (
        <View key={row.key} wrap={false} style={{ borderBottomWidth: 0.5, borderBottomColor: LINE, borderBottomStyle: "solid", paddingVertical: 5 }}>
          <View style={{ flexDirection: "row" }}>
            {cols.map((c, i) => (
              <View key={c.label} style={{ ...box(c), flexDirection: "row", justifyContent: c.right ? "flex-end" : "flex-start" }}>
                {i === 0 && row.dot && <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: row.dot, marginRight: 6, marginTop: 2.6 }} />}
                <T style={{ ...lh(9), flexShrink: 1 }}>{clean(row.cells[i] ?? "")}</T>
              </View>
            ))}
          </View>
          {row.note && <T style={{ ...lh(8), color: MUTED, paddingHorizontal: 6, marginTop: 2 }}>{clean(row.note)}</T>}
        </View>
      ))}
    </View>
  );
}

const INDENT = 14;
/** Short enough to keep on one page, counting long lines that will wrap. */
const keepsTogether = (text: string) => formulaLines(text).reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 70)), 0) <= 20;

function Formulas({ text }: { text: string }) {
  const lines = formulaLines(text);
  return (
    <View wrap={!keepsTogether(text)} style={{ backgroundColor: SOFT, borderLeftWidth: 2.5, borderLeftColor: ACCENT, borderLeftStyle: "solid", borderRadius: 3, paddingVertical: 8, paddingHorizontal: 12, marginTop: 7, marginLeft: INDENT }}>
      {lines.map((line, i) => (
        <T key={i} style={{ ...lh(11.5, 1.6), fontStyle: "italic" }}>
          {mathRuns(clean(line)).map((run, j) => (
            <Text key={j} style={run.level === "base" ? undefined : { fontSize: 8, verticalAlign: run.level === "sup" ? "super" : "sub" }}>
              {run.text}
            </Text>
          ))}
        </T>
      ))}
    </View>
  );
}

/** Rows of pictures: one large, or two side by side. */
function pictureRows(images: ReportEntry["images"]) {
  return images.length < 2 ? [images] : Array.from({ length: Math.ceil(images.length / 2) }, (_, i) => images.slice(i * 2, i * 2 + 2));
}

function PictureRow({ row, one }: { row: ReportEntry["images"]; one: boolean }) {
  const boxW = one ? WIDTH - INDENT : (WIDTH - INDENT - 10) / 2;
  const boxH = one ? 300 : 190;
  return (
    <View wrap={false} style={{ flexDirection: "row", gap: 10, marginTop: 8, marginLeft: INDENT }}>
      {row.map(({ name, image }, i) => {
        const ratio = (image.width || 4) / (image.height || 3);
        const w = Math.min(boxW, boxH * ratio);
        return (
          <View key={i} style={{ width: boxW }}>
            <Image src={{ data: image.data, format: image.format }} style={{ width: w, height: w / ratio, borderRadius: 3 }} />
            <T style={{ ...lh(7.5), color: MUTED, marginTop: 3 }}>{clean(name)}</T>
          </View>
        );
      })}
    </View>
  );
}

function Discussion({ e }: { e: ReportEntry }) {
  if (!e.discussion.length) return null;
  const line = (c: { author: { id: string; name: string }; body: string }) => (
    <T style={lh(8.5, 1.35)}>
      <Text style={{ fontWeight: 700 }}>{clean(c.author.name)}</Text>
      {c.author.id === e.byId && <Text style={{ color: ACCENT }}> (posted this)</Text>}
      <Text>: {clean(c.body)}</Text>
    </T>
  );
  return (
    <View style={{ marginTop: 9, marginLeft: INDENT, backgroundColor: SOFT, borderRadius: 4, paddingVertical: 7, paddingHorizontal: 10 }}>
      <Label>Discussion</Label>
      {e.discussion.map((c) => (
        <View key={c.id} style={{ marginTop: 3 }}>
          {c.deletedAt ? <Text style={{ ...lh(8.5), color: MUTED }}>Comment removed</Text> : line(c)}
          {c.replies.map((x) => (
            <View key={x.id} style={{ marginLeft: 12, marginTop: 2, paddingLeft: 8, borderLeftWidth: 1, borderLeftColor: "#c5d0d6", borderLeftStyle: "solid" }}>
              {line(x)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * One post. Its parts are direct children of one View, and that View is a direct child of the page: react-pdf squashes
 * an unsplittable block at the foot of a page, instead of moving it to the next one, when it is the first thing in a nested View.
 */
function Entry({ e, heading }: { e: ReportEntry; heading?: React.ReactNode }) {
  // The headings stay on the same page as the first thing under them: a formula block, or the first pictures.
  const headFormulas = e.formulas && keepsTogether(e.formulas) ? e.formulas : null;
  const rows = e.images.length ? pictureRows(e.images) : [];
  const one = e.images.length === 1;
  const headPictures = rows.length > 0 && !e.formulas && !e.body;
  return (
    <View style={{ marginBottom: 15 }}>
      <View minPresenceAhead={headFormulas || headPictures ? undefined : 36} wrap={false} style={{ marginBottom: 4 }}>
        {heading}
        <View style={{ flexDirection: "row" }}>
          <Text style={{ ...lh(11), fontWeight: 700, color: ACCENT, width: 30 }}>{e.no}</Text>
          <View style={{ flex: 1 }}>
            <T style={{ ...lh(11), fontWeight: 700 }}>{clean(e.title)}</T>
            <Text style={{ ...lh(8), color: MUTED }}>
              {clean(e.by)} · {shortDate(e.at)}
            </Text>
          </View>
        </View>
        {e.url && (
          <Link src={e.url} style={{ ...lh(9), color: ACCENT, textDecoration: "none", marginTop: 4, marginLeft: INDENT }}>
            {e.url.length > 92 ? `${e.url.slice(0, 89)}…` : e.url}
          </Link>
        )}
        {headFormulas && <Formulas text={headFormulas} />}
        {headPictures && <PictureRow row={rows[0]} one={one} />}
      </View>
      {e.formulas && !headFormulas && <Formulas text={e.formulas} />}
      {e.body && (
        <View style={{ marginTop: e.formulas ? 3 : 0, marginLeft: INDENT }}>
          <Prose text={e.body} />
        </View>
      )}
      {(headPictures ? rows.slice(1) : rows).map((row, i) => (
        <PictureRow key={i} row={row} one={one} />
      ))}
      {e.files.map((f, i) => (
        <View key={f.url} wrap={false} style={{ flexDirection: "row", marginTop: i ? 2 : 4, marginLeft: INDENT }}>
          <Text style={{ ...lh(9), width: 12, color: MUTED }}>•</Text>
          <T style={{ ...lh(9), flex: 1 }}>
            <Link src={f.url} style={{ color: ACCENT, textDecoration: "none" }}>
              {clean(f.name)}
            </Link>
            <Text style={{ color: MUTED }}> ({f.size})</Text>
          </T>
        </View>
      ))}
      <Discussion e={e} />
    </View>
  );
}

function ReportDocument({ r }: { r: ResearchReport }) {
  return (
    <Document title={`${r.name}: research report`} author={r.company} creator={`${r.company} BOS`} producer={`${r.company} BOS`}>
      <Page size="A4" style={{ fontFamily: ["Arimo", "NotoSansBengali"] as unknown as string, ...lh(9.5), color: INK, paddingTop: 44, paddingBottom: 54, paddingHorizontal: MARGIN }}>
        {/* Placed from the top: "bottom" is measured against the unsplit content, so it lands off the page in long reports. */}
        <View fixed style={{ position: "absolute", top: HEIGHT - 34, left: MARGIN, right: MARGIN, flexDirection: "row", ...lh(7.5), color: MUTED }}>
          <Text style={{ flex: 1 }}>
            {clean(r.name).slice(0, 70)} · {r.final ? "Final report" : "Working copy"} · {shortDate(r.generatedAt)}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
        <Cover r={r} />
        {r.summary && (
          <View>
            <SectionTitle>What we set out to learn</SectionTitle>
            <Prose text={r.summary} />
          </View>
        )}
        {r.outcome && (
          <View>
            <SectionTitle>Conclusion</SectionTitle>
            <Prose text={r.outcome.conclusion} size={10} />
            {r.outcome.nextSteps && (
              <View style={{ marginTop: 12, borderLeftWidth: 2.5, borderLeftColor: ACCENT, borderLeftStyle: "solid", paddingLeft: 11 }}>
                <Text minPresenceAhead={30} style={{ ...lh(11), fontWeight: 700, marginBottom: 4 }}>
                  Next steps
                </Text>
                <Prose text={r.outcome.nextSteps} />
              </View>
            )}
          </View>
        )}
        {r.people.length > 0 && <ContributionBlock r={r} />}
        {r.sections.length > 0 && (
          <View wrap={false}>
            <SectionTitle>What&apos;s inside</SectionTitle>
            {r.sections.map((s) => (
              <Link key={s.kind} src={`#s-${s.kind}`} style={{ color: INK, textDecoration: "none" }}>
                <Text style={lh(9.5, 1.6)}>
                  <Text style={{ color: ACCENT, fontWeight: 700 }}>{s.no} </Text>
                  {s.title} <Text style={{ color: MUTED }}>({s.entries.length})</Text>
                </Text>
              </Link>
            ))}
          </View>
        )}
        {r.sections.flatMap((s) =>
          s.entries.map((e, i) => (
            <Entry
              key={e.id}
              e={e}
              heading={
                i === 0 ? (
                  <SectionTitle id={`s-${s.kind}`} no={s.no} count={s.entries.length}>
                    {s.title}
                  </SectionTitle>
                ) : undefined
              }
            />
          )),
        )}
        {r.milestones.length > 0 && (
          <View>
            <SectionTitle>Milestones</SectionTitle>
            <Grid
              cols={[
                { label: "Milestone", flex: 5 },
                { label: "Owner", flex: 2.4 },
                { label: "Due", flex: 1.8 },
                { label: "Status", flex: 1.8 },
              ]}
              rows={r.milestones.map((m, i) => ({ key: String(i), cells: [m.title, m.owner || "–", m.due ? shortDate(m.due) : "–", m.status] }))}
            />
          </View>
        )}
        {r.tasks.length > 0 && (
          <View>
            <SectionTitle>Tasks and issues</SectionTitle>
            <Grid
              cols={[
                { label: "Number", flex: 1.9 },
                { label: "Task", flex: 4.3 },
                { label: "Assigned to", flex: 2.4 },
                { label: "Due", flex: 1.8 },
                { label: "Status", flex: 1.8 },
              ]}
              rows={r.tasks.map((t) => ({ key: t.ref, cells: [t.ref, t.title, t.people || "–", t.due ? shortDate(t.due) : "–", t.status], note: t.remark ? `Latest remark from ${t.remark}` : null }))}
            />
          </View>
        )}
      </Page>
    </Document>
  );
}

export async function renderReportPdf(r: ResearchReport): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<ReportDocument r={r} />);
}
