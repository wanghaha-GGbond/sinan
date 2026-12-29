// Run node scripts/sync-legal.mjs after changing the web policies. Use --check in CI.
import { readFileSync, writeFileSync } from "node:fs"
import ts from "typescript"

function text(node) {
  if (ts.isJsxText(node)) return node.text
  if (ts.isJsxElement(node) || ts.isJsxFragment(node)) return node.children.map(text).join("")
  if (ts.isJsxExpression(node) && node.expression) {
    const expr = node.expression
    if (ts.isIdentifier(expr) && expr.text === "supportEmail") return "{{supportEmail}}"
    if (ts.isConditionalExpression(expr) && expr.condition.getText() === "supportEmail") return text(expr.whenTrue)
  }
  throw new Error("Unexpected legal text: " + node.getText())
}

function readPolicy(name) {
  const file = new URL("../../web/src/app/legal/" + name + "/page.tsx", import.meta.url)
  const source = ts.createSourceFile(file.pathname, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true)
  if (source.parseDiagnostics.length) throw new Error("Cannot parse " + file)
  const blocks = []
  function visit(node) {
    if (ts.isJsxElement(node)) {
      const tag = node.openingElement.tagName.getText()
      if (["h1", "h2", "p"].includes(tag)) {
        blocks.push({ tag, text: text(node) })
        return
      }
      if (!["article", "section", "div", "header"].includes(tag)) throw new Error("Unexpected legal element: " + tag)
    }
    if (ts.isJsxExpression(node) || (ts.isJsxText(node) && node.text.trim())) throw new Error("Unwrapped legal text")
    ts.forEachChild(node, visit)
  }
  visit(source)
  if (blocks[0]?.tag !== "h1" || !blocks.some(b => b.tag === "p")) throw new Error("Missing legal content")
  return { title: blocks[0].text, body: blocks.slice(1) }
}

const target = new URL("../lib/legal.json", import.meta.url)
const data = JSON.stringify({ terms: readPolicy("terms"), privacy: readPolicy("privacy") }, null, 2) + "\n"
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== data) throw new Error("Policies changed. Run node scripts/sync-legal.mjs")
} else writeFileSync(target, data)
