import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { collegeInfoApi } from '../../services/api';
import type { CollegeTeacher, TeacherReview } from '../../types/college';
import { formatMoscowDate } from '../../utils/datetime';
import { extractErrorMessage, notifyFailure, notifySuccess } from '../../utils/notify';

export function TeacherStars({ rating }: { rating: number | null }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-dark-textMuted">
      <span className="relative inline-block whitespace-nowrap text-base leading-none tracking-wider" aria-hidden="true">
        ★★★★★
        <span className="absolute inset-y-0 left-0 overflow-hidden text-amber-400"
          style={{ width: `${(rating ?? 0) * 20}%` }}>★★★★★</span>
      </span>
      {rating === null ? 'Пока без оценок' : `${rating.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} из 5`}
    </span>
  );
}

export function TeacherReviewsModal({ teacher, onClose }: { teacher: CollegeTeacher; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();
  const reviews = useQuery({
    queryKey: ['teacher-reviews', teacher.id, page],
    queryFn: async ({ signal }) => (await collegeInfoApi.getTeacherReviews(teacher.id, page, signal)).data,
  });
  const refresh = () => {
    setPage(1);
    setEditing(false);
    void queryClient.invalidateQueries({ queryKey: ['teacher-reviews', teacher.id] });
    void queryClient.invalidateQueries({ queryKey: ['college-teachers'] });
  };
  const remove = useMutation({
    mutationFn: () => collegeInfoApi.removeTeacherReview(teacher.id),
    onSuccess: () => { refresh(); notifySuccess('Отзыв удалён'); },
    onError: (error) => notifyFailure(error, 'Не удалось удалить отзыв.'),
  });

  return (
    <Modal title="Отзывы о преподавателе" onClose={onClose}>
      <div className="max-h-[65dvh] space-y-4 overflow-y-auto pr-1">
        <div>
          <h3 className="break-words font-semibold text-dark-text">{teacher.fullName}</h3>
          <TeacherStars rating={teacher.rating} />
        </div>
        {reviews.isPending && <p role="status" className="text-dark-textMuted">Загружаем отзывы…</p>}
        {reviews.isError && (
          <div className="space-y-2">
            <p role="alert">Не удалось загрузить отзывы.</p>
            <Button size="sm" variant="secondary" onClick={() => void reviews.refetch()}>Повторить</Button>
          </div>
        )}
        {reviews.data && (
          editing
            ? <TeacherReviewForm teacherId={teacher.id} review={reviews.data.myReview} onSaved={refresh} onCancel={() => setEditing(false)} />
            : <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={remove.isPending} onClick={() => setEditing(true)}>
                  {reviews.data.myReview ? 'Изменить свой отзыв' : 'Оставить отзыв'}
                </Button>
                {reviews.data.myReview && (
                  <Button size="sm" variant="ghost" loading={remove.isPending}
                    onClick={() => { if (window.confirm('Удалить свой отзыв?')) remove.mutate(); }}>
                    Удалить свой отзыв
                  </Button>
                )}
              </div>
        )}
        {reviews.data?.items.length === 0 && !editing && <p className="text-dark-textMuted">Отзывов пока нет.</p>}
        {reviews.data?.items.map((review) => (
          <article key={review.id} className="space-y-1 border-t border-dark-border pt-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="break-all font-medium text-dark-text">{review.isAnonymous ? 'Анонимно' : review.authorName || 'Студент'}</span>
              <time className="text-xs text-dark-textMuted" dateTime={review.updatedAt}>{formatMoscowDate(review.updatedAt)}</time>
            </div>
            <TeacherStars rating={review.rating} />
            <p className="whitespace-pre-wrap break-words text-sm text-dark-text">{review.text}</p>
          </article>
        ))}
        {reviews.data && (page > 1 || reviews.data.hasMore) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" disabled={page === 1 || editing} onClick={() => setPage(page - 1)}>Назад</Button>
            <span className="text-sm text-dark-textMuted">Стр. {page}</span>
            <Button size="sm" variant="secondary" disabled={!reviews.data.hasMore || editing} onClick={() => setPage(page + 1)}>Далее</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function TeacherReviewForm({ teacherId, review, onSaved, onCancel }: {
  teacherId: string;
  review: TeacherReview | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [text, setText] = useState(review?.text ?? '');
  const [isAnonymous, setIsAnonymous] = useState(review?.isAnonymous ?? false);
  const save = useMutation({
    mutationFn: () => collegeInfoApi.saveTeacherReview(teacherId, { rating, text: text.trim(), isAnonymous }),
    onSuccess: () => { onSaved(); notifySuccess('Отзыв сохранён'); },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form className="space-y-3 rounded-xl border border-dark-border p-3" onSubmit={submit}>
      <fieldset disabled={save.isPending}>
        <legend className="font-medium">Оценка</legend>
        <div className="mt-1 flex gap-1">
          {[1, 2, 3, 4, 5].map((score) => (
            <label key={score} className="cursor-pointer">
              <input type="radio" name="teacher-rating" value={score} required checked={rating === score}
                onChange={() => setRating(score)} aria-label={`${score} из 5`} className="peer sr-only" />
              <span aria-hidden="true" className={`inline-block rounded px-1 text-2xl peer-focus-visible:outline-2
                ${score <= rating ? 'text-amber-400' : 'text-dark-textMuted'}`}>★</span>
            </label>
          ))}
        </div>
        <label className="mt-3 block space-y-1">
          <span>Отзыв</span>
          <textarea className="input min-h-24" required maxLength={1500} value={text}
            onChange={(event) => setText(event.target.value)} />
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isAnonymous} onChange={(event) => setIsAnonymous(event.target.checked)} />
          Опубликовать анонимно
        </label>
        {isAnonymous && <p className="mt-1 text-xs text-dark-textMuted">Другие пользователи увидят «Анонимно» вместо вашего имени.</p>}
      </fieldset>
      {save.isError && <p role="alert" className="text-sm text-red-400">{extractErrorMessage(save.error, 'Не удалось сохранить отзыв.')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={save.isPending} disabled={!rating || !text.trim()}>Сохранить отзыв</Button>
        <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={onCancel}>Отмена</Button>
      </div>
    </form>
  );
}
