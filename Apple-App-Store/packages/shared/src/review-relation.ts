// Some historical items contain a localized label, others use the API enum.
// Never infer that an anonymous reviewer interviewed or worked at a company.
const relations = {
  current_employee: "在职员工",
  former_employee: "离职员工",
  job_seeker: "求职者",
  interviewee: "面试者",
  intern: "实习生",
  contractor: "外包 / 派遣",
} as const

export type ReviewRelation = typeof relations[keyof typeof relations] | "未披露"
const labels = new Map<string, ReviewRelation>()
for (const [key, label] of Object.entries(relations)) {
  labels.set(key, label)
  labels.set(label, label)
}

export function reviewRelation(status?: string | null, authorRole?: string | null): ReviewRelation {
  return labels.get(status?.trim() || "") ?? labels.get(authorRole?.trim() || "") ?? "未披露"
}
