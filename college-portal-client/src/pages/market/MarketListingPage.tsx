import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Lightbox } from '../../components/ui/Lightbox';
import { useAuth } from '../../context/AuthContext';
import { chatsApi, marketApi } from '../../services/api';
import { describeOffer, marketCategories, type MarketListing, type MarketReview } from '../../types/market';
import { formatMoscowDate } from '../../utils/datetime';
import { extractErrorMessage, notifyFailure, notifySuccess } from '../../utils/notify';

export function MarketListingPage() {
  const { listingId = '' } = useParams();
  const location = useLocation();
  const listing = useQuery({
    queryKey: ['market', 'listing', listingId],
    queryFn: async ({ signal }) => (await marketApi.get(listingId, signal)).data,
  });

  return (
    <div className="space-y-4">
      <Link to={{ pathname: '/market', search: location.state?.search ?? '', hash: '#listing-' + listingId }} className="text-sm text-primary-400 hover:underline">← В маркет</Link>
      {listing.isPending && <p role="status">Загружаем объявление…</p>}
      {listing.isError && <p className="card" role="alert">Не удалось открыть объявление.</p>}
      {listing.data && <ListingDetails key={listingId} listing={listing.data} />}
    </div>
  );
}

function ListingDetails({ listing }: { listing: MarketListing }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<{ url: string; alt: string } | null>(null);
  const mine = user?.id === listing.sellerId;
  const chat = useMutation({
    mutationFn: (report: boolean) => report ? chatsApi.openSupport() : chatsApi.findOrCreate(listing.sellerId),
    onSuccess: ({ data }, report) => {
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
      const title = (report ? 'Жалоба на объявление «' : 'По объявлению «') + listing.title + '»';
      const draft = title + '\n' + window.location.origin + '/market/' + listing.id + '\n';
      navigate('/chats/' + data.id, { state: { chatId: data.id, draft } });
    },
    onError: (error) => notifyFailure(error, 'Не удалось открыть чат.'),
  });
  const remove = useMutation({
    mutationFn: () => marketApi.remove(listing.id),
    onSuccess: () => {
      navigate('/market', { replace: true });
      void queryClient.invalidateQueries({ queryKey: ['market', 'listings'] });
      queryClient.removeQueries({ queryKey: ['market', 'listing', listing.id] });
      notifySuccess('Объявление удалено');
    },
    onError: (error) => notifyFailure(error, 'Не удалось удалить объявление.'),
  });

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <article className="card min-w-0 space-y-4">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            <span className="font-medium text-primary-400">{marketCategories[listing.category]}</span>
            <time className="text-dark-textMuted" dateTime={listing.createdAt}>{formatMoscowDate(listing.createdAt)}</time>
          </div>
          <h1 className="break-words text-2xl font-bold text-dark-text sm:text-3xl">{listing.title}</h1>
          <p>{describeOffer(listing)}</p>
          {!mine && <Button loading={chat.isPending} onClick={() => chat.mutate(false)}>Обсудить в чате</Button>}
          {listing.photoIds.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {listing.photoIds.map((id, index) => {
                const url = marketApi.photoUrl(listing.id, id);
                const alt = `Фото объявления ${index + 1}`;
                return (
                  <button type="button" className="rounded-lg focus-visible:outline-2 focus-visible:outline-primary-400"
                    key={id} onClick={() => setPreview({ url, alt })} aria-label={`Увеличить фото ${index + 1}`}>
                    <img src={marketApi.photoUrl(listing.id, id, true)} alt={alt} loading="lazy" className="aspect-video w-full rounded-lg bg-dark-bg object-cover" />
                  </button>
                );
              })}
            </div>
          )}
          <p className="whitespace-pre-wrap break-words text-dark-text">{listing.description}</p>
        </article>
        <aside className="card space-y-3 self-start">
          <div>
            <p className="text-sm text-dark-textMuted">Продавец</p>
            <Link to={`/users/${listing.sellerId}`} className="break-all font-semibold text-dark-text hover:underline">
              {listing.sellerName}
            </Link>
          </div>
          <a href="#market-reviews" className="block text-sm text-primary-400 hover:underline">
            {listing.rating === null ? 'Пока без отзывов' : `★ ${listing.rating.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} / 5 · Отзывов ${listing.reviewCount}`}
          </a>
          {!mine && (
            <div className="flex flex-col gap-2">
              <Button variant="ghost" loading={chat.isPending} onClick={() => chat.mutate(true)}>Пожаловаться в поддержку</Button>
              {listing.telegramUserName && (
                <a className="btn btn-secondary px-4 py-2.5" href={`https://t.me/${listing.telegramUserName}`}
                  target="_blank" rel="noopener noreferrer">Написать в Telegram</a>
              )}
            </div>
          )}
          {(mine || user?.role === 'Admin') && (
            <div className="flex flex-wrap gap-2">
              {mine && <Link className="btn btn-secondary px-3 py-1.5 text-sm" to={`/market/${listing.id}/edit`}>Редактировать</Link>}
              <Button size="sm" variant="danger" loading={remove.isPending}
                onClick={() => { if (window.confirm('Удалить объявление?')) remove.mutate(); }}>Удалить</Button>
            </div>
          )}
        </aside>
      </div>
      <SellerReviews listingId={listing.id} mine={mine} />
      <Lightbox src={preview?.url} alt={preview?.alt} onClose={() => setPreview(null)} />
    </>
  );
}

function SellerReviews({ listingId, mine }: { listingId: string; mine: boolean }) {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();
  const reviews = useQuery({
    queryKey: ['market', 'reviews', listingId, page],
    queryFn: async ({ signal }) => (await marketApi.reviews(listingId, page, signal)).data,
  });
  const refreshReviews = () => {
    setPage(1);
    setEditing(false);
    void queryClient.invalidateQueries({ queryKey: ['market'] });
  };
  const remove = useMutation({
    mutationFn: () => marketApi.removeReview(listingId),
    onSuccess: () => { refreshReviews(); notifySuccess('Отзыв удалён'); },
    onError: (error) => notifyFailure(error, 'Не удалось удалить отзыв.'),
  });

  return (
    <section id="market-reviews" className="card space-y-4">
      <h2 className="text-xl font-semibold text-dark-text">Отзывы о продавце</h2>
      {reviews.isPending && <p role="status">Загружаем отзывы…</p>}
      {reviews.isError && (
        <div className="space-y-2">
          <p role="alert">Не удалось загрузить отзывы.</p>
          <Button size="sm" variant="secondary" onClick={() => void reviews.refetch()}>Повторить</Button>
        </div>
      )}
      {!mine && reviews.data && (
        editing ? <ReviewForm listingId={listingId} review={reviews.data.myReview} onSaved={refreshReviews} onCancel={() => setEditing(false)} />
          : <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={remove.isPending} onClick={() => setEditing(true)}>
                {reviews.data.myReview ? 'Изменить свой отзыв' : 'Оставить отзыв'}
              </Button>
              {reviews.data.myReview && (
                <Button size="sm" variant="ghost" loading={remove.isPending}
                  onClick={() => { if (window.confirm('Удалить свой отзыв?')) remove.mutate(); }}>Удалить свой отзыв</Button>
              )}
            </div>
      )}
      {reviews.data?.items.length === 0 && <p className="text-dark-textMuted">У продавца пока нет отзывов.</p>}
      {reviews.data?.items.map((review) => (
        <article key={review.authorId} className="space-y-2 border-t border-dark-border pt-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Link to={`/users/${review.authorId}`} className="break-all font-semibold text-dark-text hover:underline">{review.authorName}</Link>
            <span className="font-medium text-primary-400">★ {review.rating} / 5</span>
            <time dateTime={review.updatedAt} className="text-dark-textMuted">{formatMoscowDate(review.updatedAt)}</time>
          </div>
          <p className="whitespace-pre-wrap break-words text-dark-text">{review.text}</p>
        </article>
      ))}
      {reviews.data && (page > 1 || reviews.data.hasMore) && (
        <div className="flex items-center gap-3">
          <Button size="sm" variant="secondary" disabled={page === 1 || editing} onClick={() => setPage(page - 1)}>Назад</Button>
          <span className="text-sm text-dark-textMuted">Стр. {page}</span>
          <Button size="sm" variant="secondary" disabled={!reviews.data.hasMore || editing} onClick={() => setPage(page + 1)}>Далее</Button>
        </div>
      )}
    </section>
  );
}

function ReviewForm({ listingId, review, onSaved, onCancel }: {
  listingId: string;
  review: MarketReview | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [text, setText] = useState(review?.text ?? '');
  const save = useMutation({
    mutationFn: () => marketApi.saveReview(listingId, rating, text.trim()),
    onSuccess: () => { onSaved(); notifySuccess('Отзыв сохранён'); },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form className="space-y-3 rounded-xl border border-dark-border p-3" onSubmit={submit}>
      <fieldset className="space-y-3" disabled={save.isPending}>
        <label className="block space-y-1 sm:max-w-48">
          <span>Оценка</span>
          <select className="input" required value={rating} onChange={(event) => setRating(Number(event.target.value))}>
            <option value={0} disabled>Выберите оценку</option>
            {[5, 4, 3, 2, 1].map((score) => <option key={score} value={score}>{score} / 5</option>)}
          </select>
        </label>
        <label className="block space-y-1">
          <span>Отзыв</span>
          <textarea className="input min-h-24" required maxLength={1500} value={text}
            onChange={(event) => setText(event.target.value)} />
        </label>
      </fieldset>
      {save.isError && <p role="alert" className="text-red-400">{extractErrorMessage(save.error, 'Не удалось сохранить отзыв.')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={save.isPending} disabled={!rating || !text.trim()}>Сохранить отзыв</Button>
        <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={onCancel}>Отмена</Button>
      </div>
    </form>
  );
}
