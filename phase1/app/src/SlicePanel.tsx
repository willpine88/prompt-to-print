import { Canvas, Text, View, cleanup, computed, effect, signal, untracked, type ViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import type { ClickerSpec } from "./model";
import { requestSlice, SliceError, type Sample, type SliceResult } from "./SliceClient";
import { layerBounds, drawLayer } from "./SlicePreview";
import { PrintHandoff } from "./PrintHandoff";

const ink = "#192f38", teal = "#006c60";
const small = { color: "#50666e", fontSize: 13 };
const row = { flexDirection: "row", alignItems: "center", gap: 10 } as const;
const decimal = (value: number) => value.toFixed(2).replace(".", ",");

function Control(p: { label: string; primary?: boolean; disabled?: boolean; run: () => void }) {
  return (
    <Button onPress={p.run} disabled={p.disabled} class="hover:opacity-80 active:opacity-70 disabled:opacity-40"
      style={{ padding: 10, borderRadius: 7, backgroundColor: p.primary ? teal : "#e7efef" }}>
      <Text style={{ color: p.primary ? "#ffffff" : ink, fontSize: 14, fontWeight: 600 }}>{p.label}</Text>
    </Button>
  );
}

function estimates(job: SliceResult) {
  const seconds = job.seconds == null ? null : Math.round(job.seconds);
  const time = seconds == null ? "chưa rõ" : Math.floor(seconds / 60) + " phút " + seconds % 60 + " giây";
  const mass = job.grams == null ? "chưa rõ" : decimal(job.grams) + " g";
  return job.layers + " lớp   ·   Ước tính từ Bambu Studio: thời gian " + time + "   ·   Nhựa " + mass;
}

function Layers(p: { samples: Sample[] }) {
  const index = signal(0);
  const frame = computed(() => layerBounds(p.samples));
  const layer = computed(() => p.samples[index()]);
  return (
    <View style={{ gap: 8 }}>
      <View style={row}>
        <Text style={{ ...small, flex: 1 }}>{"Đường đùn lấy mẫu · Nhìn từ trên · Z " + decimal(layer().z) + " mm"}</Text>
        <Control label="Mẫu trước" run={() => index.set(index() - 1)} disabled={index() === 0} />
        <Text style={{ fontSize: 14, color: ink }}>{(index() + 1) + " / " + p.samples.length}</Text>
        <Control label="Mẫu sau" run={() => index.set(index() + 1)} disabled={index() + 1 >= p.samples.length} />
      </View>
      <Canvas testID="slice-layer" accessibilityLabel="Đường đùn trích từ gói đã cắt lớp"
        style={{ height: 184 }} draw={(ctx, size) => drawLayer(ctx, size, frame(), layer())} />
      <Text style={small}>Chỉ hiển thị một phần đường đùn. Kiểm tra toàn bộ gói trong Bambu Studio trước khi in.</Text>
    </View>
  );
}

type InputState = { spec: ClickerSpec; profile: string };

export function SlicePanel(p: InputState) {
  const pairing = signal("");
  const pending = signal<AbortController | null>(null);
  const result = signal<(InputState & { job: SliceResult }) | null>(null);
  const message = signal(""), failed = signal(false);
  let panel: ViewRef | undefined;
  const current = computed(() => {
    const value = result();
    return value && value.spec === p.spec && value.profile === p.profile ? value.job : null;
  });

  function invalidate(reason: string) {
    const active = pending();
    pending.set(null);
    active?.abort();
    result.set(null);
    failed.set(false);
    message.set(reason);
  }
  // Drop, rather than cache, results when the inputs change. Even undoing an
  // edit must not revive a previously confirmed slice or an in-flight request.
  effect(() => {
    const { spec, profile } = p;
    return () => untracked(() => {
      if (spec !== p.spec || profile !== p.profile) {
        const wasActive = pending() || result();
        invalidate(wasActive ? "Mẫu hoặc cấu hình đã thay đổi. Cần cắt lớp lại." : "");
      }
    });
  });
  cleanup(() => pending()?.abort());

  async function slice() {
    if (pending()) return;
    invalidate("Đang cắt lớp trên máy…");
    const { spec, profile } = p;
    const controller = new AbortController();
    pending.set(controller);
    try {
      const job = await requestSlice(spec, profile, pairing(), controller.signal);
      if (controller.signal.aborted || pending() !== controller || spec !== p.spec || profile !== p.profile) return;
      result.set({ spec, profile, job });
      message.set("Đã lưu gói xem thử tại PromptToPrint/slices. Chưa gửi tới máy in.");
      panel?.reveal();
    } catch (error) {
      if (controller.signal.aborted || pending() !== controller) return;
      failed.set(true);
      message.set(error instanceof SliceError ? error.message : "Không thể cắt lớp. Mẫu vẫn được giữ nguyên.");
    } finally {
      if (pending() === controller) pending.set(null);
    }
  }

  return (
    <View testID="slice-panel" ref={node => { panel = node; }}
      style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 18, gap: 12 }}>
      <View style={row}>
        <Text style={{ fontSize: 19, fontWeight: 650, color: ink }}>Cắt lớp trên máy</Text>
        <Text style={{ color: teal, fontSize: 12, fontWeight: 700 }}>CHỈ XEM THỬ</Text>
      </View>
      <Text style={{ color: ink, fontSize: 15, fontWeight: 600 }}>Bambu Lab A2L · Đầu phun 0,4 mm · Bambu PLA Basic · 0,20 mm Standard · Textured PEI Plate</Text>
      <Text style={small}>Trong thư mục ứng dụng, chạy node phase3/slicer/server.mjs rồi dán mã phiên. Cần Bambu Studio 02.09.02.65. Xem cách đặt PTP_BAMBU_STUDIO trong phase3/slicer/README.md.</Text>
      <Text style={small}>Bấm Cắt lớp để gửi thông số, chữ trên nắp và cấu hình đến dịch vụ trên máy này (cổng 43128). Bambu Studio sẽ tự sắp lại thân và nắp.</Text>
      <View style={row}>
        <Input testID="slice-pairing" masked value={pairing()} autoCorrect={false} autoCapitalize="none"
          autoComplete="off" placeholder="Mã phiên cắt lớp" accessibilityLabel="Mã phiên cắt lớp"
          readonly={!!pending()} onChange={e => { invalidate(""); pairing.set(e.value); }}
          style={{ flex: 1, height: 38, padding: 8, borderRadius: 8, backgroundColor: "#f1f5f4", fontSize: 14, color: ink }} />
        <Control label="Xóa mã" run={() => { invalidate(""); pairing.set(""); }} disabled={!!pending() || !pairing()} />
        {pending() ? <Control label="Hủy cắt lớp" run={() => invalidate("Đã dừng chờ cắt lớp.")} />
          : <Control label="Cắt lớp" primary run={slice} />}
      </View>
      {message() ? <Text testID="slice-status" style={{ color: failed() ? "#a02a24" : teal, fontSize: 14 }}>{message()}</Text> : null}
      {current() ? (
        <View style={{ gap: 10 }}>
          <Text testID="slice-estimates" style={{ color: ink, fontSize: 16, fontWeight: 600 }}>{estimates(current()!)}</Text>
          <Text style={{ ...small, color: "#814512" }}>Bản thử nghiệm ghi nhận lỗi T65535 và thiếu mã máy A2L. Chỉ xem trước, không dùng gói này để in.</Text>
          {current()!.preview.length ? <Layers samples={current()!.preview} />
            : <Text style={small}>Không có dữ liệu xem lớp. Mở gói trong Bambu Studio để kiểm tra.</Text>}
        </View>
      ) : null}
      <PrintHandoff job={current()} />
    </View>
  );
}
