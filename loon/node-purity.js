// Loon 节点纯净度详情 (IPPure)
// 从节点/策略组入口运行 generic 脚本时，自动查询该节点出口的纯净度
const params = (typeof $environment !== "undefined" && $environment.params) || {};
const nodeName = params.node || params.policyGroup || (typeof params === "string" ? params : "");

const req = {
  url: "https://my.ippure.com/v1/info",
  headers: {
    "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1"
  },
  timeout: 8000
};
if (nodeName) req.node = nodeName;

$httpClient.get(req, (err, resp, data) => {
  if (err || !data) {
    $notification.post("🔎 IPPure 节点详情", nodeName || "", "🛑 查询超时或节点不通");
    $done();
    return;
  }
  try {
    const d = JSON.parse(data);
    const flag = d.countryCode ? String.fromCodePoint(...d.countryCode.toUpperCase().split("").map(c => 127397 + c.charCodeAt())) : "🌍";
    let location = `${flag} ${d.countryCode || ""}`;
    if (d.region) location += ` - ${d.region}`;
    if (d.city) location += ` - ${d.city}`;
    const score = d.fraudScore || 0;
    const risk = score <= 25 ? "低风险 ✅" : score <= 50 ? "中风险 🟡" : score <= 75 ? "高风险 ⚠️" : "极高风险 ‼️";
    const body = [
      `IP: ${d.ip || "N/A"}`,
      `ISP: ${d.asOrganization || "N/A"}`,
      `ASN: ${d.asn ? "AS" + d.asn : "N/A"}`,
      `位置: ${location}`,
      `类型: ${d.isResidential ? "住宅网络 🏠" : "数据中心 🏢"}`,
      `欺诈值: ${score} 分 (${risk})`
    ].join("\n");
    $notification.post("🔎 IPPure 节点详情", nodeName ? `节点 ➟ ${nodeName}` : "", body);
  } catch (e) {
    $notification.post("🔎 IPPure 节点详情", nodeName || "", "🛑 解析失败");
  }
  $done();
});
