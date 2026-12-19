import { describe, expect, it } from "vitest";
import { contributions, percentages } from "@/modules/research/contribution";
import { mathRuns, prettyMath } from "@/modules/research/maths";
import { entryInput, fileType, youtubeId } from "@/modules/research/schema";
import { textBlocks, textRuns } from "@/modules/research/text";

const person = (key: string) => ({ key, name: key, active: true });

describe("contribution", () => {
  it("always adds up to 100", () => {
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentages([10, 5, 2, 2, 1])).toEqual([50, 25, 10, 10, 5]);
    expect(percentages([0, 0])).toEqual([0, 0]);
    for (const v of [[3, 7, 11, 2, 2, 5], [1, 999], [2, 2, 2, 2, 2, 2, 2]]) expect(percentages(v).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("counts posts by size, shares a finished task, and counts a discussion once per post", () => {
    const { people, total } = contributions({
      people: [person("a"), person("b"), person("c")],
      posts: [
        { by: "a", points: 10 },
        { by: "b", points: 2 },
      ],
      finishedTasks: [{ by: ["b", "c"] }],
      comments: [
        { by: "b", entryId: "1", entryBy: "a" },
        { by: "b", entryId: "1", entryBy: "a" },
        // Answering on your own post isn't extra work.
        { by: "a", entryId: "1", entryBy: "a" },
      ],
    });
    expect(people.map((p) => [p.key, p.points, p.tasks, p.discussions])).toEqual([
      ["a", 10, 0, 0],
      ["b", 5.5, 1, 1],
      ["c", 2.5, 1, 0],
    ]);
    expect(total).toBe(18);
    expect(people.map((p) => p.slot)).toEqual([1, 2, 3]);
  });

  it("keeps a person's colour when they are listed twice, and greys people after the eighth", () => {
    const { people } = contributions({ people: [..."aabcdefghi"].map(person), posts: [], comments: [], finishedTasks: [] });
    expect(people.map((p) => p.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);
  });
});

describe("formulas", () => {
  it("shows symbols", () => {
    expect(prettyMath("a*b >= sqrt(n)")).toBe("a × b ≥ √(n)");
    expect(prettyMath("\\frac{total}{n} \\leq \\alpha")).toBe("total/n ≤ α");
  });
  it("raises and lowers", () => {
    expect(mathRuns("x^2 + y_{n+1} = e^(-t)")).toEqual([
      { text: "x", level: "base" },
      { text: "2", level: "sup" },
      { text: " + y", level: "base" },
      { text: "n+1", level: "sub" },
      { text: " = e", level: "base" },
      { text: "-t", level: "sup" },
    ]);
  });
});

describe("text", () => {
  it("keeps lines, bullets and gaps", () => {
    expect(textBlocks("one\n- two\n\nthree")).toEqual([
      { kind: "p", text: "one", gap: false },
      { kind: "li", text: "two", gap: false },
      { kind: "p", text: "three", gap: true },
    ]);
  });
  it("finds bold words and addresses without the full stop after them", () => {
    expect(textRuns("see **this**: https://a.com/x?y=1.")).toEqual([
      { text: "see ", bold: false },
      { text: "this", bold: true },
      { text: ": ", bold: false },
      { text: "https://a.com/x?y=1", bold: false, href: "https://a.com/x?y=1" },
      { text: ".", bold: false },
    ]);
  });
});

describe("what can be posted", () => {
  it("knows YouTube addresses", () => {
    for (const u of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3", "https://youtu.be/dQw4w9WgXcQ?si=x", "https://youtube.com/shorts/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ"]) expect(youtubeId(u)).toBe("dQw4w9WgXcQ");
    for (const u of ["https://youtube.com/@channel", "https://notyoutube.com/watch?v=dQw4w9WgXcQ", "nonsense", null]) expect(youtubeId(u)).toBeNull();
  });
  it("refuses file types that can run code", () => {
    for (const n of ["a.html", "a.svg", "a.js", "a.exe", "noextension", "a.constructor"]) expect(fileType(n)).toBeNull();
    expect(fileType("Plan.PDF")).toEqual({ mime: "application/pdf", group: "document" });
  });
  it("asks for what each kind needs", () => {
    const bad = (v: object) => entryInput.safeParse({ title: "T", ...v }).error?.issues[0].path[0];
    expect(bad({ kind: "LINK" })).toBe("url");
    expect(bad({ kind: "YOUTUBE", url: "https://example.com" })).toBe("url");
    expect(bad({ kind: "PICTURE" })).toBe("fileIds");
    expect(bad({ kind: "REMARK" })).toBe("body");
    expect(bad({ kind: "MATH" })).toBe("formulas");
    expect(bad({ kind: "REMARK", body: "x", points: 7 })).toBe("points");
    expect(entryInput.parse({ kind: "DRIVE", title: "T", url: "drive.google.com/x", formulas: "y" })).toMatchObject({ url: "https://drive.google.com/x", formulas: undefined, points: 2, fileIds: [] });
  });
});
