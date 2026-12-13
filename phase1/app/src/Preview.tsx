import { Canvas, Text, View, computed, signal } from "nsh";
import { Button } from "nsh/base";
import { buildMeshes, type ClickerSpec } from "./model";
import { drawPlan } from "./plan";
import { HOME, drawModel, moveCamera, preparePart } from "./viewport";

type Mode = "all" | "body" | "cap" | "plan";
const row = { flexDirection: "row", alignItems: "center", gap: 6 } as const;
const caption = { color: "#b2cdd1", fontSize: 12 };
const initial = "Kéo để xoay · Lăn chuột để thu phóng";

function Tool(p: { title: string; run: () => void; active?: boolean; disabled?: boolean; label?: string }) {
  return (
    <Button onPress={p.run} disabled={p.disabled} accessibilityLabel={p.label ?? p.title}
      class="hover:opacity-80 active:opacity-70 disabled:opacity-40"
      style={{ backgroundColor: p.active ? "#76e3cb" : "#2b414d", borderRadius: 7,
        paddingHorizontal: 10, paddingVertical: 7, minWidth: 31, alignItems: "center" }}>
      <Text style={{ color: p.active ? "#15242e" : "#eaf8fa", fontSize: 13, fontWeight: 600 }}>{p.title}</Text>
    </Button>
  );
}

export function Preview(p: { spec: ClickerSpec }) {
  const mode = signal<Mode>("all");
  const camera = signal(HOME);
  const meshes = computed(() => buildMeshes(p.spec).map(preparePart));
  const parts = computed(() => {
    const pair = meshes();
    return mode() === "body" ? [pair[0]] : mode() === "cap" ? [pair[1]] : pair;
  });
  let drag = { x: 0, y: 0, start: HOME };
  function show(next: Mode) {
    if (next !== "plan") camera.set({ ...camera(), zoom: 100 });
    mode.set(next);
  }
  function zoom(by: number) {
    camera.set(moveCamera(camera(), 0, 0, by));
  }
  return (
    <View style={{ borderRadius: 14, backgroundColor: "#15242e", padding: 16, gap: 8 }}>
      <View style={{ ...row, justifyContent: "space-between" }}>
        <View style={row}>
          <Tool title="Cả bộ" run={() => show("all")} active={mode() === "all"} />
          <Tool title="Thân" run={() => show("body")} active={mode() === "body"} />
          <Tool title="Nắp" run={() => show("cap")} active={mode() === "cap"} />
          <Tool title="Sơ đồ 2D" run={() => show("plan")} active={mode() === "plan"} />
        </View>
        <Text style={caption}>{mode() === "plan" ? "Nhìn từ trên" :
          "3D · " + Math.round(camera().yaw) % 360 + "° · " + camera().zoom + "%"}</Text>
      </View>
      {mode() === "plan" ? (
        <Canvas testID="plan" style={{ height: 270 }} draw={(ctx, size) => drawPlan(ctx, size, p.spec)} />
      ) : (
        <Canvas testID="orbit" accessibilityLabel="Khung xem mô hình 3D" style={{ height: 270, cursor: "grab" }}
          onStartShouldSetResponder={() => true}
          onResponderGrant={e => { drag = { x: e.pageX, y: e.pageY, start: camera() }; return true; }}
          onResponderMove={e => camera.set(moveCamera(drag.start, (drag.x - e.pageX) / 2, (e.pageY - drag.y) / 2))}
          onWheel={e => zoom(-Math.sign(e.delta.y) * (e.deltaMode === "lines" ? 10 : 3))}
          draw={(ctx, size) => drawModel(ctx, size, parts(), camera())} />
      )}
      {mode() === "plan" ? (
        <Text style={caption}>Hai chi tiết cách nhau 5 mm · Chọn Cả bộ để quay lại 3D.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={row}>
            <Tool title="Xoay trái" run={() => camera.set(moveCamera(camera(), -30))} />
            <Tool title="Xoay phải" run={() => camera.set(moveCamera(camera(), 30))} />
            <Tool title="−" label="Thu nhỏ" run={() => zoom(-25)} disabled={camera().zoom <= 50} />
            <Tool title="+" label="Phóng to" run={() => zoom(25)} disabled={camera().zoom >= 200} />
            <Tool title="Đặt lại góc" run={() => camera.set(HOME)} />
          </View>
          <Text style={caption}>{initial}</Text>
        </View>
      )}
    </View>
  );
}
