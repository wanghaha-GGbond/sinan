import sources from "../data/company-logo-sources.json"
import directory from "../data/directory-logos.json"

// Editorial discovery only, never a score or a position on the leaderboard.
// Select a mix of employers, not every entry with artwork. In particular,
// don't feature every local branch of a single construction or rail group.
const spotlight = new Set([
  "腾讯", "阿里巴巴", "字节跳动", "美团", "携程集团", "小红书", "京东", "拼多多",
  "大疆创新", "哔哩哔哩", "网易",
  "小米", "华为", "宁德时代", "理想汽车", "格力电器", "招商银行", "中国工商银行",
  "苹果", "微软中国", "英伟达中国", "宝马中国", "星巴克上海", "瑞幸咖啡", "米哈游", "宇树科技", "西门子中国",
])
const moreEmployers = new Set([
  "蚂蚁集团", "蔚来", "百度", "滴滴", "快手", "小鹏汽车",
  "平安银行", "京东方", "中国移动通信集团", "中国南方电网", "中国银行", "海尔智家", "中国南方航空",
  "安踏体育用品集团", "中通快递（开曼）", "海底捞国际控股", "蜜雪冰城", "江苏恒瑞医药", "中国中铁", "中国建筑",
  "保时捷中国", "巴斯夫中国", "耐克中国", "上海罗氏制药", "可口可乐上海", "英特尔中国", "麦当劳中国",
  "花旗中国", "亚马逊云科技", "IBM中国", "丰田中国", "索尼中国", "宜家中国", "德勤中国", "埃森哲中国",
  "华住集团", "厦门航空", "新东方", "霸王茶姬", "寒武纪", "摩尔线程", "MiniMax", "深度求索", "月之暗面", "拓竹",
])

// Reuse reviewed identities only. No image URL or user-supplied alias is an
// input to selection. The same small set of triples is bound to PostgreSQL.
export const featuredEmployers = [
  ...sources,
  ...Object.entries(directory).map(([id, { name }]) => ({ id, name })),
].flatMap(({ id, name }) => {
  // A bounded boost allows three real contributions to outrank any
  // employer with no activity. It is never added to public sample counts.
  const boost = spotlight.has(name) ? 3 : moreEmployers.has(name) ? 1 : 0
  return boost ? [{ id, name, boost }] : []
})
const byId = new Map(featuredEmployers.map(row => [row.id, row]))
export function employerBoost(id: string, name: string) {
  const employer = byId.get(id)
  return employer?.name === name ? employer.boost : 0
}

// Multiplicative mixing distributes adjacent imported IDs across the uint32
// range. Keep this in sync with the SQL order and use the ID for collisions.
export const directoryMultiplier = 1640531527
export function directoryTieBreak(id: string) {
  // Legacy fixtures use slugs instead of the production UUIDs.
  if (id.length !== 36) {
    let hash = 0
    for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), directoryMultiplier)
    return hash >>> 0
  }
  const bits = parseInt(id.slice(0, 8), 16) ^ parseInt(id.slice(-8), 16)
  return Math.imul(bits, directoryMultiplier) >>> 0
}
