import { Canvas, Scroll, Storage, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { mkdir, writeFile } from "fs/promises";
import { DEFAULT_SPEC, parsePrompt, to3mf, validateSpec, type ClickerSpec } from "./model";
import { drawPlan } from "./plan";

const slot = "clicker.v1";
const sample = "Tạo clicker 32x30x10 mm, lỗ switch 14 mm, thành 2 mm, chữ DEMO";
const ink = "#192f38", muted = "#50666e", teal = "#006c60";
const small = { color: muted, fontSize: 13 };
const bold = { color: ink, fontWeight: 650, fontSize: 16 };
const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
const mm = (...values: number[]) => values.map(n => Number(n.toFixed(3))).join(" × ") + " mm";

function Action(p: { title: string; run: () => void; primary?: boolean; disabled?: boolean }) {
  return (
    <Button onPress={p.run} disabled={p.disabled} class="hover:opacity-80 active:opacity-70 disabled:opacity-40"
      style={{ padding: 10, borderRadius: 7, backgroundColor: p.primary ? teal : "#e7efef", alignItems: "center" }}>
      <Text style={{ fontSize: 14, fontWeight: 600, color: p.primary ? "#ffffff" : ink }}>{p.title}</Text>
    </Button>
  );
}

export function Studio() {
  const spec = signal<ClickerSpec>(DEFAULT_SPEC);
  const prompt = signal("");
  const undo = signal<ClickerSpec[]>([]);
  const redo = signal<ClickerSpec[]>([]);
  const busy = signal(false);
  const notice = signal("Nhập lệnh hoặc chọn một ví dụ.");
  const failed = signal(false);

  function report(text: string, error = false) {
    failed.set(error);
    notice.set(text);
  }
  function check(next: ClickerSpec) {
    const errors = validateSpec(next);
    if (errors.length) throw new Error(errors.join(" "));
  }
  function commit(next: ClickerSpec, message: string) {
    check(next);
    if (JSON.stringify(next) !== JSON.stringify(spec())) {
      undo.set([...undo().slice(-39), spec()]);
      redo.set([]);
      spec.set(next);
    }
    prompt.set("");
    report(message);
  }
  function apply(text: string) {
    if (busy()) return;
    try {
      commit(parsePrompt(text, spec()), "Đã áp dụng. Kiểm tra kích thước bên phải.");
    } catch (error) {
      report(error instanceof Error ? error.message : "Không đọc được lệnh.", true);
    }
  }
  function history(back: boolean) {
    const from = back ? undo : redo, to = back ? redo : undo;
    const next = from().at(-1);
    if (!next || busy()) return;
    to.set([...to(), spec()]);
    from.set(from().slice(0, -1));
    spec.set(next);
    prompt.set("");
    report(back ? "Đã hoàn tác." : "Đã làm lại.");
  }

  async function file(action: "save" | "open" | "export") {
    if (busy()) return;
    busy.set(true);
    try {
      if (action === "open") {
        const saved = await Storage.getItem(slot);
        if (!saved) return report("Chưa có bản lưu.", true);
        commit(JSON.parse(saved), "Đã mở bản lưu.");
      } else {
        const current = spec();
        check(current);
        if (action === "save") {
          await Storage.setItem(slot, JSON.stringify(current));
          report("Đã lưu bản nháp trên máy.");
        } else {
          const bytes = to3mf(current);
          const folder = "${homeDir}/PromptToPrint";
          const name = "clicker-" + Date.now() + ".3mf";
          await mkdir(folder, { recursive: true });
          await writeFile(folder + "/" + name, bytes);
          report("Đã xuất vào thư mục cá nhân: PromptToPrint/" + name);
        }
      }
    } catch (error) {
      report("Không thể xử lý tệp. " + (error instanceof Error ? error.message : "Hãy thử lại."), true);
    } finally {
      busy.set(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#f1f5f4" }}>
      <View style={{ ...row, padding: 18, backgroundColor: "#ffffff", justifyContent: "space-between" }}>
        <Text style={{ ...bold, fontSize: 21 }}>Prompt to Print</Text>
        <View style={row}>
          <Action title="Hoàn tác" run={() => history(true)} disabled={busy() || !undo().length} />
          <Action title="Làm lại" run={() => history(false)} disabled={busy() || !redo().length} />
          <Action title="Mặc định" run={() => commit(DEFAULT_SPEC, "Đã đặt lại mẫu.")} disabled={busy()} />
          <Action title="Xuất 3MF" run={() => file("export")} primary disabled={busy()} />
        </View>
      </View>
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: 20 }}>
        <View style={{ flexDirection: "row", gap: 18 }}>
          <View style={{ width: 330, backgroundColor: "#ffffff", borderRadius: 14, padding: 19, gap: 13 }}>
            <Text style={{ color: teal, fontWeight: 700, fontSize: 12 }}>CLICKER   /   MẪU CỤC BỘ</Text>
            <Text style={{ ...bold, fontSize: 23 }}>Chỉnh thiết kế</Text>
            <Text style={small}>Dùng lệnh theo mẫu, không gọi AI. Kích thước tính bằng mm.</Text>
            <Input testID="command" value={prompt()} onChange={e => prompt.set(e.value)}
              onSubmit={e => apply(e.text)} multiline submitBehavior="submit" readonly={busy()}
              accessibilityLabel="Lệnh chỉnh mẫu" placeholder={sample} autoCorrect={false}
              style={{ height: 88, padding: 12, borderRadius: 8, backgroundColor: "#f1f5f4", fontSize: 15, color: ink }} />
            <Action title="Áp dụng" primary run={() => apply(prompt())} disabled={busy()} />
            <Text style={{ ...small, color: failed() ? "#a02a24" : teal }} testID="notice">{notice()}</Text>
            <Text style={bold}>Thử nhanh</Text>
            <Action title="Thân 32 × 30 × 10 mm" run={() => apply("32x30x10 mm")} disabled={busy()} />
            <Action title="Đổi chữ thành COCA" run={() => apply("đổi chữ thành COCA")} disabled={busy()} />
            <Text style={small}>Thử “rộng 34”, “lỗ switch 14”, “dày 2” hoặc “xóa chữ”.</Text>
            <View style={row}>
              <Action title="Lưu nháp" run={() => file("save")} disabled={busy()} />
              <Action title="Mở bản lưu" run={() => file("open")} disabled={busy()} />
            </View>
            <Text style={small}>Lưu nháp sẽ thay bản lưu trước trên máy.</Text>
          </View>
          <View style={{ flex: 1, gap: 12 }}>
            <View style={{ borderRadius: 14, backgroundColor: "#15242e", padding: 16, gap: 8 }}>
              <Text style={{ color: "#d1ebe9", fontWeight: 600 }}>Sơ đồ 2D  /  Nhìn từ trên</Text>
              <Canvas testID="plan" style={{ height: 285 }} draw={(ctx, size) => drawPlan(ctx, size, spec())} />
              <Text style={{ color: "#a9c4c8", fontSize: 13 }}>2 chi tiết   ·   Khoảng cách 5 mm</Text>
            </View>
            <View style={{ backgroundColor: "#ffffff", padding: 16, borderRadius: 12, gap: 9 }}>
              <Text style={bold}>{"01   Thân    " + mm(spec().width, spec().depth, spec().height)}</Text>
              <Text style={small}>{"Lỗ vuông " + mm(spec().switchCutout) + "    ·    Độ dày " + mm(spec().wall)}</Text>
              <Text style={bold}>{"02   Nắp    " + mm(spec().width - 2 * spec().wall, spec().depth - 2 * spec().wall, spec().wall)}</Text>
              <Text style={small}>{spec().label ? "Chữ nổi 0.6 mm: " + spec().label : "Nắp không chữ"}</Text>
            </View>
            <Text style={{ color: "#814512", fontSize: 14 }}>Mẫu thử chưa có chân gắn switch, chưa kiểm tra độ vừa. Tệp 3MF chỉ chứa hình học, chưa cắt lớp hay gửi máy in.</Text>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
