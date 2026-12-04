import axios from 'axios';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { marketApi } from '../../services/api';
import { marketCategories, marketFormats, marketTerms, type MarketCategory, type MarketListing } from '../../types/market';
import { extractErrorMessage, notifySuccess } from '../../utils/notify';

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 2 * 1024 * 1024;
const maxPhotos = 5;

export function MarketListingFormPage() {
  const { listingId } = useParams();
  const { user } = useAuth();
  const listing = useQuery({
    queryKey: ['market', 'listing', listingId],
    queryFn: async ({ signal }) => (await marketApi.get(listingId!, signal)).data,
    enabled: Boolean(listingId),
  });

  if (!listingId) return <ListingForm key="new" />;
  if (listing.isPending) return <p role="status">Загружаем объявление…</p>;
  if (!listing.data || listing.data.sellerId !== user?.id) {
    return (
      <div className="card space-y-3">
        <p role="alert">Объявление недоступно для редактирования.</p>
        <Link to="/market" className="text-primary-400 hover:underline">К объявлениям</Link>
      </div>
    );
  }
  return <ListingForm key={listingId} listing={listing.data} />;
}

function ListingForm({ listing }: { listing?: MarketListing }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(listing?.title ?? '');
  const [description, setDescription] = useState(listing?.description ?? '');
  const [category, setCategory] = useState<MarketCategory | ''>(listing?.category ?? '');
  const [telegram, setTelegram] = useState(listing?.telegramUserName ?? '');
  const [format, setFormat] = useState(listing?.format ?? 'Unspecified');
  const [terms, setTerms] = useState(listing?.terms ?? 'Unspecified');
  const [version, setVersion] = useState(listing?.version);
  const [keepPhotos, setKeepPhotos] = useState(listing?.photoIds ?? []);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState('');
  const photoCount = keepPhotos.length + newPhotos.length;
  const backTo = listing ? `/market/${listing.id}` : '/market';
  const save = useMutation({
    mutationFn: (form: FormData) => marketApi.save(listing?.id, form),
    onSuccess: ({ data }) => {
      void queryClient.invalidateQueries({ queryKey: ['market'] });
      notifySuccess(listing ? 'Изменения сохранены' : 'Объявление опубликовано');
      navigate(`/market/${data.id}`, { replace: true });
    },
  });

  const conflict = useMutation({
    mutationFn: async () => (await marketApi.get(listing!.id)).data,
  });
  function keepDraft(latest: MarketListing) {
    setVersion(latest.version);
    setKeepPhotos(current => latest.photoIds.filter(id => current.includes(id) || !listing?.photoIds.includes(id)));
    conflict.reset();
    save.reset();
  }

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    setPhotoError('');
    if (files.length + photoCount > maxPhotos) {
      setPhotoError('Можно прикрепить до пяти фотографий.');
      return;
    }
    if (files.some((file) => !imageTypes.includes(file.type) || file.size === 0 || file.size > maxPhotoBytes)) {
      setPhotoError('Выберите фото в формате JPEG, PNG или WebP размером до 2 МБ каждое.');
      return;
    }
    setNewPhotos([...newPhotos, ...files]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData();
    form.append('title', title.trim());
    form.append('description', description.trim());
    form.append('category', category);
    form.append('format', format);
    form.append('terms', terms);
    if (telegram.trim()) form.append('telegramUserName', telegram.trim());
    if (version) form.append('version', version);
    keepPhotos.forEach((id) => form.append('keepPhotoIds', id));
    newPhotos.forEach((file) => form.append('photos', file));
    save.mutate(form);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link to={backTo} className="text-sm text-primary-400 hover:underline">← {listing ? 'К объявлению' : 'В маркет'}</Link>
      <h1 className="text-2xl font-bold text-dark-text">{listing ? 'Редактировать объявление' : 'Новое объявление'}</h1>
      <form className="card space-y-4" onSubmit={submit}>
        <fieldset disabled={save.isPending} className="space-y-4">
          <label className="block space-y-1">
            <span>Название</span>
            <input className="input" required maxLength={120} value={title}
              onChange={(event) => setTitle(event.target.value)} placeholder="Помогу разобраться с практической по Python" />
          </label>
          <label className="block space-y-1">
            <span>Категория</span>
            <select className="input" required value={category}
              onChange={(event) => setCategory(event.target.value as MarketCategory | '')}>
              <option value="" disabled>Выберите категорию</option>
              {Object.entries(marketCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span>Описание</span>
            <textarea className="input min-h-32" required maxLength={3000} value={description}
              onChange={(event) => setDescription(event.target.value)} placeholder="Например, вместе настроим SSH на Linux. После встречи вы сможете подключаться к серверу сами." />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Формат<select className="input mt-1" value={format} onChange={e => setFormat(e.target.value as MarketListing['format'])}>
              {Object.entries(marketFormats).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <label>Условия<select className="input mt-1" value={terms} onChange={e => setTerms(e.target.value as MarketListing['terms'])}>
              {Object.entries(marketTerms).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
          </div>
          <label className="block space-y-1">
            <span>Telegram <span className="text-sm text-dark-textMuted">(необязательно)</span></span>
            <input className="input" maxLength={33} pattern="@?[A-Za-z0-9_]{5,32}" value={telegram}
              onChange={(event) => setTelegram(event.target.value)} placeholder="@username" />
            <small className="text-dark-textMuted">Ссылка будет видна пользователям маркета.</small>
          </label>
          <div className="space-y-2">
            <label className="block space-y-1">
              <span>Фотографии ({photoCount}/{maxPhotos})</span>
              <input type="file" multiple accept={imageTypes.join(',')} disabled={photoCount >= maxPhotos}
                onChange={addPhotos} className="input text-sm" aria-describedby="market-photo-formats" />
            </label>
            <p id="market-photo-formats" className="text-sm text-dark-textMuted">JPEG, PNG или WebP до 2 МБ на фото.</p>
            {photoError && <p role="alert" className="text-sm text-red-400">{photoError}</p>}
            {(keepPhotos.length > 0 || newPhotos.length > 0) && (
              <ul className="space-y-1">
                {keepPhotos.map((id, index) => (
                  <li key={id} className="flex items-center justify-between gap-2">
                    <img src={marketApi.photoUrl(listing!.id, id)} alt={`Фото ${index + 1}`}
                      className="h-14 w-20 rounded-lg object-cover" />
                    <Button type="button" size="sm" variant="ghost" aria-label={`Убрать фото ${index + 1}`}
                      onClick={() => { setKeepPhotos(keepPhotos.filter((photo) => photo !== id)); setPhotoError(''); }}>
                      Убрать
                    </Button>
                  </li>
                ))}
                {newPhotos.map((file, index) => (
                  <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-2">
                    <FilePreview file={file} />
                    <span className="min-w-0 break-all text-sm">{file.name}</span>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Убрать ${file.name}`}
                      onClick={() => { setNewPhotos(newPhotos.filter((_, position) => position !== index)); setPhotoError(''); }}>
                      Убрать
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </fieldset>
        {save.isError && <p role="alert" className="text-red-400">{extractErrorMessage(save.error, 'Не удалось сохранить объявление.')}</p>}
        {axios.isAxiosError(save.error) && save.error.response?.status === 409 && (
          <section className="space-y-2 rounded-lg border border-dark-border p-3">
            <p>Объявление изменилось в другой вкладке. Ваш черновик сохранён в форме.</p>
            {conflict.data ? <>
              <h2 className="font-semibold">{conflict.data.title}</h2><p className="whitespace-pre-wrap">{conflict.data.description}</p>
              <p>{marketCategories[conflict.data.category]} · {marketFormats[conflict.data.format]} · {marketTerms[conflict.data.terms]}</p>
              <p>Telegram {conflict.data.telegramUserName ?? 'не указан'} · Фото {conflict.data.photoIds.length}</p>
              <Button type="button" onClick={() => keepDraft(conflict.data!)}>Продолжить со своим черновиком</Button>
            </> : <Button type="button" loading={conflict.isPending} onClick={() => conflict.mutate()}>Загрузить версию для сравнения</Button>}
            {conflict.isError && <p role="alert">Не удалось загрузить актуальную версию.</p>}
          </section>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending} disabled={photoCount > maxPhotos || !title.trim() || !description.trim() || !category}>
            {listing ? 'Сохранить' : 'Опубликовать'}
          </Button>
          {!save.isPending && <Link to={backTo} className="btn btn-ghost px-4 py-2.5">Отмена</Link>}
        </div>
      </form>
    </div>
  );
}

function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return url ? <img src={url} alt={file.name} className="h-14 w-20 rounded-lg object-cover" /> : null;
}
