package btools.router;

import java.io.File;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Bezza Dash 用的离线路线：在平板上用 BRouter（MIT 许可）和下载好的西马路网（rd5 区块）算路线，
 * 回传一段 JSON：{"pts":[[lat,lng],...],"dist":米,"secs":秒,"hints":[[点编号,指令,环岛出口],...]}，出错回 {"err":"..."}
 * 指令和 VoiceHint 一样：1 直行 2 左转 3 稍左 4 急左 5 右转 6 稍右 7 急右 8 靠左 9 靠右 10/11/15 掉头 13/14 环岛 17 左出口 18 右出口 100 终点
 */
public class BezzaRouter {
  public static String route(File segmentDir, File profile, double fromLat, double fromLng, double toLat, double toLng, boolean avoidToll, long maxMs) {
    try {
      RoutingContext rc = new RoutingContext();
      rc.localFunction = profile.getAbsolutePath();
      rc.turnInstructionMode = 2;
      Map<String, String> kv = new HashMap<>();
      kv.put("avoid_toll", avoidToll ? "1" : "0");   // BRouter 的参数要写数字（写 true/false 会解析失败）
      kv.put("vmax", "100");
      rc.keyValues = kv;
      List<OsmNodeNamed> wps = new ArrayList<>();
      wps.add(node("from", fromLat, fromLng));
      wps.add(node("to", toLat, toLng));
      RoutingEngine re = new RoutingEngine(null, null, segmentDir, wps, rc);
      re.quite = true;
      re.doRun(maxMs);
      if (re.getErrorMessage() != null) return "{\"err\":" + q(re.getErrorMessage()) + "}";
      OsmTrack t = re.getFoundTrack();
      if (t == null || t.nodes.isEmpty()) return "{\"err\":\"no route\"}";
      StringBuilder sb = new StringBuilder(t.nodes.size() * 24 + 256);
      sb.append("{\"dist\":").append(t.distance).append(",\"secs\":").append(t.getTotalSeconds()).append(",\"pts\":[");
      for (int i = 0; i < t.nodes.size(); i++) {
        OsmPathElement n = t.nodes.get(i);
        if (i > 0) sb.append(',');
        sb.append('[').append(fmt((n.getILat() - 90000000) / 1e6)).append(',').append(fmt((n.getILon() - 180000000) / 1e6)).append(']');
      }
      sb.append("],\"hints\":[");
      if (t.voiceHints != null) {
        boolean first = true;
        for (VoiceHint h : t.voiceHints.list) {
          if (!first) sb.append(',');
          first = false;
          sb.append('[').append(h.indexInTrack).append(',').append(h.cmd).append(',').append(h.getExitNumber()).append(']');
        }
      }
      sb.append("]}");
      return sb.toString();
    } catch (Throwable e) {
      return "{\"err\":" + q(String.valueOf(e)) + "}";
    }
  }

  private static OsmNodeNamed node(String name, double lat, double lng) {
    OsmNodeNamed n = new OsmNodeNamed();
    n.name = name;
    n.ilon = (int) ((lng + 180.) * 1000000. + 0.5);
    n.ilat = (int) ((lat + 90.) * 1000000. + 0.5);
    return n;
  }

  private static String fmt(double d) { return String.valueOf(Math.round(d * 1e6) / 1e6); }

  private static String q(String s) {
    return "\"" + String.valueOf(s).replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ") + "\"";
  }
}
