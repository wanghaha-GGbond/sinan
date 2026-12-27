// A cookie is shared across tabs. The editor must still belong to the same
// signed-in person when a write arrives. This header cannot grant access:
// routes compare it only after independent authentication and authorization.
const editorHeader = "X-Sinan-Form-Owner"
export const ownerChanged = "登录账号已切换，本次操作未执行。请刷新页面后重新确认。"

export function formHeaders(owner?: string) {
  return {
    "Content-Type": "application/json",
    ...(owner ? { [editorHeader]: encodeURIComponent(owner) } : {}),
  }
}

export function matchesFormOwner(request: Request, userId: string, required = false) {
  const expected = request.headers.get(editorHeader)
  // Native and older clients don't include an editor precondition.
  return expected === null ? !required : expected === encodeURIComponent(userId)
}
