// @vitest-environment node
//
// No mocks: builds a genuine .xlsx in memory and runs it through the real
// read-excel-file reader, so a library swap or upgrade that breaks parsing
// fails here rather than in a user's upload.
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { extractText } from "../upload-helpers";

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function inlineCell(ref: string, text: string): string {
  return `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
}

function buildXlsx(): Buffer {
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1">${inlineCell("A1", "Item")}${inlineCell("B1", "Amount")}</row>
<row r="2">${inlineCell("A2", "Lunch, team")}<c r="B2"><v>30.5</v></c></row>
<row r="3">${inlineCell("A3", "Taxi")}<c r="B3"><v>12</v></c></row>
</sheetData></worksheet>`;
  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Expenses" sheetId="1" r:id="rId1"/></sheets>
</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet),
  };
  return Buffer.from(zipSync(files));
}

describe("extractText with a real .xlsx", () => {
  it("returns the first sheet as CSV", async () => {
    expect(await extractText(buildXlsx(), XLSX_MIME)).toBe(
      'Item,Amount\n"Lunch, team",30.5\nTaxi,12',
    );
  });

  it("returns undefined for bytes that are not a spreadsheet", async () => {
    expect(await extractText(Buffer.from("not a zip"), XLSX_MIME)).toBeUndefined();
  });
});
