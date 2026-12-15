import { Scroll, Storage, Text, View, signal, type ViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import { mkdir, writeFile } from "fs/promises";
import { DEFAULT_SPEC, parsePrompt, to3mf, validateSpec, type ClickerSpec } from "./model";
import { exportProject, parseDraft, pickProject } from "./project";
import { BridgeError, changes, requestProposal } from "./agent-client";
import { Preview } from "./Preview";
import { SlicePanel } from "./SlicePanel";
import { UpdateBar } from "./UpdateBar";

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
  let preparation: ViewRef | undefined;
  const spec = signal<ClickerSpec>(DEFAULT_SPEC);
  const prompt = signal("");
  const agent = signal(false);
  const pairing = signal("");
  const proposal = signal<ClickerSpec | null>(null);
  const pending = signal<AbortController | null>(null);
  const undo = signal<ClickerSpec[]>([]);
  const redo = signal<ClickerSpec[]>([]);
  const busy = signal(false);
  const notice = signal("Nhập lệnh hoặc chọn một ví dụ.");
  const failed = signal(false);

  function report(text: string, error = false) {
    failed.set(error);
    notice.set(text);
  }
  function toggleAgent() {
    if (busy()) return;
    agent.set(!agent());
    proposal.set(null);
    pairing.set("");
    report(agent() ? "Mở Agent Bridge trên máy để lấy mã phiên." : "Đang dùng lệnh cục bộ.");
  }
  function invalidate() {
    if (proposal()) {
      proposal.set(null);
      report("Đã bỏ đề xuất. Gửi lại nếu cần.");
    }
  }
  async function ask() {
    if (!agent() || busy()) return;
    const controller = new AbortController();
    const current = spec(), text = prompt(), code = pairing();
    proposal.set(null);
    pending.set(controller);
    busy.set(true);
    report("Đang chờ đề xuất…");
    try {
      const result = await requestProposal(text, current, code, controller.signal);
      if (controller.signal.aborted || current !== spec() || text !== prompt() || code !== pairing()) {
        return report("Đã bỏ phản hồi. Mẫu vẫn giữ nguyên.");
      }
      if (result.kind === "clarify") return report("Cần làm rõ: " + result.question);
      if (!changes(current, result.spec)) return report("Không có thông số nào thay đổi.");
      proposal.set(result.spec);
      report("Đề xuất chưa áp dụng:");
    } catch (error) {
      report(error instanceof BridgeError ? error.message : "Không thể tạo đề xuất.", true);
    } finally {
      pending.set(null);
      busy.set(false);
    }
  }
  function approve() {
    const next = proposal();
    if (busy() || !next) return;
    commit(next, "Đã áp dụng đề xuất. Có thể hoàn tác.");
  }
  function check(next: ClickerSpec) {
    const errors = validateSpec(next);
    if (errors.length) throw new Error(errors.join(" "));
  }
  function commit(next: ClickerSpec, message: string) {
    check(next);
    proposal.set(null);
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
    proposal.set(null);
    to.set([...to(), spec()]);
    from.set(from().slice(0, -1));
    spec.set(next);
    prompt.set("");
    report(back ? "Đã hoàn tác." : "Đã làm lại.");
  }

  async function file(action: "save" | "open" | "export" | "backup" | "import") {
    if (busy()) return;
    busy.set(true);
    try {
      if (action === "open") {
        const saved = await Storage.getItem(slot);
        if (!saved) return report("Chưa có bản lưu.", true);
        commit(parseDraft(saved), "Đã mở bản lưu.");
      } else if (action === "import") {
        const next = await pickProject();
        if (!next) return report("Đã hủy mở dự án.");
        commit(next, "Đã mở dự án. Bản nháp trên máy vẫn giữ nguyên.");
      } else if (action === "backup") {
        report("Đã xuất dự án vào thư mục cá nhân: " + await exportProject(spec()));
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
          <Action title="Xuất 3MF" run={() => file("export")} disabled={busy()} />
          <Action title="Chuẩn bị in" run={() => preparation?.reveal()} primary />
        </View>
      </View>
      <UpdateBar />
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: 20 }}>
        <View style={{ flexDirection: "row", gap: 18 }}>
          <View style={{ width: 330, backgroundColor: "#ffffff", borderRadius: 14, padding: 19, gap: 13 }}>
            <Text style={{ color: teal, fontWeight: 700, fontSize: 12 }}>{agent() ? "CLICKER   /   AGENT BRIDGE" : "CLICKER   /   MẪU CỤC BỘ"}</Text>
            <Text style={{ ...bold, fontSize: 23 }}>Chỉnh thiết kế</Text>
            <Action title={agent() ? "Về chế độ cục bộ" : "Dùng Agent Bridge"} run={toggleAgent} disabled={busy()} />
            {agent() ? (
              <View style={{ gap: 8 }}>
                <Text style={small}>Khi bấm Gửi, yêu cầu và thông số mẫu (kể cả chữ) sẽ đến Agent Bridge trên máy. Nếu dùng AI, Bridge gửi dữ liệu này đến OpenAI. Không gửi tệp 3MF.</Text>
                <Input testID="pairing" masked value={pairing()} autoCorrect={false} autoCapitalize="none" autoComplete="off"
                  placeholder="Mã phiên, không phải API key" accessibilityLabel="Mã phiên Agent Bridge" readonly={busy()}
                  onChange={e => { invalidate(); pairing.set(e.value); }}
                  style={{ height: 38, padding: 8, borderRadius: 8, backgroundColor: "#f1f5f4", fontSize: 14, color: ink }} />
              </View>
            ) : <Text style={small}>Dùng lệnh theo mẫu, không gọi AI. Kích thước tính bằng mm.</Text>}
            <Input testID="command" value={prompt()} onChange={e => { invalidate(); prompt.set(e.value); }}
              onSubmit={e => { if (!agent()) apply(e.text); }} multiline submitBehavior={agent() ? "newline" : "submit"} readonly={busy()}
              accessibilityLabel="Lệnh chỉnh mẫu" placeholder={sample} autoCorrect={false}
              style={{ height: 88, padding: 12, borderRadius: 8, backgroundColor: "#f1f5f4", fontSize: 15, color: ink }} />
            {pending() ? <Action title="Dừng chờ" run={() => pending()?.abort()} />
              : agent() ? <Action title="Gửi yêu cầu" primary run={ask} disabled={busy()} />
              : <Action title="Áp dụng" primary run={() => apply(prompt())} disabled={busy()} />}
            <Text style={{ ...small, color: failed() ? "#a02a24" : teal }} testID="notice">{notice()}</Text>
            {proposal() ? (
              <View style={{ gap: 9, padding: 12, borderRadius: 9, backgroundColor: "#edf8f3" }}>
                <Text testID="changes" style={{ fontSize: 15, color: ink }}>{changes(spec(), proposal() ?? spec())}</Text>
                <View style={row}>
                  <Action title="Áp dụng đề xuất" primary run={approve} disabled={busy()} />
                  <Action title="Bỏ qua" run={invalidate} disabled={busy()} />
                </View>
              </View>
            ) : null}
            {!agent() ? (
              <View style={{ gap: 10 }}>
                <Text style={bold}>Thử nhanh</Text>
                <Action title="Thân 32 × 30 × 10 mm" run={() => apply("32x30x10 mm")} disabled={busy()} />
                <Action title="Đổi chữ thành COCA" run={() => apply("đổi chữ thành COCA")} disabled={busy()} />
                <Text style={small}>Thử “rộng 34”, “lỗ switch 14”, “dày 2” hoặc “xóa chữ”.</Text>
              </View>
            ) : null}
            <View style={row}>
              <Action title="Lưu nháp" run={() => file("save")} disabled={busy()} />
              <Action title="Mở bản lưu" run={() => file("open")} disabled={busy()} />
            </View>
            <Text style={small}>Lưu nháp sẽ thay bản lưu trước trên máy.</Text>
            <View style={row}>
              <Action title="Xuất dự án" run={() => file("backup")} disabled={busy()} />
              <Action title="Mở dự án" run={() => file("import")} disabled={busy()} />
            </View>
            <Text style={small}>Tệp .ptp.json lưu kích thước và chữ để chỉnh tiếp. Mở dự án không ghi đè bản nháp.</Text>
          </View>
          <View style={{ flex: 1, gap: 12 }}>
            <Preview spec={spec()} />
            <View style={{ backgroundColor: "#ffffff", padding: 16, borderRadius: 12, gap: 9 }}>
              <Text style={bold}>{"01   Thân    " + mm(spec().width, spec().depth, spec().height)}</Text>
              <Text style={small}>{"Lỗ vuông " + mm(spec().switchCutout) + "    ·    Độ dày " + mm(spec().wall)}</Text>
              <Text style={bold}>{"02   Nắp    " + mm(spec().width - 2 * spec().wall, spec().depth - 2 * spec().wall, spec().wall)}</Text>
              <Text style={small}>{spec().label ? "Chữ nổi 0.6 mm: " + spec().label : "Nắp không chữ"}</Text>
            </View>
            <Text style={{ color: "#814512", fontSize: 14 }}>Mẫu thử chưa có chân gắn switch, chưa kiểm tra độ vừa. Nút “Xuất 3MF” chỉ xuất hình học. Cắt lớp riêng ở mục Chuẩn bị in.</Text>
          </View>
        </View>
        <View style={{ marginTop: 16 }} ref={node => { preparation = node; }}>
          <SlicePanel spec={spec()} profile="a2l-04-pla-020" />
        </View>
      </Scroll>
    </View>
  );
}
