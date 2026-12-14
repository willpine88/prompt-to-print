import { Storage, Text, View, cleanup, openUrl, platform, signal } from "nsh";
import { Button } from "nsh/base";
import { arch } from "process";
import { checkForUpdate, downloadUpdate, installOnQuit, shellInfo } from "nsh/updater";
import { BUILD, VERSION, fetchReleases, selectRelease, stageRelease, type Release } from "./updates";

const preference = "updates.auto.v1";
const intervalMs = 6 * 60 * 60 * 1000;
const native = { checkForUpdate, downloadUpdate, installOnQuit };

function Control(p: { label: string; disabled: boolean; run: () => void }) {
  return (
    <Button onPress={p.run} disabled={p.disabled} class="hover:opacity-80 active:opacity-70 disabled:opacity-40"
      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7, backgroundColor: "#ffffff" }}>
      <Text style={{ color: "#006c60", fontWeight: 600, fontSize: 13 }}>{p.label}</Text>
    </Button>
  );
}

export function UpdateBar() {
  const automatic = signal(false), busy = signal(true), queued = signal(false);
  const status = signal(""), manualPage = signal("");
  const candidate = signal<Release | null>(null), confirming = signal(false);
  const life = new AbortController();
  function disabled() { return busy() || queued(); }

  async function inspect() {
    if (disabled() || confirming() || life.signal.aborted) return;
    busy.set(true);
    candidate.set(null);
    manualPage.set("");
    status.set("Đang kiểm tra GitHub…");
    try {
      const feed = await fetchReleases(AbortSignal.any([life.signal, AbortSignal.timeout(10_000)]));
      if (life.signal.aborted) return;
      const found = selectRelease(feed, VERSION);
      if (!found) return status.set("Chưa có bản Windows mới hơn.");
      if (found.manifest && platform.os === "windows" && arch === "x86_64" && shellInfo().version === VERSION) {
        candidate.set(found);
        return status.set("Có bản Windows v" + found.version + ".");
      }
      manualPage.set(found.page);
      status.set("Có v" + found.version + ". Tải thủ công từ GitHub.");
    } catch {
      if (!life.signal.aborted) status.set("Không kiểm tra được GitHub. Vẫn dùng được ứng dụng.");
    } finally { busy.set(false); }
  }

  // The same app ID can be extracted into different directories. Never persist
  // permission to replace this directory in the shared per-app data store.
  async function approveInstall() {
    const found = candidate();
    if (!found || !confirming() || disabled() || life.signal.aborted) return;
    busy.set(true);
    confirming.set(false);
    candidate.set(null);
    status.set("Đang xác minh v" + found.version + "…");
    try {
      const result = await stageRelease(found, native, () => {
        if (life.signal.aborted) throw new Error("Closed");
        status.set("Đang tải v" + found.version + "…");
      });
      if (result === "queued") {
        queued.set(true);
        return status.set("v" + found.version + " sẽ cài khi thoát. Nhớ lưu nháp và dừng Bridge trước khi đóng.");
      }
      manualPage.set(found.page);
      status.set("Có v" + found.version + ". Tải thủ công từ GitHub.");
    } catch {
      if (!life.signal.aborted) status.set("Không xác minh hoặc cài được bản mới. Vẫn dùng bản hiện tại.");
    } finally { busy.set(false); }
  }

  async function toggle() {
    if (disabled()) return;
    busy.set(true);
    const next = !automatic();
    try {
      await Storage.setItem(preference, next ? "on" : "off");
      automatic.set(next);
      status.set(next ? "" : "Đã tắt tự kiểm tra.");
      candidate.set(null);
      manualPage.set("");
    } catch {
      status.set("Không lưu được cài đặt. Chế độ cũ được giữ nguyên.");
      return;
    } finally { busy.set(false); }
    if (next) await inspect();
  }

  async function openRelease() {
    const page = manualPage();
    if (!page || disabled()) return;
    try {
      if ((await openUrl(page)).opened) return;
    } catch { /* The system may not have a browser. */ }
    status.set("Không mở được trình duyệt: " + page);
  }

  async function start() {
    try {
      const saved = await Storage.getItem(preference);
      if (life.signal.aborted) return;
      automatic.set(saved == null || saved === "on");
      if (!automatic()) status.set("Đã tắt tự kiểm tra.");
    } catch { status.set("Không đọc được cài đặt. Chỉ kiểm tra thủ công."); }
    finally { busy.set(false); }
    if (automatic()) await inspect();
  }
  void start();
  const timer = setInterval(() => { if (automatic()) void inspect(); }, intervalMs);
  cleanup(() => { clearInterval(timer); life.abort(); });

  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18,
      paddingVertical: 8, gap: 9, backgroundColor: "#e1efeb" }}>
      {confirming() ? (
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={{ color: "#814512", fontSize: 14 }}>
            {"Cập nhật v" + candidate()?.version + " thay cả thư mục ứng dụng. Chỉ cho phép nếu app nằm trong thư mục riêng, không có tệp cá nhân. Hãy lưu nháp và dừng Agent Bridge trước khi thoát."}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Control label="Để sau" run={() => confirming.set(false)} disabled={false} />
            <Control label="Cho phép cài khi đóng (phiên này)" run={approveInstall} disabled={false} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1, gap: 9 }}>
          <Text style={{ color: "#192f38", fontWeight: 600, fontSize: 12 }}>{"v" + VERSION + " · " + BUILD}</Text>
          <Text testID="update-status" style={{ flex: 1, fontSize: 13, color: "#254c47" }}>{status()}</Text>
          {manualPage() ? <Control label="Mở GitHub" run={openRelease} disabled={disabled()} /> : null}
          {candidate() ? <Control label="Cài khi đóng" run={() => confirming.set(true)} disabled={disabled()} /> : null}
          {!queued() ? <Control label="Kiểm tra" run={inspect} disabled={disabled()} /> : null}
          <Control label={automatic() ? "Tự kiểm tra: Bật" : "Tự kiểm tra: Tắt"} run={toggle} disabled={disabled()} />
        </View>
      )}
    </View>
  );
}
