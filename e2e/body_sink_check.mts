// Проверка сборки тела ответа (src/viewer/bodySink.ts) в node: длина известна, неизвестна, неверна, ответ сжат.
//   npx --yes jiti@2 e2e/body_sink_check.mts
import { createBodySink, expectedLength } from "../src/viewer/bodySink";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) { failed++; console.log("FAIL", name); } else console.log("ok", name); };

function data(n: number) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (i * 31 + 7) & 255;
  return out;
}
function feed(expected: number | null, body: Uint8Array, chunk = 65536) {
  const sink = createBodySink(expected);
  for (let i = 0; i < body.length; i += chunk) sink.write(body.subarray(i, i + chunk));
  return sink.finish();
}
const same = (buf: ArrayBuffer, body: Uint8Array) => {
  if (buf.byteLength !== body.length) return false;
  const v = new Uint8Array(buf);
  for (let i = 0; i < v.length; i++) if (v[i] !== body[i]) return false;
  return true;
};
const fixed = (buf: ArrayBuffer) => !(buf as { resizable?: boolean }).resizable;

const body = data(3_000_017);
for (const [name, expected] of [["длина верна", body.length], ["длины нет", null], ["длина меньше", 1000], ["длина больше", body.length + 5000]] as const) {
  const out = feed(expected, body);
  check(`${name}: байты совпадают`, same(out, body));
  check(`${name}: буфер фиксированный`, fixed(out));
}
check("пустое тело", feed(null, new Uint8Array(0)).byteLength === 0);
check("один кусок больше начального буфера", same(feed(null, body, body.length), body));

const h = (o: Record<string, string>) => new Headers(o);
check("Content-Length", expectedLength(h({ "content-length": "123" })) === 123);
check("gzip — без длины", expectedLength(h({ "content-length": "123", "content-encoding": "gzip" })) === null);
check("identity — с длиной", expectedLength(h({ "content-length": "123", "content-encoding": "identity" })) === 123);
check("мусор — без длины", expectedLength(h({ "content-length": "12a" })) === null);
check("ноль — без длины", expectedLength(h({ "content-length": "0" })) === null);
check("нет заголовка", expectedLength(h({})) === null);

if (failed) { console.log(`FAIL: ${failed}`); process.exit(1); }
console.log("body_sink_check: ok");
