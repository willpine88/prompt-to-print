import { Clipboard, Text, View, cleanup, effect, signal, type ViewRef } from "nsh";
import { Button } from "nsh/base";
import { homedir } from "os";
import { readFile } from "fs/promises";
import { copyReviewPath, reviewJob, verifyPackage, type HandoffJob, type HandoffStatus } from "./handoff";
import type { SliceResult } from "./SliceClient";

const teal = "#006c60";
const small = { fontSize: 13, color: "#254c47" };
const messages = {
  copied: "Đã chép đường dẫn. Dán vào ô tên tệp khi mở trong Bambu Studio để xem thử.",
  requested: "Đã yêu cầu sao chép. Hãy kiểm tra đường dẫn khi dán vào Bambu Studio.",
  failed: "Không sao chép được. Dùng đường dẫn hiển thị để tìm tệp trong Bambu Studio.",
  invalid: "Không xác minh được tệp hoặc tệp đã thay đổi. Hãy cắt lớp lại.",
  stale: "Bản cắt đã thay đổi. Hãy kiểm tra lại bản mới.",
  checking: "Đang kiểm tra SHA-256…",
  copying: "Đang sao chép…",
  review: "",
  idle: "",
};

function Action(p: { title: string; run: () => void; secondary?: boolean }) {
  return <Button onPress={p.run} class="hover:opacity-80 active:opacity-70"
    style={{ padding: 9, borderRadius: 7, alignItems: "center", backgroundColor: p.secondary ? "#e7efef" : teal }}>
    <Text style={{ fontSize: 13, fontWeight: 600, color: p.secondary ? teal : "#ffffff" }}>{p.title}</Text>
  </Button>;
}

export function PrintHandoff(props: { job: SliceResult | null }) {
  const ticket = signal<HandoffJob | null>(null);
  const status = signal<HandoffStatus | "checking" | "copying" | "idle" | "review">("idle");
  const reviewed = () => status() === "review" || status() === "copied" || status() === "requested" || status() === "failed";
  let generation = 0;
  let panel: ViewRef | undefined;
  function reset() {
    generation++;
    ticket.set(null);
    status.set("idle");
  }
  effect(() => { void props.job; reset(); });
  cleanup(() => { generation++; });
  effect(() => {
    if (reviewed() || status() === "invalid" || status() === "stale") panel?.reveal();
  });

  async function check(intent: "review" | "copy") {
    const source = props.job, before = generation;
    if (!source?.preview.length || (intent === "review" ? status() !== "idle" : !reviewed())) return;
    const current = () => before === generation && source === props.job ? source : null;
    status.set("checking");
    try {
      const home = homedir();
      const checked = intent === "review" ? reviewJob(source, home) : ticket();
      if (!checked) return status.set("invalid");
      if (intent === "review") {
        const result = await verifyPackage(checked, current, home, readFile);
        if (!current()) return;
        if (result !== "valid") return status.set(result);
        ticket.set(checked);
        status.set("review");
      } else {
        const result = await copyReviewPath(checked, current, home, readFile, path => {
          status.set("copying");
          return Clipboard.writeText(path);
        });
        if (current()) status.set(result);
      }
    } catch { if (current()) status.set("invalid"); }
  }

  return (
    <View>
      {props.job?.preview.length ? (
        <View ref={node => { panel = node; }} style={{ backgroundColor: "#edf8f3", padding: 12, borderRadius: 9, gap: 8 }}>
          <Text style={{ color: teal, fontSize: 14, fontWeight: 650 }}>Bambu Studio · Chỉ xem thử, chưa gửi máy in</Text>
          {status() === "idle" ?
            <Action title="Kiểm tra gói cắt lớp" run={() => check("review")} /> : null}
          {reviewed() ? (
            <View style={{ gap: 6 }}>
              <Text style={small}>{ticket()?.profile + " · Bàn " + ticket()?.plate + " · " + ticket()?.layers + " lớp"}</Text>
              <Text style={small}>{ticket()?.process + " · " + ticket()?.material + " · Textured PEI Plate"}</Text>
              <Text testID="handoff-path" style={small}>{ticket()?.path}</Text>
              <Text style={small}>{"SHA-256: " + ticket()?.sha256.slice(0, 32) + "\n" + ticket()?.sha256.slice(32)}</Text>
              <Text style={{ ...small, color: "#814512" }}>Chỉ mở để kiểm tra các lớp và cấu hình trong Bambu Studio. Nếu không nhận gói, chọn “Xuất 3MF” để mở hình học và cắt lại trong Studio.</Text>
              <Action title="Sao chép đường dẫn" run={() => check("copy")} />
            </View>
          ) : null}
          {messages[status()] ?
            <Text testID="handoff-status" style={{ ...small, color: status() === "copied" ? teal : "#814512" }}>
              {messages[status()]}
            </Text> : null}
          {reviewed() || status() === "checking" ?
            <Action title={reviewed() && status() !== "review" ? "Đóng thông tin gói" : "Hủy bàn giao"} run={reset} secondary /> : null}
        </View>
      ) : null}
    </View>
  );
}
