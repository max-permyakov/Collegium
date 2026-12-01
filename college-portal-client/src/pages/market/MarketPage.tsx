import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { marketApi } from '../../services/api';
import { marketCategories, type MarketCategory } from '../../types/market';

export function MarketPage() {
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<MarketCategory | ''>('');
  const [page, setPage] = useState(1);
  const term = useDebouncedValue(search.trim(), 250);
  const listings = useQuery({
    queryKey: ['market', 'listings', mine, term, category, page],
    queryFn: async ({ signal }) =>
      (await marketApi.list({ mine, search: term, category: category || undefined, page }, signal)).data,
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-dark-text sm:text-3xl">Маркет услуг</h1>
          <p className="mt-1 text-dark-textMuted">Учебная помощь от студентов</p>
        </div>
        <Link to="/market/new" className="btn btn-primary px-4 py-2.5">Подать объявление</Link>
      </header>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={mine ? 'secondary' : 'primary'} aria-pressed={!mine}
          onClick={() => { setMine(false); setPage(1); }}>
          Все услуги
        </Button>
        <Button size="sm" variant={mine ? 'primary' : 'secondary'} aria-pressed={mine}
          onClick={() => { setMine(true); setPage(1); }}>
          Мои объявления
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <input type="search" className="input" aria-label="Поиск по объявлениям"
          placeholder="Поиск по названию или описанию" value={search} maxLength={120}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <select className="input" aria-label="Категория услуги" value={category}
          onChange={(event) => { setCategory(event.target.value as MarketCategory | ''); setPage(1); }}>
          <option value="">Все категории</option>
          {Object.entries(marketCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>

      {listings.isPending && <p role="status" className="text-dark-textMuted">Загружаем объявления…</p>}
      {listings.isError && (
        <div className="card space-y-3">
          <p role="alert">Не удалось загрузить объявления.</p>
          <Button size="sm" variant="secondary" onClick={() => void listings.refetch()}>Повторить</Button>
        </div>
      )}
      {listings.data?.items.length === 0 && (
        <p className="card text-dark-textMuted">
          {term || category ? 'По вашим фильтрам ничего не найдено.' : mine ? 'У вас пока нет объявлений.' : 'Объявлений пока нет.'}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {listings.data?.items.map((listing) => (
          <article key={listing.id} className="card flex min-w-0 flex-col gap-3">
            {listing.photoIds[0] && (
              <Link to={`/market/${listing.id}`} tabIndex={-1} aria-hidden="true">
                <img src={marketApi.photoUrl(listing.id, listing.photoIds[0])} alt="" loading="lazy"
                  className="aspect-video w-full rounded-lg bg-dark-bg object-cover" />
              </Link>
            )}
            <p className="text-xs font-medium text-primary-400">{marketCategories[listing.category]}</p>
            <h2 className="break-words text-lg font-semibold text-dark-text">
              <Link to={`/market/${listing.id}`} className="hover:underline">{listing.title}</Link>
            </h2>
            <p className="mb-auto line-clamp-3 whitespace-pre-line break-words text-sm text-dark-textMuted">{listing.description}</p>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-dark-border pt-3 text-sm">
              <span className="break-all text-dark-text">{listing.sellerName}</span>
              <span className="text-dark-textMuted">
                {listing.rating === null ? 'Пока без отзывов' : `★ ${listing.rating.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} / 5 (${listing.reviewCount})`}
              </span>
            </div>
            <Link to={`/market/${listing.id}`} className="btn btn-secondary px-3 py-1.5 text-sm">
              {mine ? 'Открыть объявление' : 'Подробнее'}
            </Link>
          </article>
        ))}
      </div>
      {listings.isSuccess && (page > 1 || listings.data.hasMore) && (
        <div className="flex items-center justify-center gap-3">
          <Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</Button>
          <span className="text-sm text-dark-textMuted">Стр. {page}</span>
          <Button size="sm" variant="secondary" disabled={!listings.data.hasMore} onClick={() => setPage(page + 1)}>Далее</Button>
        </div>
      )}
    </div>
  );
}
