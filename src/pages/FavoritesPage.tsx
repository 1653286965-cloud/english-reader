import { Bookmark } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArticleCard } from '../components/ArticleCard'
import { EmptyState, LoadingState } from '../components/States'
import { useApp } from '../context/AppContext'

export function FavoritesPage() {
  const { articles, favoriteIds, loading } = useApp()
  const favorites = useMemo(
    () =>
      articles
        .filter((article) => favoriteIds.has(article.id))
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
    [articles, favoriteIds]
  )

  if (loading) return <LoadingState />

  return (
    <div className="page">
      <header className="page-heading page-heading--split">
        <div>
          <p className="eyebrow">SAVED FOR LATER</p>
          <h1>收藏</h1>
          <p>值得再读的文章会留在本机；打开过一次并联网加载后，离线也能继续读。</p>
        </div>
        <div className="library-count">
          <strong>{favorites.length}</strong>
          <span>篇收藏</span>
        </div>
      </header>
      {favorites.length ? (
        <div className="article-grid article-grid--library">
          {favorites.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Bookmark size={30} />}
          title="还没有收藏文章"
          action={
            <Link to="/library" className="button button--primary">
              去文章库看看
            </Link>
          }
        >
          在文章卡片或阅读页点击书签，就会把文章收在这里。
        </EmptyState>
      )}
    </div>
  )
}
