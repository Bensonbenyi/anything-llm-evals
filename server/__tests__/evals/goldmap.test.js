/* eslint-env jest */
/* 阶段 06 T1：gold chunk 重映射的纯函数辅助测试。 */

const {
  uuidv5Url,
  deriveCorpusDocId,
  normalizeChunkTextForMatch,
} = require("../../../evals/harness/lib/goldmap");

describe("goldmap pure helpers", () => {
  test("uuidv5Url 与 RFC 4122 URL 命名空间一致（vector-cache 文件 key）", () => {
    expect(uuidv5Url("hello")).toBe("074171de-bc84-5ea4-b636-1135477620e1");
    expect(uuidv5Url("custom-documents/d1-001.pdf-7f4ab7fd-e94d-40c7-89fc-ff49fe6b5626.json")).toBe(
      "95d559bd-2695-506e-9da2-ebe64d9f280b"
    );
  });

  test("deriveCorpusDocId 按 manifest 输出文件名归属语料文档", () => {
    const manifestDocs = [
      { id: "d1-001", output: "files/d1-001.pdf" },
      { id: "d1-003", output: "files/d1-003.xlsx" },
      { id: "d2-001", output: "files/d2-001.md" },
    ];
    expect(deriveCorpusDocId("custom-documents/d1-001.pdf-7f4ab7fd-e94d-40c7-89fc-ff49fe6b5626.json", manifestDocs)).toBe("d1-001");
    expect(deriveCorpusDocId("d1-003.xlsx-4772/sheet-L5-aa.json", manifestDocs)).toBe("d1-003");
    expect(deriveCorpusDocId("custom-documents/unknown.pdf-123.json", manifestDocs)).toBeNull();
  });

  test("normalizeChunkTextForMatch 剥离 document_metadata 头（时间戳不同仍可匹配）", () => {
    const frozen = "<document_metadata>\nsourceDocument: d1-001.pdf\npublished: 12/18/2026, 9:37:30 AM\n</document_metadata>\n\n正文内容";
    const reingested = "<document_metadata>\nsourceDocument: d1-001.pdf\npublished: 12/19/2026, 7:52:00 AM\n</document_metadata>\n\n正文内容";
    expect(normalizeChunkTextForMatch(frozen)).toBe("正文内容");
    expect(normalizeChunkTextForMatch(frozen)).toBe(normalizeChunkTextForMatch(reingested));
    expect(normalizeChunkTextForMatch("普通文本")).toBe("普通文本");
  });
});
