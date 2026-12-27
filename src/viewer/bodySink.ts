// Сборка тела ответа из кусков без второй полной копии (большие STL окна 3D — сотни МБ).
// Длина известна (Content-Length, без сжатия) — буфер выделяется сразу, куски пишутся прямо в него.
// Длины нет или она неверна — буфер растёт: по возможности на месте (resizable ArrayBuffer), иначе удвоением.
// В конце лишний хвост отрезается без копии там, где браузер это умеет (transferToFixedLength / transfer).

type Growable = ArrayBuffer & {
  resizable?: boolean;
  maxByteLength?: number;
  resize?: (n: number) => void;
  transfer?: (n?: number) => ArrayBuffer;
  transferToFixedLength?: (n?: number) => ArrayBuffer;
};

const START = 1 << 20; // без известной длины — с 1 МБ
const MAX_RESIZABLE = 1 << 30; // резерв адресов под рост на месте; больше — ростом с копией

/** Ожидаемая длина тела: Content-Length, если ответ не сжат (у сжатого там размер сжатых байтов) */
export function expectedLength(headers: Headers): number | null {
  const encoding = (headers.get("content-encoding") ?? "").trim().toLowerCase();
  if (encoding && encoding !== "identity") return null;
  const raw = headers.get("content-length");
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function allocate(size: number, growable: boolean): Growable {
  if (growable) {
    try {
      const Ctor = ArrayBuffer as unknown as new (n: number, o: { maxByteLength: number }) => Growable;
      const buf = new Ctor(size, { maxByteLength: Math.max(size, MAX_RESIZABLE) });
      if (buf.resizable) return buf;
    } catch { /* нет resizable или не хватило адресов — обычный буфер */ }
  }
  return new ArrayBuffer(size) as Growable;
}

export function createBodySink(expected: number | null) {
  let buf = allocate(expected ?? START, expected == null);
  let view = new Uint8Array(buf);
  let size = 0;

  const grow = (need: number) => {
    const next = Math.max(need, buf.byteLength * 2);
    if (buf.resizable && buf.resize && buf.maxByteLength && need <= buf.maxByteLength) {
      buf.resize(Math.min(next, buf.maxByteLength));
      view = new Uint8Array(buf);
      return;
    }
    const bigger = new ArrayBuffer(next) as Growable;
    const nextView = new Uint8Array(bigger);
    nextView.set(view.subarray(0, size));
    buf = bigger;
    view = nextView;
  };

  return {
    write(chunk: Uint8Array) {
      if (size + chunk.byteLength > buf.byteLength) grow(size + chunk.byteLength);
      view.set(chunk, size);
      size += chunk.byteLength;
    },
    get size() { return size; },
    /** Готовый буфер ровно по длине данных, фиксированного размера */
    finish(): ArrayBuffer {
      if (size === buf.byteLength && !buf.resizable) return buf;
      if (buf.transferToFixedLength) return buf.transferToFixedLength(size);
      if (buf.transfer && !buf.resizable) return buf.transfer(size);
      return buf.slice(0, size);
    },
  };
}
