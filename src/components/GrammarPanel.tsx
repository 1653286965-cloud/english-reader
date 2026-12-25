import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  X
} from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { GrammarAnalysis, GrammarLayer } from '../types'

interface GrammarPanelProps {
  sentence: string
  analysis: GrammarAnalysis | null
  loading: boolean
  error: string
  relayConfigured: boolean
  cached: boolean
  onClose: () => void
  onRetry: () => void
}

const LAYER_META: Record<GrammarLayer, { label: string; description: string }> = {
  core: { label: '主干', description: '句子的核心事件' },
  modifier: { label: '修饰', description: '时间、方式、结果或补充信息' },
  logic: { label: '逻辑', description: '连接、条件、转折等关系' }
}

export function GrammarPanel({
  sentence,
  analysis,
  loading,
  error,
  relayConfigured,
  cached,
  onClose,
  onRetry
}: GrammarPanelProps) {
  const titleId = useId()
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    setExpanded(false)
  }, [sentence])

  return (
    <>
      <button
        type="button"
        className="grammar-panel-backdrop"
        aria-label="关闭语法解析"
        onClick={onClose}
      />
      <aside
        className="grammar-panel"
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
      >
        <div className="grammar-panel__handle" aria-hidden="true" />
        <header className="grammar-panel__header">
          <div>
            <p className="eyebrow">GRAMMAR ANALYSIS</p>
            <h2 id={titleId}>语法解析</h2>
            <span>先看懂主干，再按需展开结构</span>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭语法解析面板"
          >
            <X size={21} />
          </button>
        </header>

        <div className="grammar-panel__scroll">
          <section className="grammar-source">
            <span>原句</span>
            <p>{sentence}</p>
          </section>

          {loading && (
            <div className="inline-loading" role="status">
              <LoaderCircle size={17} className="spin" />
              正在梳理句子主干和修饰关系…
            </div>
          )}

          {!loading && !analysis && !relayConfigured && (
            <section className="grammar-empty">
              <Sparkles size={22} />
              <strong>语法解析需要连接 DeepSeek</strong>
              <p>请先配置 Cloudflare Worker 地址和访问口令。</p>
              <Link
                to="/settings"
                className="button button--primary button--small"
                onClick={onClose}
              >
                去设置
              </Link>
            </section>
          )}

          {!loading && !analysis && error && (
            <div className="inline-alert grammar-error" role="alert">
              <CircleAlert size={17} />
              <div>
                <p>{error}</p>
                <button
                  type="button"
                  className="button button--soft button--small"
                  onClick={onRetry}
                >
                  <RefreshCw size={14} /> 重试
                </button>
              </div>
            </div>
          )}

          {analysis && (
            <>
              <section className="grammar-overview">
                <div className="grammar-section-heading">
                  <span>一句话看懂</span>
                  {cached && <small>本机缓存</small>}
                </div>
                <div className="grammar-skeleton" aria-label="句子主干">
                  {analysis.skeleton.map((part, index) => (
                    <span key={`${part.label}-${index}`}>
                      <small>{part.label}</small>
                      <strong>{part.text}</strong>
                    </span>
                  ))}
                </div>
                <p className="grammar-gist">{analysis.gistZh}</p>
              </section>

              <button
                type="button"
                className="grammar-expand"
                aria-expanded={expanded}
                onClick={() => setExpanded((current) => !current)}
              >
                <BookOpen size={17} />
                {expanded ? '收起详解' : '展开详解'}
                {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
              </button>

              {expanded && (
                <div className="grammar-details">
                  <section>
                    <div className="grammar-section-heading">
                      <span>原句结构</span>
                      <small>颜色只区分三类作用</small>
                    </div>
                    <div className="grammar-legend" aria-hidden="true">
                      {(Object.keys(LAYER_META) as GrammarLayer[]).map(
                        (layer) => (
                          <span key={layer} data-layer={layer}>
                            <i /> {LAYER_META[layer].label}
                          </span>
                        )
                      )}
                    </div>
                    <p className="grammar-sentence-map">
                      {analysis.segments.map((segment, index) => (
                        <span
                          key={`${index}-${segment.text.slice(0, 12)}`}
                          className="grammar-segment"
                          data-layer={segment.role}
                          title={segment.function}
                        >
                          {segment.text}
                        </span>
                      ))}
                    </p>
                    <ul className="grammar-segment-list">
                      {analysis.segments
                        .filter((segment) => segment.text.trim())
                        .map((segment, index) => (
                          <li key={`${index}-${segment.function}`}>
                            <span data-layer={segment.role}>
                              {LAYER_META[segment.role].label}
                            </span>
                            <div>
                              <strong>{segment.function}</strong>
                              <small>{segment.text.trim()}</small>
                            </div>
                          </li>
                        ))}
                    </ul>
                  </section>

                  {analysis.notes.length > 0 && (
                    <section className="grammar-notes">
                      <div className="grammar-section-heading">
                        <span>理解重点</span>
                      </div>
                      {analysis.notes.map((note, index) => (
                        <article key={`${note.title}-${index}`}>
                          <h3>{note.title}</h3>
                          <blockquote>{note.quote}</blockquote>
                          <p>{note.explanationZh}</p>
                        </article>
                      ))}
                    </section>
                  )}

                  {analysis.ambiguities.length > 0 && (
                    <section className="grammar-ambiguities">
                      <div className="grammar-section-heading">
                        <span>可能的另一种理解</span>
                      </div>
                      {analysis.ambiguities.map((item, index) => (
                        <p key={index}>{item}</p>
                      ))}
                    </section>
                  )}
                </div>
              )}

              <p className="grammar-disclaimer">
                AI 语法解析仅供学习参考；复杂或有歧义的句子应结合上下文判断。
              </p>
            </>
          )}
        </div>
      </aside>
    </>
  )
}
