import type { CBTIProgress } from "@/lib/types"
import { topics } from "@/lib/cbti-topics"
import "./cbti-unlock.css"

export function CbtiUnlock({ progress }: { progress?: CBTIProgress }) {
  if (!progress) return <p className="cbti-unlock">暂时没有公开进度</p>
  const remaining = topics.filter(t => !progress.ready[t.id])
  const count = topics.length - remaining.length
  return <div className="cbti-unlock">
    <div><b>{progress.tied ? "等待打破平票" : count === 4 ? "样本已达标" : "公司人格解锁"}</b>
      <span>{count} / 4 项达标</span></div>
    <dl aria-label="工作方式问卷进度">
      {topics.map(t => <div key={t.id} data-ready={progress.ready[t.id]}>
        <dt>{t.label}</dt><dd>{progress.ready[t.id] ? "✓" : "·"}<span className="sr-only">{progress.ready[t.id] ? "已达标" : "征集中"}</span></dd>
      </div>)}
    </dl>
    <small>{progress.tied ? "样本已够，部分意见打平，再听听其他同事怎么说。" :
      count === 0 ? "每项至少 " + progress.minimum + " 人公开回答，平票暂不定型。" :
      remaining.length ? "还差" + remaining.map(t => "「" + t.label + "」").join("和") + "，每项至少 " + progress.minimum + " 人公开回答。" :
      "四项样本均已达标。"}</small>
  </div>
}
