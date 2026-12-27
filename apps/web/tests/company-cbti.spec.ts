import { describeWorkStyle, isWorkStyle, workStyleQuestions } from "@sinan/shared"
import { axes, badges, badgeRows, codes, isCode, planets } from "@sinan/shared/src/cbti-atlas"
import { comparableCompanyCode, compareTypes, measure, questions } from "@sinan/shared/src/cbti-test"
import { planetSvg } from "@sinan/shared/src/cbti-planet"
import { expect, test } from "@playwright/test"

import { analyzePublicCBTI, inferPublicCBTI } from "../src/lib/server/company-cbti"
import { summarizeCompanyDimensions } from "../src/lib/server/company-dimensions"
import { buildQuestionnaireSession } from "../src/lib/questionnaire/question-bank"

function rows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    authorUserId: `independent-author-${index}`,
    directionScore: 8,
    questionnaire: {
      workLifeBalanceScore: 7,
      growthScore: 8,
      managementClarityScore: 7,
      collaborationScore: 8,
      companyPace: "fast",
      managementStyle: "process_clear",
      growthExperience: "very_fast",
      collaborationStyle: "cross_team",
    },
  }))
}

test("CBTI stays hidden until the structured-answer sample threshold is met", () => {
  expect(inferPublicCBTI(rows(4))).toBeUndefined()
  expect(inferPublicCBTI(rows(5))).toMatchObject({
    code: "RPGC",
    generatedBy: "derived",
  })
})

test("CBTI does not infer a profile from empty questionnaires", () => {
  expect(
    inferPublicCBTI(
      Array.from({ length: 5 }, () => ({ directionScore: 8, questionnaire: null }))
    )
  ).toBeUndefined()

  expect(
    inferPublicCBTI(
      Array.from({ length: 5 }, () => ({ directionScore: 8, questionnaire: {} }))
    )
  ).toBeUndefined()
})

test("one account cannot satisfy the CBTI sample threshold with repeated reviews", () => {
  expect(inferPublicCBTI(rows(5).map(row => ({ ...row, authorUserId: "same-account" })))).toBeUndefined()
  expect(inferPublicCBTI(rows(5).map(row => ({ ...row, authorUserId: null })))).toBeUndefined()
  expect(inferPublicCBTI([...rows(4), ...rows(4)])).toBeUndefined()
  expect(inferPublicCBTI([...rows(5), ...rows(5)])).toMatchObject({ code: "RPGC" })
})

test("each CBTI axis needs five answers, with no default profile or tied-axis inference", () => {
  expect(inferPublicCBTI(Array.from({ length: 5 }, () => ({ directionScore: 8, questionnaire: { companyPace: "fast" } })))).toBeUndefined()
  const sparse = rows(5)
  sparse[0].questionnaire.collaborationStyle = ""
  Object.assign(sparse[0].questionnaire, { collaborationScore: undefined })
  expect(inferPublicCBTI(sparse)).toBeUndefined()
  const tied = rows(6)
  for (let i = 0; i < 3; i++) tied[i].questionnaire.companyPace = "stable"
  expect(inferPublicCBTI(tied)).toBeUndefined()
})

test("dimension aggregates preserve zero and exclude missing, private and malformed data", () => {
  const result = summarizeCompanyDimensions([
    { questionnaire: { salaryScore: 0, growthScore: 8, content: "private" } },
    { questionnaire: { salaryScore: "10", growthScore: "", collaborationScore: false } },
    { questionnaire: { salaryScore: 99, growthScore: null } },
    { questionnaire: null },
  ])
  expect(result.find(item => item.key === "salaryScore")).toEqual({ key: "salaryScore", score: 5, count: 2 })
  expect(result.find(item => item.key === "growthScore")).toEqual({ key: "growthScore", score: 8, count: 1 })
  expect(result.find(item => item.key === "collaborationScore")).toEqual({ key: "collaborationScore", score: null, count: 0 })
  expect(JSON.stringify(result)).not.toContain("private")
})

test("default questionnaire includes all four CBTI axes and eight office questions", () => {
  const session = buildQuestionnaireSession()
  expect(session.questions).toHaveLength(12)
  for (const field of ["companyPace", "managementStyle", "growthExperience", "collaborationStyle"]) expect(session.questions.some(question => question.field === field)).toBe(true)
})

test("public CBTI progress discloses thresholds, not sparse responses or vote splits", () => {
  const sample = rows(5)
  const partial = { ...sample[4], questionnaire: { companyPace: "fast" } }
  const progress = analyzePublicCBTI([...sample.slice(0, 4), partial, partial])
  expect(progress).toEqual({ cbtiProgress: {
    minimum: 5, ready: { pace: true, growth: false, management: false, collaboration: false }, tied: false,
  } })
  expect(analyzePublicCBTI(sample).cbti?.code).toBe("RPGC")
  const tied = rows(6)
  for (const row of tied.slice(0, 3)) row.questionnaire.companyPace = "slow"
  expect(analyzePublicCBTI(tied).cbtiProgress.tied).toBe(true)
  expect(analyzePublicCBTI(tied).cbti).toBeUndefined()
})

test("every preference type has a distinct planet and can be reached by all 12 answers", () => {
  expect(codes).toHaveLength(16)
  expect(new Set(codes.map(planetSvg)).size).toBe(16)
  expect(new Set(codes.map(c => planets[c][0])).size).toBe(16)
  for (const c of codes) {
    expect(badgeRows(c)).toHaveLength(5)
    expect(codes).toContain(badges[c][4])
    expect(badges[c][4]).not.toBe(c)
    const answers = questions.map(([axis,left]) => c[axis] === axes[axis][left ? 1 : 2] ? 0 : 1)
    expect(measure(answers).code).toBe(c)
    expect(compareTypes(c,c).count).toBe(4)
    expect(compareTypes(c,c).ask).toEqual([])
    for (const other of codes) {
      const pair = compareTypes(c,other)
      expect(pair.count).toBe(compareTypes(other,c).count)
      expect(pair.count + pair.ask.length).toBe(4)
    }
  }
})

test("four independent majorities; invalid input cannot produce a result", () => {
  const outcomes = new Map<string, number>()
  for (let mask = 0; mask < 4096; mask++) {
    const { code } = measure(questions.map((_,i) => (mask >> i) & 1))
    outcomes.set(code,(outcomes.get(code) || 0) + 1)
  }
  expect(codes.every(code => outcomes.get(code) === 256)).toBe(true)
  expect(() => measure([])).toThrow()
  expect(() => measure(Array(12).fill(2))).toThrow()
  expect(isCode("__proto__")).toBe(false)
  expect(compareTypes("RPGC","SFBI").count).toBe(0)
})

test("each observed style has a matching atlas entry and respects author privacy", () => {
  expect(workStyleQuestions.map(q => q.key)).toEqual(["pace", "management", "growth", "collaboration"])
  const reached = new Set<string>()
  for (let mask = 0; mask < 16; mask++) {
    const style = Object.fromEntries(workStyleQuestions.map((q, i) => [q.key, q.choices[(mask >> i) & 1].value]))
    if (!isWorkStyle(style)) throw new Error("Invalid work style from the shared questionnaire")
    const description = describeWorkStyle(style)
    reached.add(description.code)
    const sample = rows(5).map(({ authorUserId }) => ({ authorUserId, workStyle: style }))
    for (const signals of [[...rows(5), ...sample], [...sample, ...rows(5)]]) {
      const result = analyzePublicCBTI(signals)
      expect(result.cbti?.code).toBe(description.code)
      expect(JSON.stringify(result)).not.toMatch(/authorUserId|independent-author|workStyle|questionnaire/)
    }
  }
  expect([...reached].sort()).toEqual([...codes].sort())
})

test("standalone and long-form answers cannot double count, break ties or expose sparse profiles", () => {
  const workStyle = { pace: "S", management: "F", growth: "B", collaboration: "I" }
  const sample = rows(4)
  const vote = { authorUserId: sample[0].authorUserId, workStyle }
  for (const extra of [vote, { workStyle }, { authorUserId: "new", workStyle: { ...workStyle, pace: "X" } }]) {
    expect(analyzePublicCBTI([...sample, extra])).toEqual(analyzePublicCBTI(sample))
  }
  const tied = [...rows(3), ...[1, 2, 3].map(i => ({ authorUserId: "other" + i, workStyle }))]
  const result = analyzePublicCBTI(tied)
  expect(result.cbtiProgress.tied).toBe(true)
  expect(result.cbti).toBeUndefined()
})

test("personal matching rejects made-up or inconsistent company profiles", () => {
  const { cbti, cbtiProgress } = analyzePublicCBTI(rows(5))
  expect(comparableCompanyCode(cbti, cbtiProgress)).toBe("RPGC")
  for (const generatedBy of ["ai", "mock"]) {
    expect(comparableCompanyCode({ ...cbti, generatedBy }, cbtiProgress)).toBeUndefined()
  }
  expect(comparableCompanyCode({ ...cbti, code: "SPGI" }, cbtiProgress)).toBeUndefined()
  expect(comparableCompanyCode(cbti, { ...cbtiProgress, tied: true })).toBeUndefined()
  expect(comparableCompanyCode(cbti, { ...cbtiProgress, minimum: 2 })).toBeUndefined()
  expect(comparableCompanyCode(cbti, undefined)).toBeUndefined()
})
