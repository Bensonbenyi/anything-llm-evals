/* eslint-env jest */
/* 阶段 06 T1：埋点契约测试（EVAL_TRACING_ENABLED 关闭直通 / 开启时属性与返回值契约）。 */

const TRACING_PATH = "../../../server/utils/eval/tracing";

function freshTracing() {
  jest.resetModules();
  return require(TRACING_PATH);
}

describe("eval tracing contract", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.EVAL_TRACING_ENABLED;
    delete process.env.EVAL_TRACING_SAMPLE_RATE;
    delete process.env.PHOENIX_COLLECTOR_ENDPOINT;
    delete process.env.PHOENIX_PROJECT_NAME;
    delete global.__evalCapturedSpans;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.resetModules();
  });

  test("未开启时 withSpan 直通：返回原值、传入 noop span、无额外开销", async () => {
    delete process.env.EVAL_TRACING_ENABLED;
    const tracing = freshTracing();
    expect(tracing.isTracingEnabled()).toBe(false);
    const originalResult = { contextTexts: ["c"], sourceDocuments: [{ id: "d" }], scores: [0.5] };
    let seenSpan = null;
    const out = await tracing.withSpan(
      "retrieval.similarity_search",
      { runId: "r1", caseId: "q1" },
      { "retrieval.top_k": 4 },
      (span) => {
        seenSpan = span;
        return originalResult;
      }
    );
    expect(out).toBe(originalResult);
    expect(seenSpan).toBeTruthy();
    expect(() => {
      seenSpan.setAttribute("k", "v");
      seenSpan.setStatus({ code: 2 });
      seenSpan.recordException(new Error("x"));
      seenSpan.end();
    }).not.toThrow();
    // 关闭时 initTracing 返回 null，不创建任何 tracer
    expect(tracing.initTracing()).toBeNull();
  });

  test("未开启时异常原样抛出", async () => {
    const tracing = freshTracing();
    await expect(
      tracing.withSpan("x", {}, {}, async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
  });

  test("开启时：包装后的返回结构与原实现完全一致，并写入 span 属性", async () => {
    process.env.EVAL_TRACING_ENABLED = "true";
    process.env.PHOENIX_PROJECT_NAME = "test-project";
    global.__evalCapturedSpans = [];

    jest.doMock(
      "@opentelemetry/sdk-node",
      () => ({
        NodeSDK: class {
          start() {
            return this;
          }
          async shutdown() {}
        },
      }),
      { virtual: true }
    );
    jest.doMock(
      "@opentelemetry/exporter-trace-otlp-grpc",
      () => ({
        OTLPTraceExporter: class {
          constructor(opts) {
            this.opts = opts;
          }
        },
      }),
      { virtual: true }
    );
    jest.doMock(
      "@opentelemetry/resources",
      () => ({
        resourceFromAttributes: (a) => a,
      }),
      { virtual: true }
    );
    jest.doMock(
      "@arizeai/openinference-semantic-conventions",
      () => ({
        SEMRESATTRS_PROJECT_NAME: "openinference.project.name",
      }),
      { virtual: true }
    );
    jest.doMock(
      "@opentelemetry/api",
      () => ({
        trace: {
          getTracer: () => ({
            startActiveSpan: (name, cb) => {
              const span = {
                name,
                attributes: {},
                status: null,
                exceptions: [],
                ended: false,
                setAttribute(k, v) {
                  this.attributes[k] = v;
                },
                setStatus(s) {
                  this.status = s;
                },
                recordException(e) {
                  this.exceptions.push(e);
                },
                end() {
                  this.ended = true;
                },
              };
              global.__evalCapturedSpans.push(span);
              return cb(span);
            },
          }),
        },
      }),
      { virtual: true }
    );

    const tracing = freshTracing();
    expect(tracing.isTracingEnabled()).toBe(true);
    tracing.initTracing();

    const originalResult = {
      contextTexts: ["chunk-a"],
      sourceDocuments: [{ id: "d1", score: 0.9 }],
      scores: [0.9],
      message: null,
    };
    const out = await tracing.withSpan(
      "retrieval.similarity_search",
      { runId: "run-1", caseId: "q-1", variant: "baseline", corpusId: "corpus-x", apiKey: "should-not-leak" },
      {
        "openinference.span.kind": "RETRIEVER",
        "retrieval.candidates": JSON.stringify([{ chunk_id: "c1" }]),
      },
      async (span) => {
        span.setAttribute("retrieval.selected", JSON.stringify([{ chunk_id: "c1" }]));
        return originalResult;
      }
    );
    expect(out).toBe(originalResult);
    expect(out.contextTexts).toEqual(["chunk-a"]);
    expect(out.sourceDocuments).toEqual([{ id: "d1", score: 0.9 }]);
    expect(out.scores).toEqual([0.9]);
    expect(out.message).toBeNull();

    expect(global.__evalCapturedSpans).toHaveLength(1);
    const span = global.__evalCapturedSpans[0];
    expect(span.name).toBe("retrieval.similarity_search");
    expect(span.ended).toBe(true);
    expect(span.attributes["eval.run_id"]).toBe("run-1");
    expect(span.attributes["eval.case_id"]).toBe("q-1");
    expect(span.attributes["eval.variant"]).toBe("baseline");
    expect(span.attributes["eval.corpus_id"]).toBe("corpus-x");
    expect(span.attributes["openinference.span.kind"]).toBe("RETRIEVER");
    expect(span.attributes["retrieval.selected"]).toContain("c1");
    // 契约：ctx 里的非白名单字段（如密钥）绝不写入 span
    expect(JSON.stringify(span.attributes)).not.toContain("should-not-leak");
    expect(span.attributes.apiKey).toBeUndefined();

    await tracing.shutdownTracing();
  });

  test("开启时异常传播并记录 span 状态/异常", async () => {
    process.env.EVAL_TRACING_ENABLED = "true";
    global.__evalCapturedSpans = [];
    jest.doMock(
      "@opentelemetry/sdk-node",
      () => ({ NodeSDK: class { start() { return this; } async shutdown() {} } }),
      { virtual: true }
    );
    jest.doMock(
      "@opentelemetry/exporter-trace-otlp-grpc",
      () => ({ OTLPTraceExporter: class {} }),
      { virtual: true }
    );
    jest.doMock(
      "@opentelemetry/resources",
      () => ({ resourceFromAttributes: (a) => a }),
      { virtual: true }
    );
    jest.doMock(
      "@arizeai/openinference-semantic-conventions",
      () => ({ SEMRESATTRS_PROJECT_NAME: "openinference.project.name" }),
      { virtual: true }
    );
    jest.doMock(
      "@opentelemetry/api",
      () => ({
        trace: {
          getTracer: () => ({
            startActiveSpan: (name, cb) => {
              const span = {
                name,
                attributes: {},
                status: null,
                exceptions: [],
                ended: false,
                setAttribute(k, v) { this.attributes[k] = v; },
                setStatus(s) { this.status = s; },
                recordException(e) { this.exceptions.push(e); },
                end() { this.ended = true; },
              };
              global.__evalCapturedSpans.push(span);
              return cb(span);
            },
          }),
        },
      }),
      { virtual: true }
    );
    const tracing = freshTracing();
    tracing.initTracing();
    await expect(
      tracing.withSpan("rag.chat", { runId: "r2" }, {}, async () => {
        throw new Error("inner failure");
      })
    ).rejects.toThrow("inner failure");
    const span = global.__evalCapturedSpans[0];
    expect(span.ended).toBe(true);
    expect(span.exceptions).toHaveLength(1);
    expect(span.status).toEqual({ code: 2, message: "inner failure" });
    await tracing.shutdownTracing();
  });

  test("属性白名单与超长文本截断：不把密钥/长全文写入 span", () => {
    const tracing = freshTracing();
    const attrs = tracing.evalAttributes({
      runId: "r",
      caseId: "c",
      variant: "v",
      corpusId: "cor",
      apiKey: "sk-secret",
      authorization: "Bearer secret",
    });
    expect(attrs).toEqual({
      "eval.run_id": "r",
      "eval.case_id": "c",
      "eval.variant": "v",
      "eval.corpus_id": "cor",
    });
    const longText = "中".repeat(5000);
    const truncated = tracing.truncateText(longText);
    expect(truncated.length).toBeLessThan(600);
    expect(truncated).toContain("[truncated");
    expect(tracing.truncateText(null)).toBeNull();
    expect(tracing.truncateText("short")).toBe("short");
  });
});
