import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { qtyInWords } from "../../src/common/terbilang.js";
import { inspectAttachment } from "../../src/modules/purchase-orders/attachment-check.js";

describe("jumlah dalam huruf", () => {
  it.each([
    [1n, "satu"],
    [10n, "sepuluh"],
    [11n, "sebelas"],
    [12n, "dua belas"],
    [20n, "dua puluh"],
    [21n, "dua puluh satu"],
    [100n, "seratus"],
    [111n, "seratus sebelas"],
    [1_000n, "seribu"],
    [1_100n, "seribu seratus"],
    [2_015n, "dua ribu lima belas"],
    [21_000n, "dua puluh satu ribu"],
    [100_000n, "seratus ribu"],
    [1_000_000n, "satu juta"],
    [1_001_001n, "satu juta seribu satu"],
    [2_000_000_000n, "dua miliar"],
  ])("%s", (value, words) => expect(qtyInWords(value * 1000n)).toBe(words));

  it("menyebut pecahan angka demi angka", () => {
    expect(qtyInWords(2_500n)).toBe("dua koma lima");
    expect(qtyInWords(50n)).toBe("nol koma nol lima");
    expect(qtyInWords(1_250n)).toBe("satu koma dua lima");
  });
});

describe("pemeriksaan lampiran", () => {
  const pdf = (body: string | Buffer, tail = "\n%%EOF\n") =>
    Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.from(body as string, "latin1"), Buffer.from(tail)]);
  /** Objek yang disembunyikan di object stream terkompresi, seperti yang ditulis pembuat PDF modern. */
  const packed = (objects: string, dictionary = "/Filter /FlateDecode", eol = "\n") =>
    pdf(
      Buffer.concat([
        Buffer.from(`5 0 obj\n<</Type /ObjStm /N 1 /First 4 ${dictionary}>>\nstream\r\n`),
        dictionary.includes("Flate") ? deflateSync(objects) : Buffer.from(objects),
        Buffer.from(`${eol}endstream\nendobj`),
      ]),
    );
  const problem = (content: Buffer) => {
    try {
      return inspectAttachment(content);
    } catch (error) {
      return (error as Error).message;
    }
  };

  it("mengenali jenis dari isinya, bukan dari nama berkas", () => {
    expect(problem(Buffer.from("ffd8ffe000104a464946ffd9", "hex"))).toBe("image/jpeg");
    expect(problem(pdf("1 0 obj<</Type /Catalog>>endobj"))).toBe("application/pdf");
    expect(problem(Buffer.from("MZ\x90\x00", "latin1"))).toContain("harus berupa foto");
    expect(problem(Buffer.from("ffd8ffe000104a464946", "hex"))).toContain("harus berupa foto");
    expect(problem(Buffer.alloc(0))).toContain("kosong");
  });

  it.each(["\n", "\r\n", ""])("membaca object stream yang utuh (akhir baris %j)", (eol) => {
    expect(problem(packed("1 0 <</Type /Page>>", undefined, eol))).toBe("application/pdf");
    expect(problem(packed("1 0 <</Type /Page>>", "", eol))).toBe("application/pdf");
  });

  it("menolak PDF berisi skrip, program, atau berkas lain, termasuk yang disembunyikan", () => {
    for (const name of ["JavaScript", "J#61vaScript", "Launch", "EmbeddedFile", "EmbeddedFiles", "RichMedia", "XFA", "SubmitForm"]) {
      expect(problem(pdf(`1 0 obj<</S /${name}>>endobj`)), name).toContain("berisi skrip");
      expect(problem(packed(`1 0 <</S /${name}>>`)), name).toContain("berisi skrip");
      expect(problem(packed(`1 0 <</S /${name}>>`, "")), name).toContain("berisi skrip");
    }
  });

  it("menolak PDF yang terkunci, terpotong, atau tidak bisa diperiksa", () => {
    expect(problem(pdf("trailer<</Encrypt 9 0 R>>"))).toContain("terkunci");
    expect(problem(pdf("1 0 obj<<>>endobj", ""))).toContain("terpotong");
    expect(problem(packed("x", "/Filter /LZWDecode"))).toContain("tidak bisa diperiksa");
    expect(problem(packed("x", "/Filter [/ASCII85Decode /FlateDecode]"))).toContain("tidak bisa diperiksa");
    expect(problem(packed("x", "/Filter /FlateDecode /DecodeParms <</Predictor 12>>"))).toContain("tidak bisa diperiksa");
    expect(problem(pdf("5 0 obj<</Type /ObjStm /Filter /FlateDecode>>\nstream\nrusak\nendstream"))).toContain("tidak bisa diperiksa");
    expect(problem(pdf("5 0 obj<</Type /Obj#53tm>>\nstream\nx\nendstream"))).toContain("tidak bisa diperiksa");
  });
});
